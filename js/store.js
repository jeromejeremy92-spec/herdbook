// In-memory copy of all records + indexes, written through to IndexedDB.

import * as db from './db.js';
import { uid } from './util.js';
import { mergeRecord, dedupeSightings } from './merge.js';
import { normTag } from './tags.js';

const KINDS = ['animal', 'visit', 'sighting', 'health', 'settings'];
const maps = Object.fromEntries(KINDS.map(k => [k, new Map()]));
const listeners = new Set();
let version = 0;
let idx = null; // derived indexes, rebuilt lazily
export let deviceId = null;

export async function init() {
  deviceId = await db.getMeta('deviceId');
  if (!deviceId) {
    deviceId = uid();
    await db.setMeta('deviceId', deviceId);
  }
  const all = await db.loadAll();
  const stray = [];
  for (const r of all) {
    if (isStray(r)) { stray.push(r.id); continue; }
    (maps[r.kind] || (maps[r.kind] = new Map())).set(r.id, r);
  }
  // Left behind by an older version: a copy of the farm settings under its cloud id.
  // Removed only from this device, never deleted in the cloud (that row is the real one).
  await db.deleteRecords(stray);
  version++;
}

// The farm settings live under the single id 'farm'; any other settings record is a stray copy.
const isStray = r => r.kind === 'settings' && r.id !== 'farm';

export const onChange = fn => { listeners.add(fn); return () => listeners.delete(fn); };
function changed() {
  version++;
  idx = null;
  for (const fn of listeners) { try { fn(); } catch (e) { console.error(e); } }
}

export const get = (kind, id) => {
  const r = maps[kind]?.get(id);
  return r && !r.deleted ? r : null;
};
export const all = kind => [...(maps[kind]?.values() || [])].filter(r => !r.deleted);
export const rawAll = () => KINDS.flatMap(k => [...maps[k].values()]);

/** Create or update records. Returns the saved copies. */
export async function save(kind, objs) {
  const list = Array.isArray(objs) ? objs : [objs];
  const now = Date.now();
  const out = list.map((o, i) => {
    const prev = o.id ? maps[kind].get(o.id) : null;
    const rec = {
      ...(prev || { createdAt: now }),
      ...o,
      id: o.id || uid(),
      kind,
      // +i keeps ordering stable when many records are saved in one go
      updatedAt: Math.max(now + i, (prev?.updatedAt || 0) + 1),
      deviceId,
      deleted: !!o.deleted,
      _dirty: 1,
    };
    maps[kind].set(rec.id, rec);
    return rec;
  });
  await db.putRecords(out);
  changed();
  return Array.isArray(objs) ? out : out[0];
}

export async function remove(kind, ids) {
  const list = (Array.isArray(ids) ? ids : [ids]).map(id => maps[kind].get(id)).filter(Boolean);
  if (!list.length) return;
  await save(kind, list.map(r => ({ ...r, deleted: true })));
}

/** Records still waiting to be uploaded. */
export const dirty = () => rawAll().filter(r => r._dirty);
export const dirtyCount = () => { let n = 0; for (const k of KINDS) for (const r of maps[k].values()) if (r._dirty) n++; return n; };

/** Mark records as uploaded — only if they were not edited again meanwhile. */
export async function markClean(sent) {
  const out = [];
  for (const s of sent) {
    const cur = maps[s.kind]?.get(s.id);
    if (cur && cur.updatedAt === s.updatedAt && cur._dirty) {
      const c = { ...cur };
      delete c._dirty;
      maps[s.kind].set(c.id, c);
      out.push(c);
    }
  }
  await db.putRecords(out);
  if (out.length) changed();
}

/** Apply records downloaded from the cloud. Returns how many local records changed. */
export async function applyRemote(remotes) {
  const out = [];
  for (const r of remotes) {
    if (isStray(r)) continue;
    if (!maps[r.kind]) maps[r.kind] = new Map();
    const local = maps[r.kind].get(r.id);
    const m = mergeRecord(local, r);
    if (m.changed) {
      const c = { ...m.keep };
      delete c._dirty;
      maps[r.kind].set(c.id, c);
      out.push(c);
    }
  }
  await db.putRecords(out);
  if (out.length) changed();
  return out.length;
}

/** Replace everything (restore from backup file). */
export async function importRecords(records) {
  return applyRemote(records.filter(r => r && r.id && r.kind && KINDS.includes(r.kind)).map(r => ({ ...r })));
}

// ---------- settings ----------
export function settings() {
  return get('settings', 'farm') || { id: 'farm' };
}
export const saveSettings = patch => save('settings', { ...settings(), ...patch, id: 'farm' });

// ---------- derived indexes ----------
function build() {
  const sightings = dedupeSightings(all('sighting'));
  const byAnimal = new Map(), byVisit = new Map(), healthByAnimal = new Map(), byTag = new Map();
  for (const s of sightings) {
    (byAnimal.get(s.animalId) || byAnimal.set(s.animalId, []).get(s.animalId)).push(s);
    (byVisit.get(s.visitId) || byVisit.set(s.visitId, []).get(s.visitId)).push(s);
  }
  for (const h of all('health')) {
    if (!h.animalId) continue;
    (healthByAnimal.get(h.animalId) || healthByAnimal.set(h.animalId, []).get(h.animalId)).push(h);
  }
  for (const a of all('animal')) {
    const t = normTag(a.tag);
    if (t) (byTag.get(t) || byTag.set(t, []).get(t)).push(a);
  }
  for (const l of byAnimal.values()) l.sort((a, b) => b.seenAt - a.seenAt);
  const visitsSorted = all('visit').sort((a, b) => b.startedAt - a.startedAt);
  return { v: version, byAnimal, byVisit, healthByAnimal, byTag, visitsSorted };
}
const I = () => (idx && idx.v === version ? idx : (idx = build()));

export const sightingsOfAnimal = id => I().byAnimal.get(id) || [];
export const sightingsOfVisit = id => I().byVisit.get(id) || [];
export const healthOfAnimal = id => I().healthByAnimal.get(id) || [];
export const animalsByTag = tag => I().byTag.get(normTag(tag)) || [];
export const visitsNewestFirst = () => I().visitsSorted;
export const lastSeen = id => sightingsOfAnimal(id)[0] || null;
export const healthOfVisit = id => all('health').filter(h => h.visitId === id);
export const getVersion = () => version;

/** Flag records for upload without changing their timestamps (used after restoring a backup). */
export async function markDirty(ids) {
  const set = new Set(ids);
  const out = [];
  for (const k of KINDS) for (const r of maps[k].values()) if (set.has(r.id) && !r._dirty) { const c = { ...r, _dirty: 1 }; maps[k].set(c.id, c); out.push(c); }
  await db.putRecords(out);
  if (out.length) changed();
}
