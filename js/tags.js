// Partial ear-tag matching.
//
// The farmer types only part of a tag and the app finds it:
//   "912 48"  -> tags starting 912 and ending 48 (9125648)
//   "91248"   -> also 9125648 (start + end split automatically)
//   "5648"    -> tags ending (or containing) 5648
//   "912"     -> tags starting with 912
// Spaces, dots, dashes, * and / all work as "skip some digits".

export function normTag(s) {
  return String(s ?? '').toUpperCase().replace(/[^0-9A-Z]/g, '');
}

export function parseQuery(q) {
  return String(q ?? '').toUpperCase().split(/[\s*.\-_/,+]+/).map(normTag).filter(Boolean);
}

/**
 * Score how well `tag` matches `query`. Returns null when it does not match,
 * otherwise { score, ranges } where ranges are [start, end) spans to highlight.
 */
export function matchTag(rawTag, query) {
  const tag = normTag(rawTag);
  const parts = Array.isArray(query) ? query : parseQuery(query);
  if (!tag || parts.length === 0) return null;

  if (parts.length === 1) {
    const p = parts[0];
    if (tag === p) return { score: 100, ranges: [[0, tag.length]] };
    if (p.length > tag.length) return null;
    if (tag.startsWith(p)) return { score: 90, ranges: [[0, p.length]] };
    if (tag.endsWith(p)) return { score: 86, ranges: [[tag.length - p.length, tag.length]] };
    // start + end split, e.g. "91248" -> "912" … "48". Prefer the longest start.
    if (p.length >= 3) {
      for (let i = p.length - 1; i >= 1; i--) {
        const a = p.slice(0, i), b = p.slice(i);
        if (tag.startsWith(a) && tag.endsWith(b) && a.length + b.length <= tag.length) {
          return { score: 80, ranges: [[0, a.length], [tag.length - b.length, tag.length]] };
        }
      }
    }
    if (p.length >= 2) {
      const at = tag.indexOf(p);
      if (at >= 0) return { score: 72, ranges: [[at, at + p.length]] };
    }
    if (p.length >= 4) {
      const ranges = subsequence(tag, p);
      if (ranges) return { score: 40, ranges };
    }
    return null;
  }

  // Several fragments: each must appear in order.
  const ranges = [];
  let from = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    let at;
    if (i === parts.length - 1 && tag.endsWith(p) && tag.length - p.length >= from) at = tag.length - p.length;
    else at = tag.indexOf(p, from);
    if (at < 0) return null;
    ranges.push([at, at + p.length]);
    from = at + p.length;
  }
  let score = 60;
  if (ranges[0][0] === 0) score += 12;
  if (ranges[ranges.length - 1][1] === tag.length) score += 12;
  return { score, ranges };
}

function subsequence(tag, p) {
  const ranges = [];
  let j = 0;
  for (let i = 0; i < tag.length && j < p.length; i++) {
    if (tag[i] === p[j]) {
      const last = ranges[ranges.length - 1];
      if (last && last[1] === i) last[1] = i + 1;
      else ranges.push([i, i + 1]);
      j++;
    }
  }
  return j === p.length ? ranges : null;
}

/**
 * Search a list of animals. `rank(animal)` may return a small number added to the
 * score (e.g. to put animals not yet ticked on this visit first).
 */
export function searchTags(animals, query, { limit = 12, rank } = {}) {
  const parts = parseQuery(query);
  if (!parts.length) return [];
  const out = [];
  for (const a of animals) {
    const m = matchTag(a.tag, parts);
    if (m) out.push({ animal: a, score: m.score + (rank ? rank(a) : 0), ranges: m.ranges });
  }
  out.sort((x, y) => y.score - x.score || normTag(x.animal.tag).localeCompare(normTag(y.animal.tag), undefined, { numeric: true }));
  return out.slice(0, limit);
}

/** Wrap matched digits in <mark>. Expects an already-normalised display of the tag. */
export function highlightTag(rawTag, ranges, escFn) {
  const tag = normTag(rawTag);
  let html = '', pos = 0;
  for (const [s, e] of ranges || []) {
    html += escFn(tag.slice(pos, s)) + '<mark>' + escFn(tag.slice(s, e)) + '</mark>';
    pos = e;
  }
  return html + escFn(tag.slice(pos));
}

/** Tags that occur on more than one animal record. */
export function duplicateTags(animals) {
  const by = new Map();
  for (const a of animals) {
    const t = normTag(a.tag);
    if (!t) continue;
    if (!by.has(t)) by.set(t, []);
    by.get(t).push(a);
  }
  return [...by.entries()].filter(([, list]) => list.length > 1).map(([tag, list]) => ({ tag, animals: list }));
}
