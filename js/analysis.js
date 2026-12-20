// Rechecks: count reconciliation, herd checks, vaccination status. Read-only over the store.

import * as store from './store.js';
import { isOnFarm, classAgeWarning, SPECIES } from './model.js';
import { programme, vaccineStatus, applies } from './vaccines.js';
import { ageMonths, todayISO } from './util.js';
import { duplicateTags, normTag } from './tags.js';

export const onFarm = () => store.all('animal').filter(isOnFarm);

/** Animals we expect to see on a visit (live, or the snapshot taken when it was finished). */
export function expectedFor(visit) {
  if (visit.endedAt && Array.isArray(visit.expectedIds)) {
    return visit.expectedIds.map(id => store.get('animal', id)).filter(Boolean);
  }
  const sp = new Set(visit.species || []);
  return onFarm().filter(a => sp.has(a.species) && (!visit.campOnly || !visit.place || (a.camp || '') === visit.place));
}

/** Finished tag counts and vaccinating visits (head counts without tags are kept apart). */
export function finishedVisits() {
  return store.visitsNewestFirst().filter(v => v.endedAt && v.mode !== 'headcount');
}

/** The finished visit before `visit` that counted at least one of the same species. Prefers the same place. */
export function previousVisit(visit) {
  const sp = new Set(visit.species || []);
  const before = finishedVisits().filter(v => v.id !== visit.id && v.startedAt < visit.startedAt && (v.species || []).some(s => sp.has(s)));
  return before.find(v => visit.place && v.place === visit.place) || before[0] || null;
}

export function analyseVisit(visit) {
  const sightings = store.sightingsOfVisit(visit.id).slice().sort((a, b) => b.seenAt - a.seenAt);
  const seenIds = new Set(sightings.map(s => s.animalId));
  const expected = expectedFor(visit);
  const expectedIds = new Set(expected.map(a => a.id));
  const seen = sightings.map(s => ({ s, a: store.get('animal', s.animalId) })).filter(x => x.a);
  const byTag = (x, y) => normTag(x.tag).localeCompare(normTag(y.tag), undefined, { numeric: true });
  const notSeen = expected.filter(a => !seenIds.has(a.id)).sort(byTag);
  const extra = seen.filter(x => !expectedIds.has(x.a.id)); // ticked but not expected (other species/camp)

  const prev = previousVisit(visit);
  let goneSincePrev = [], notSeenTwice = [];
  if (prev) {
    const prevSeen = new Set(store.sightingsOfVisit(prev.id).map(s => s.animalId));
    const prevExpected = new Set((prev.expectedIds || []));
    goneSincePrev = notSeen.filter(a => prevSeen.has(a.id));
    notSeenTwice = notSeen.filter(a => !prevSeen.has(a.id) && (prevExpected.has(a.id) || a.createdAt < prev.startedAt));
  }
  const added = store.all('animal').filter(a => a.addedVisitId === visit.id);
  const found = sightings.filter(s => s.wasMissing).map(s => store.get('animal', s.animalId)).filter(Boolean);

  // Table per species / class
  const table = [];
  for (const sp of visit.species || []) {
    for (const c of SPECIES[sp]?.classes || []) {
      const exp = expected.filter(a => a.species === sp && a.cls === c.key).length;
      const tick = seen.filter(x => x.a.species === sp && x.a.cls === c.key).length;
      const untagged = visit.tallies?.[sp]?.[c.key] || 0;
      if (exp || tick || untagged) table.push({ species: sp, cls: c.key, expected: exp, seen: tick, untagged });
    }
  }
  const untaggedTotal = table.reduce((n, r) => n + r.untagged, 0);
  const health = store.healthOfVisit(visit.id);
  const byTreatment = new Map();
  for (const h of health) {
    const k = h.name || h.vaccineKey || h.treatmentKey;
    byTreatment.set(k, (byTreatment.get(k) || 0) + 1);
  }
  return {
    visit, sightings, seen, notSeen, extra, expected, prev, goneSincePrev, notSeenTwice, added, found, table,
    untaggedTotal, headCount: seen.length + untaggedTotal, health, byTreatment,
  };
}

/** All "recheck" findings for the herd. */
export function herdChecks(settings) {
  const animals = onFarm();
  const today = todayISO();
  const fin = finishedVisits();
  const out = { duplicates: [], classAge: [], notSeenRecent: [], missing: [], neverCounted: [], noBirth: [], compulsoryOverdue: [] };

  out.duplicates = duplicateTags(animals);
  for (const a of animals) {
    const w = classAgeWarning(a, ageMonths(a.birthDate, today));
    if (w) out.classAge.push({ a, text: w });
    if (!a.birthDate) out.noBirth.push(a);
    if (a.status === 'missing') out.missing.push(a);
    const seen = store.sightingsOfAnimal(a.id);
    if (!seen.length && fin.some(v => (v.species || []).includes(a.species) && v.startedAt > (a.createdAt || 0))) out.neverCounted.push(a);
  }
  // Not seen at the last two finished counts of its species
  for (const a of animals) {
    if (a.status === 'missing') continue;
    const counts = fin.filter(v => (v.species || []).includes(a.species) && (v.expectedIds || []).includes(a.id)).slice(0, 2);
    if (counts.length < 2) continue;
    const seenAny = counts.some(v => store.sightingsOfVisit(v.id).some(s => s.animalId === a.id));
    if (!seenAny) out.notSeenRecent.push(a);
  }
  const prog = programme(settings).filter(v => v.enabled && v.status === 'compulsory');
  for (const a of animals) {
    for (const v of prog) {
      if (!applies(v, a)) continue;
      const st = vaccineStatus(v, a, store.healthOfAnimal(a.id), today);
      if (st.state === 'overdue' || st.state === 'due' || st.state === 'missed') out.compulsoryOverdue.push({ a, v, st });
    }
  }
  return out;
}

/** Per enabled vaccine: lists of on-farm animals by state. */
export function vaccineOverview(settings, speciesFilter) {
  const today = todayISO();
  const animals = onFarm().filter(a => a.status !== 'missing');
  return programme(settings).filter(v => v.enabled && (!speciesFilter || v.species.includes(speciesFilter))).map(v => {
    const groups = { overdue: [], due: [], missed: [], soon: [], ok: [], done: [], 'too-young': [] };
    for (const a of animals) {
      if (!applies(v, a)) continue;
      const st = vaccineStatus(v, a, store.healthOfAnimal(a.id), today);
      if (groups[st.state]) groups[st.state].push({ a, st });
    }
    return { v, groups, needs: groups.overdue.length + groups.due.length + groups.missed.length };
  });
}

/** Stock register lines (reg. 33 / Annexure 11 style) for one species, oldest first. */
export function stockRegister(species, fromISO, toISO) {
  const animals = store.all('animal').filter(a => a.species === species);
  const events = [];
  for (const a of animals) {
    const inDate = a.acquiredDate || a.birthDate || (a.createdAt ? new Date(a.createdAt).toISOString().slice(0, 10) : null);
    if (inDate) events.push({ date: inDate, dir: 'in', a, how: a.acquired === 'bought' ? 'Bought' : a.acquired === 'born' ? 'Born' : 'Added', where: a.acquiredFrom || '', permit: a.permitIn || '' });
    if (a.status && a.status !== 'active' && a.status !== 'missing' && a.statusDate) {
      events.push({ date: a.statusDate, dir: 'out', a, how: a.status, where: a.statusTo || '', permit: a.permitOut || '' });
    }
  }
  events.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.dir === 'in' ? -1 : 1));
  let total = 0;
  const lines = [];
  for (const e of events) {
    total += e.dir === 'in' ? 1 : -1;
    if ((!fromISO || e.date >= fromISO) && (!toISO || e.date <= toISO)) lines.push({ ...e, total });
  }
  const opening = lines.length ? lines[0].total - (lines[0].dir === 'in' ? 1 : -1) : total;
  return { lines, opening, closing: lines.length ? lines[lines.length - 1].total : opening };
}

export function findTagAny(tag) {
  return store.animalsByTag(normTag(tag));
}
