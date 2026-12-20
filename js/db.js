// IndexedDB storage. Everything lives on the device so the app works with no signal.

const DB_NAME = 'herdbook';
const DB_VERSION = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('records')) {
        const s = db.createObjectStore('records', { keyPath: 'id' });
        s.createIndex('kind', 'kind');
      }
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Close other HerdBook tabs and try again.'));
  });
  return dbp;
}

function tx(store, mode, fn) {
  return open().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then(r => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Storage write aborted'));
  }));
}

const reqP = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export const loadAll = () => tx('records', 'readonly', s => reqP(s.getAll()));

export function putRecords(recs) {
  if (!recs.length) return Promise.resolve();
  return tx('records', 'readwrite', s => { for (const r of recs) s.put(r); });
}

export function deleteRecords(ids) {
  if (!ids.length) return Promise.resolve();
  return tx('records', 'readwrite', s => { for (const id of ids) s.delete(id); });
}

export const getMeta = key => tx('meta', 'readonly', s => reqP(s.get(key))).then(r => (r ? r.value : undefined));
export const setMeta = (key, value) => tx('meta', 'readwrite', s => { s.put({ key, value }); });

export async function wipe() {
  await tx('records', 'readwrite', s => { s.clear(); });
  await tx('meta', 'readwrite', s => { s.clear(); });
}

/** Ask the browser not to evict our data under storage pressure. */
export async function persist() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch { /* ignore */ }
  return false;
}
