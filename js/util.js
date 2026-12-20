// Small helpers shared by every module. No DOM access here so tests can run in Node.

export function uid() {
  if (globalThis.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // RFC4122 v4 fallback
  const b = new Uint8Array(16);
  (globalThis.crypto || { getRandomValues: a => a.map(() => Math.floor(Math.random() * 256)) }).getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = s => UUID_RE.test(String(s));

/**
 * The id a record is stored under in the cloud, whose id column only takes UUIDs.
 * Records with a fixed name instead (the farm settings, id 'farm') get a UUID worked out
 * from the farm account and the name: every device of one account arrives at the same one,
 * and two accounts never share it. The record keeps its own id inside its data.
 */
export async function cloudId(rec, account) {
  if (isUuid(rec.id)) return rec.id;
  if (!account) throw new Error('Sign in to cloud sync first (Settings).');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`herdbook:${account}:${rec.kind}:${rec.id}`));
  const b = new Uint8Array(digest).slice(0, 16);
  b[6] = (b[6] & 0x0f) | 0x50; // name-based UUID
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

const pad = n => String(n).padStart(2, '0');

/** Local calendar date as yyyy-mm-dd */
export function isoDate(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}
export const todayISO = () => isoDate(new Date());

/** Parse yyyy-mm-dd (or yyyy-mm) as a local date at noon (avoids DST/UTC edge cases). */
export function parseISO(s) {
  if (!s) return null;
  const m = String(s).match(/^(\d{4})-(\d{2})(?:-(\d{2}))?/);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, m[3] ? +m[3] : 15, 12);
}

export function addMonths(iso, n) {
  const d = parseISO(iso);
  if (!d) return null;
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return isoDate(d);
}
export function addDays(iso, n) {
  const d = parseISO(iso);
  if (!d) return null;
  d.setDate(d.getDate() + n);
  return isoDate(d);
}
export function daysBetween(aISO, bISO) {
  const a = parseISO(aISO), b = parseISO(bISO);
  if (!a || !b) return null;
  return Math.round((b - a) / 86400000);
}
export function ageMonths(birthISO, atISO = todayISO()) {
  const b = parseISO(birthISO), a = parseISO(atISO);
  if (!b || !a) return null;
  let m = (a.getFullYear() - b.getFullYear()) * 12 + (a.getMonth() - b.getMonth());
  if (a.getDate() < b.getDate()) m -= 1;
  return Math.max(0, m);
}
export function ageLabel(birthISO) {
  const m = ageMonths(birthISO);
  if (m == null) return '';
  if (m < 1) return 'under 1 month';
  if (m < 24) return `${m} month${m === 1 ? '' : 's'}`;
  const y = Math.floor(m / 12), r = m % 12;
  return r ? `${y} yr ${r} mo` : `${y} years`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(iso) {
  const d = parseISO(iso);
  if (!d) return '';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}
export function fmtTime(ms) {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fmtDateTime(ms) {
  return `${fmtDate(isoDate(new Date(ms)))} ${fmtTime(ms)}`;
}
export function relDays(iso, today = todayISO()) {
  const n = daysBetween(today, iso);
  if (n == null) return '';
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

export function groupBy(arr, fn) {
  const m = new Map();
  for (const x of arr) {
    const k = fn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

export function csvCell(v) {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const toCSV = rows => rows.map(r => r.map(csvCell).join(',')).join('\n');
