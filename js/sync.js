// Cloud sync with Supabase (free tier). Talks to the REST API directly with fetch,
// so there is no library to download and nothing breaks offline.
//
// Table: public.records (see supabase/schema.sql)
//   id uuid, owner uuid, kind text, data jsonb, updated_at bigint, deleted bool, server_ts timestamptz
// Each signed-in farm account only sees its own rows (row level security).

import * as db from './db.js';
import * as store from './store.js';
import { cloudId } from './util.js';

const PAGE = 1000;
const PUSH_BATCH = 250;
let cfg = null;
let running = null;
const listeners = new Set();
export const status = { state: 'idle', message: '', lastSyncAt: null, error: null };

export const onStatus = fn => { listeners.add(fn); return () => listeners.delete(fn); };
function setStatus(patch) {
  Object.assign(status, patch);
  for (const fn of listeners) fn(status);
}

export async function load() {
  const defaults = globalThis.HERDBOOK_CONFIG || {};
  cfg = (await db.getMeta('sync')) || {};
  if (!cfg.url && defaults.supabaseUrl) cfg.url = defaults.supabaseUrl;
  if (!cfg.key && defaults.supabaseKey) cfg.key = defaults.supabaseKey;
  status.lastSyncAt = cfg.lastSyncAt || null;
  return cfg;
}
export const config = () => cfg || {};
async function saveCfg(patch) {
  cfg = { ...(cfg || {}), ...patch };
  await db.setMeta('sync', cfg);
}

export const isConfigured = () => !!(cfg?.url && cfg?.key);
export const isSignedIn = () => !!(cfg?.refreshToken);

export async function setServer(url, key) {
  url = String(url || '').trim().replace(/\/+$/, '');
  if (url && !/^https:\/\//.test(url)) throw new Error('The project URL must start with https://');
  await saveCfg({ url, key: String(key || '').trim() });
}

function withTimeout(ms) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  return { signal: c.signal, done: () => clearTimeout(t) };
}

async function call(path, { method = 'GET', body, auth = true, headers = {}, timeout = 25000 } = {}) {
  if (!isConfigured()) throw new Error('Cloud sync is not set up yet (Settings → Cloud sync).');
  const h = { apikey: cfg.key, 'Content-Type': 'application/json', ...headers };
  if (auth) h.Authorization = `Bearer ${await accessToken()}`;
  const t = withTimeout(timeout);
  let res;
  try {
    res = await fetch(cfg.url + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined, signal: t.signal });
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'The connection timed out.' : 'No connection to the cloud.');
  } finally { t.done(); }
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
  if (!res.ok) {
    const msg = json?.error_description || json?.msg || json?.message || json?.error || text || res.statusText;
    const err = new Error(String(msg));
    err.status = res.status;
    throw err;
  }
  return json;
}

// ---------- auth ----------
async function storeSession(j) {
  await saveCfg({
    accessToken: j.access_token,
    refreshToken: j.refresh_token,
    expiresAt: Date.now() + (j.expires_in || 3600) * 1000,
    email: j.user?.email || cfg.email,
    userId: j.user?.id || cfg.userId,
  });
}

export async function signIn(email, password) {
  const j = await call('/auth/v1/token?grant_type=password', { method: 'POST', auth: false, body: { email, password } });
  if (cfg.userId && j.user?.id && cfg.userId !== j.user.id) {
    // Different farm account on this device: start the download from scratch.
    await saveCfg({ cursor: null });
  }
  await storeSession(j);
}

export async function signUp(email, password) {
  const j = await call('/auth/v1/signup', { method: 'POST', auth: false, body: { email, password } });
  if (j?.access_token) { await storeSession(j); return { confirmed: true }; }
  return { confirmed: false };
}

export async function signOut() {
  await saveCfg({ accessToken: null, refreshToken: null, expiresAt: 0 });
  setStatus({ state: 'idle', message: 'Signed out' });
}

async function accessToken() {
  if (cfg.accessToken && cfg.expiresAt - Date.now() > 60000) return cfg.accessToken;
  if (!cfg.refreshToken) throw new Error('Sign in to cloud sync first (Settings).');
  const j = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', auth: false, body: { refresh_token: cfg.refreshToken } });
  await storeSession(j);
  return cfg.accessToken;
}

// ---------- sync ----------
async function toRow(r) {
  const data = { ...r };
  delete data._dirty;
  // data.id keeps the record's own id (e.g. 'farm'); the row id is always a UUID.
  return { id: await cloudId(r, cfg.userId), kind: r.kind, data, updated_at: r.updatedAt, deleted: !!r.deleted };
}

async function pull() {
  let cursor = cfg.cursor || '1970-01-01T00:00:00Z';
  // Re-read a 2-minute overlap so rows committed slightly out of order are not missed.
  // (Safari cannot parse microseconds, so trim to milliseconds first.)
  const ms = Date.parse(String(cursor).replace(/(\.\d{3})\d+/, '$1')) || 0;
  const since = new Date(Math.max(0, ms - 120000)).toISOString();
  let got = 0, changed = 0, offset = 0, maxTs = cursor;
  for (;;) {
    const q = `/rest/v1/records?select=id,kind,data,updated_at,deleted,server_ts&server_ts=gte.${encodeURIComponent(since)}&order=server_ts.asc,id.asc&limit=${PAGE}&offset=${offset}`;
    const rows = await call(q);
    if (!rows || !rows.length) break;
    const recs = rows.map(row => ({ ...row.data, id: row.data?.id || row.id, kind: row.kind, updatedAt: Number(row.updated_at), deleted: !!row.deleted }));
    changed += await store.applyRemote(recs);
    got += rows.length;
    for (const row of rows) if (row.server_ts > maxTs) maxTs = row.server_ts;
    if (rows.length < PAGE) break;
    offset += PAGE;
  }
  await saveCfg({ cursor: maxTs });
  return { got, changed };
}

async function push() {
  const pending = store.dirty();
  let sent = 0;
  for (let i = 0; i < pending.length; i += PUSH_BATCH) {
    const batch = pending.slice(i, i + PUSH_BATCH);
    await call('/rest/v1/records?on_conflict=id', {
      method: 'POST',
      body: await Promise.all(batch.map(toRow)),
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      timeout: 45000,
    });
    await store.markClean(batch);
    sent += batch.length;
    setStatus({ message: `Uploading… ${sent}/${pending.length}` });
  }
  return sent;
}

/** Download then upload. Safe to call any time; concurrent calls share one run. */
export function syncNow({ quiet = false } = {}) {
  if (running) return running;
  running = (async () => {
    if (!isConfigured() || !isSignedIn()) {
      setStatus({ state: 'off', message: isConfigured() ? 'Not signed in' : 'Cloud sync not set up' });
      return null;
    }
    if (!navigator.onLine) {
      setStatus({ state: 'offline', message: 'Offline — saved on this device' });
      return null;
    }
    setStatus({ state: 'syncing', message: 'Syncing…', error: null });
    try {
      const p = await pull();
      const sent = await push();
      const now = Date.now();
      await saveCfg({ lastSyncAt: now });
      setStatus({ state: 'ok', lastSyncAt: now, message: `Synced: ${sent} up, ${p.changed} down` });
      return { sent, received: p.changed };
    } catch (e) {
      setStatus({ state: 'error', error: e.message, message: quiet ? status.message : e.message });
      if (!quiet) throw e;
      return null;
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Sync automatically: when the connection comes back, on start, and every few minutes. */
export function startAuto() {
  const tick = () => { if (isSignedIn() && navigator.onLine) syncNow({ quiet: true }).catch(() => {}); };
  window.addEventListener('online', () => setTimeout(tick, 1500));
  window.addEventListener('offline', () => setStatus({ state: 'offline', message: 'Offline — saved on this device' }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
  setInterval(() => { if (store.dirtyCount() > 0) tick(); }, 120000);
  setTimeout(tick, 2000);
}
