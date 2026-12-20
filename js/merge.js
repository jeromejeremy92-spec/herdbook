// Conflict rules used when records from other devices arrive.
// Every record carries updatedAt (ms) and deviceId. Newest edit wins; ties are
// broken by deviceId so every device ends up with the same result.

export function newer(a, b) {
  if (!b) return true;
  if (!a) return false;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt;
  return String(a.deviceId || '') > String(b.deviceId || '');
}

/**
 * Decide what to keep when a remote copy arrives.
 * Returns { keep: record, changed: bool, push: bool }
 *   changed: local copy must be replaced by the remote one
 *   push:    local copy is newer and still has to be uploaded
 */
export function mergeRecord(local, remote) {
  if (!local) return { keep: remote, changed: true, push: false };
  if (local.updatedAt === remote.updatedAt && local.deviceId === remote.deviceId) {
    return { keep: local, changed: false, push: false };
  }
  if (newer(remote, local)) return { keep: remote, changed: true, push: false };
  return { keep: local, changed: false, push: true };
}

/**
 * Two people may tick the same animal on the same visit on different phones.
 * Keep the earliest sighting per (visit, animal).
 */
export function dedupeSightings(sightings) {
  const best = new Map();
  for (const s of sightings) {
    if (s.deleted) continue;
    const k = `${s.visitId}|${s.animalId}`;
    const cur = best.get(k);
    if (!cur || s.seenAt < cur.seenAt) best.set(k, s);
  }
  return [...best.values()];
}
