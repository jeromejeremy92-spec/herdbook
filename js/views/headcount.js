// Head count: how many animals of each type, for animals without ear tags.
// Saved as a finished visit with mode 'headcount' and numbers in `tallies`, so it syncs,
// prints and appears in the stock overview like any other visit.

import * as store from '../store.js';
import { SPECIES, SPECIES_KEYS, classLabel } from '../model.js';
import { esc, todayISO, fmtDate } from '../util.js';
import { $, $$, toast, confirmBox, chips, speciesOptions, emptyState, go, speciesIcon } from '../ui.js';

const sum = t => Object.values(t || {}).reduce((n, x) => n + (Number(x) || 0), 0);
const newestFirst = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.startedAt || 0) - (a.startedAt || 0));

export const headCounts = () => store.all('visit').filter(v => v.mode === 'headcount').sort(newestFirst);

/** Latest head count of one species: { visit, total } or null. */
export function latestHeadCount(sp) {
  const v = headCounts().find(x => sum(x.tallies?.[sp]) > 0);
  return v ? { visit: v, total: sum(v.tallies[sp]) } : null;
}

/** The head count of `sp` before `visit` (prefers the same place). */
function previousCount(visit, sp) {
  const list = headCounts();
  const i = visit.id ? list.findIndex(x => x.id === visit.id) : -1;
  const before = (i >= 0 ? list.slice(i + 1) : list.filter(x => x.date <= visit.date)).filter(x => sum(x.tallies?.[sp]) > 0);
  return before.find(x => visit.place && x.place === visit.place) || before[0] || null;
}

const diffBadge = (now, before) => {
  if (before == null) return '';
  const d = now - before;
  return d === 0 ? '<span class="badge muted">same as last time</span>'
    : `<span class="badge ${d < 0 ? 'bad' : 'good'}">${d > 0 ? '+' : '−'}${Math.abs(d)} since last time</span>`;
};

// ------------------------------------------------------------------ list
export function home(el) {
  const list = headCounts();
  el.innerHTML = `
    <h1>🔢 Head count</h1>
    <p class="muted small">For animals <b>without ear tags</b>. Count them, type how many of each type, and save. When they get ear tags, add them one at a time on the Herd tab or while counting — this list stays as your history.</p>
    <div class="stat-row">${SPECIES_KEYS.map(k => {
      const l = latestHeadCount(k);
      return `<div class="stat"><span class="stat-ico">${SPECIES[k].icon}</span><b>${l ? l.total : '—'}</b><small>${SPECIES[k].label}</small>${l ? `<small class="d-block muted">${fmtDate(l.visit.date)}</small>` : ''}</div>`;
    }).join('')}</div>
    <div class="big-actions one"><a class="btn big primary" href="#/headcount/new">🔢 New head count</a></div>
    <h2 class="section">Past head counts</h2>
    ${list.length ? `<div class="list">${list.map(v => `
      <a class="row" href="#/headcount/${v.id}"><div class="row-main"><b>${fmtDate(v.date)}</b> · ${esc(v.place || '—')}
        <div class="muted small">${(v.species || []).filter(sp => sum(v.tallies?.[sp]) > 0).map(sp => {
          const n = sum(v.tallies[sp]);
          const p = previousCount(v, sp);
          return `${speciesIcon(sp)} <b>${n}</b> ${diffBadge(n, p ? sum(p.tallies[sp]) : null)}`;
        }).join(' &nbsp; ')}</div></div><span class="chev">›</span></a>`).join('')}</div>`
      : emptyState('No head counts yet', 'Tap <b>New head count</b>, choose sheep or goats, and type how many ewes, rams, lambs… you counted.')}`;
  return {};
}

// ------------------------------------------------------------------ new / edit
export function edit(el, [id]) {
  const existing = id && id !== 'new' ? store.get('visit', id) : null;
  if (id && id !== 'new' && !existing) { el.innerHTML = emptyState('Head count not found', 'It may have been deleted.', '<a class="btn" href="#/headcount">Back</a>'); return {}; }
  const s = store.settings();
  const places = [...new Set([...store.all('visit').map(v => v.place), ...store.all('animal').map(a => a.camp)].filter(Boolean))].sort();
  const tallies = structuredClone(existing?.tallies || {});
  let species = existing?.species?.length ? [...existing.species] : (s.lastHeadSpecies || ['sheep', 'goat']);

  el.innerHTML = `
    <form class="card form" id="hc">
      <div class="spread"><h1>🔢 ${existing ? 'Head count' : 'New head count'}</h1>${existing ? `<a class="btn small" href="#/report/visit/${existing.id}">🖨 Print</a>` : ''}</div>
      <div class="two">
        <label>Date <input type="date" name="date" value="${esc(existing?.date || todayISO())}" required></label>
        <label>Place / camp / kraal
          <input name="place" list="hc-places" autocomplete="off" placeholder="e.g. Kraal, Camp 2" value="${esc(existing ? existing.place || '' : s.lastPlace || '')}">
          <datalist id="hc-places">${places.map(p => `<option value="${esc(p)}">`).join('')}</datalist></label>
      </div>
      <fieldset><legend>What did you count?</legend>${chips('species', speciesOptions(), species, { multi: true })}</fieldset>
      <div id="hc-groups"></div>
      <div class="hc-total" id="hc-total"></div>
      <label>Notes <input name="notes" placeholder="optional — e.g. 3 lambs born this week, 1 ewe died" value="${esc(existing?.notes || '')}"></label>
      <button class="btn big primary" type="submit">Save head count</button>
      ${existing ? '<div class="row-btns spread"><span></span><button class="btn danger ghost" type="button" id="hc-del">Delete</button></div>' : ''}
    </form>`;

  const draft = () => ({ id: existing?.id, date: $('[name=date]', el).value, place: $('[name=place]', el).value.trim() });

  function renderGroups() {
    $('#hc-groups', el).innerHTML = species.map(sp => {
      const prev = previousCount(draft(), sp);
      return `<div class="tally-group"><h3>${SPECIES[sp].icon} ${SPECIES[sp].label}
          <span class="muted small" id="hc-sub-${sp}"></span></h3>
        ${SPECIES[sp].classes.map(c => {
          const n = tallies[sp]?.[c.key] || 0;
          const pn = prev?.tallies?.[sp]?.[c.key];
          return `<div class="tally"><span>${esc(c.short || c.label)}${pn != null ? `<small class="d-block muted">last time ${pn}</small>` : ''}</span><div class="stepper">
            <button type="button" class="step" data-step="${sp}|${c.key}|-1" aria-label="minus">−</button>
            <input class="tally-num" type="number" inputmode="numeric" min="0" step="1" data-num="${sp}|${c.key}" value="${n || ''}" placeholder="0" aria-label="${esc(c.label)}">
            <button type="button" class="step" data-step="${sp}|${c.key}|1" aria-label="plus">+</button></div></div>`;
        }).join('')}
        ${prev ? `<p class="muted small">Last time: <b>${sum(prev.tallies[sp])}</b> on ${fmtDate(prev.date)}${prev.place ? ` at ${esc(prev.place)}` : ''}</p>` : ''}
      </div>`;
    }).join('') || '<p class="muted">Choose cattle, sheep or goats above.</p>';
    renderTotals();
  }

  function renderTotals() {
    let all = 0;
    for (const sp of species) {
      const n = sum(tallies[sp]);
      all += n;
      const prev = previousCount(draft(), sp);
      const sub = $(`#hc-sub-${sp}`, el);
      if (sub) sub.innerHTML = ` · <b>${n}</b> ${diffBadge(n, prev ? sum(prev.tallies[sp]) : null)}`;
    }
    $('#hc-total', el).innerHTML = species.length > 1 ? `Total: <b>${all}</b> head` : '';
  }

  const setN = (sp, cls, n) => {
    tallies[sp] = tallies[sp] || {};
    tallies[sp][cls] = Math.max(0, Math.round(Number(n) || 0));
  };

  el.addEventListener('click', e => {
    const b = e.target.closest('[data-step]');
    if (!b) return;
    const [sp, cls, d] = b.dataset.step.split('|');
    setN(sp, cls, (tallies[sp]?.[cls] || 0) + Number(d));
    const inp = $(`[data-num="${sp}|${cls}"]`, el);
    if (inp) inp.value = tallies[sp][cls] || '';
    renderTotals();
  });
  el.addEventListener('input', e => {
    const i = e.target.closest('[data-num]');
    if (!i) return;
    const [sp, cls] = i.dataset.num.split('|');
    setN(sp, cls, i.value);
    renderTotals();
  });
  el.addEventListener('change', e => {
    if (e.target.name === 'species') { species = $$('input[name=species]:checked', el).map(x => x.value); renderGroups(); }
    if (e.target.name === 'place' || e.target.name === 'date') renderGroups();
  });
  // Select the number when tapped, so typing replaces it.
  el.addEventListener('focusin', e => { if (e.target.matches?.('.tally-num')) setTimeout(() => e.target.select(), 0); });

  $('#hc', el).onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const counted = species.filter(sp => sum(tallies[sp]) > 0);
    if (!counted.length) { toast('Type at least one number', 'bad'); return; }
    const clean = {};
    for (const sp of counted) clean[sp] = Object.fromEntries(Object.entries(tallies[sp]).filter(([, n]) => n > 0));
    const now = Date.now();
    await store.save('visit', {
      ...(existing || {}), mode: 'headcount', date: f.get('date'), place: (f.get('place') || '').trim(),
      species: counted, tallies: clean, notes: f.get('notes') || '', vax: [], campOnly: false,
      startedAt: existing?.startedAt || now, endedAt: existing?.endedAt || now, expectedIds: [],
    });
    await store.saveSettings({ lastHeadSpecies: counted, lastPlace: (f.get('place') || '').trim() || s.lastPlace });
    const total = counted.reduce((n, sp) => n + sum(clean[sp]), 0);
    toast(`Saved — ${total} head`, 'good');
    go('#/headcount');
  };
  const del = $('#hc-del', el);
  if (del) del.onclick = async () => {
    if (!(await confirmBox('Delete this head count?', `${fmtDate(existing.date)} · ${esc(existing.place || '')}`, 'Delete', true))) return;
    await store.remove('visit', existing.id);
    go('#/headcount');
  };

  renderGroups();
  return { static: true };
}
