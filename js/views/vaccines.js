// Vaccination programme: what is due, per vaccine, and programme settings.

import * as store from '../store.js';
import { SPECIES, SPECIES_KEYS, classLabel } from '../model.js';
import { programme, STATUS_LABEL, SOURCES, nextDueFor, windowsLabel, MONTH_NAMES } from '../vaccines.js';
import { vaccineOverview } from '../analysis.js';
import { esc, fmtDate, relDays, todayISO } from '../util.js';
import { $, $$, toast, modal, vaxBadge, speciesIcon, emptyState, go, chips, speciesOptions } from '../ui.js';

const MONTH_SHORT = MONTH_NAMES.map(m => m.slice(0, 3));
const monthsText = v => (v.months?.length ? windowsLabel(v.months) : v.repeatMonths == null ? 'by age' : v.status === 'state' ? 'when DVS says' : 'no set month');

/** Most recent vaccination round for this vaccine (a vaccinating visit), with how many head were done. */
export function lastRound(key, species) {
  const visits = store.visitsNewestFirst().filter(x => x.mode === 'vaccinate' && (x.vax || []).some(i => i.vaccineKey === key) && (!species || (x.species || []).includes(species)));
  const v = visits[0];
  if (!v) return null;
  const tagged = store.healthOfVisit(v.id).filter(h => h.vaccineKey === key).length;
  const untagged = Object.entries(v.tallies || {}).filter(([sp]) => !species || sp === species).reduce((n, [, t]) => n + Object.values(t).reduce((a, b) => a + b, 0), 0);
  return { visit: v, date: v.date, head: tagged + untagged };
}

/** Choose the months a vaccine is given on this farm. */
export function editMonths(key) {
  const s = store.settings();
  const v = programme(s).find(x => x.key === key);
  if (!v) return;
  const opts = MONTH_SHORT.map((m, i) => ({ value: String(i + 1), label: m }));
  modal({
    title: `Months for ${v.name}`,
    body: `<form class="form">
      <p class="small">Tick the months you vaccinate. Months next to each other are one round (March + April = once, in March or April). Separate months are separate rounds (March and September = twice a year).</p>
      <div class="month-pick">${chips('m', opts, v.months.map(String), { multi: true })}</div>
      <p class="muted small">Suggested: <b>${v.suggestedMonths.length ? windowsLabel(v.suggestedMonths) : 'no set month'}</b>${v.timing ? ' — ' + esc(v.timing) : ''}</p>
      ${v.status === 'compulsory' && v.repeatMonths ? `<p class="small">⚖️ The law still applies: never more than ${v.repeatMonths} months between vaccinations. HerdBook warns you before that date even if it falls before your month.</p>` : ''}
      <p class="muted small">Confirm the months with your state veterinarian — they can tell you what is needed in your area.</p>
      <div class="row-btns"><button class="btn primary" type="submit">Save</button>
        ${v.ownMonths ? '<button class="btn ghost" type="button" data-reset>Use suggested months</button>' : ''}</div>
    </form>`,
    onOpen: (el, close) => {
      const r = el.querySelector('[data-reset]');
      if (r) r.onclick = async () => { await setPlan(key, { months: undefined }); toast('Back to the suggested months'); close(); };
    },
    onSubmit: async f => {
      const months = f.getAll('m').map(Number).sort((a, b) => a - b);
      await setPlan(key, { months });
      toast(months.length ? `${v.name}: ${windowsLabel(months)}` : `${v.name}: no set month`, 'good');
    },
  });
}

async function setPlan(key, patch) {
  const s = store.settings();
  const cur = { ...((s.vaccinePlan || {})[key] || {}), ...patch };
  for (const k of Object.keys(cur)) if (cur[k] === undefined) delete cur[k];
  await store.saveSettings({ vaccinePlan: { ...(s.vaccinePlan || {}), [key]: cur } });
}

export function home(el, _p, qs) {
  let sp = qs.get('species') || 'all';
  const render = () => {
    const s = store.settings();
    const ov = vaccineOverview(s, sp === 'all' ? null : sp);
    const all = programme(s);
    el.innerHTML = `
      <div class="spread"><h1>Vaccinations</h1><a class="btn primary" href="#/start/vaccinate">💉 Start vaccinating</a></div>
      <div class="seg wide">${[['all', 'All'], ...SPECIES_KEYS.map(k => [k, `${SPECIES[k].icon} ${SPECIES[k].label}`])].map(([k, l]) => `<button data-sp="${k}" class="${sp === k ? 'active' : ''}">${l}</button>`).join('')}</div>
      <p class="muted small">Namibian programme. <b>Compulsory</b> = required by the Animal Health Regulations 2018. Always follow the product label and your state veterinarian.</p>
      ${monthCard(all.filter(v => v.enabled && (sp === 'all' || v.species.includes(sp))), sp)}
      ${ov.length ? ov.map(({ v, groups, needs }) => `
        <a class="card vax-card ${needs ? (v.status === 'compulsory' ? 'bad-soft' : 'warn-soft') : ''}" href="#/vaccine/${v.key}">
          <div class="spread"><b>${esc(v.name)}</b><span class="badge ${v.status === 'compulsory' ? 'bad' : v.status === 'state' ? 'warn' : 'muted'}">${STATUS_LABEL[v.status]}</span></div>
          <div class="muted small">${v.species.map(speciesIcon).join(' ')} 📅 <b>${esc(monthsText(v))}</b> · ${esc(v.timing || '')}</div>
          <div class="vax-counts">
            ${groups.overdue.length ? `<span class="badge bad">${groups.overdue.length} overdue</span>` : ''}
            ${groups.due.length ? `<span class="badge warn">${groups.due.length} due now</span>` : ''}
            ${groups.missed.length ? `<span class="badge bad">${groups.missed.length} missed</span>` : ''}
            ${groups.soon.length ? `<span class="badge warn-soft">${groups.soon.length} due within 30 days</span>` : ''}
            ${groups.ok.length + groups.done.length ? `<span class="badge good">${groups.ok.length + groups.done.length} up to date</span>` : ''}
            ${groups['too-young'].length ? `<span class="badge muted">${groups['too-young'].length} too young</span>` : ''}
          </div>
        </a>`).join('') : emptyState('No vaccines switched on', 'Switch vaccines on below.')}
      <details class="card"><summary><b>Programme settings</b> — switch vaccines on or off, add your own</summary>
        <div class="prog-list">${all.filter(v => sp === 'all' || v.species.includes(sp)).map(v => `
          <label class="check prog-item"><input type="checkbox" data-toggle="${v.key}" ${v.enabled ? 'checked' : ''}>
            <span><b>${esc(v.name)}</b> <span class="badge ${v.status === 'compulsory' ? 'bad' : 'muted'}">${STATUS_LABEL[v.status]}</span>
            <span class="muted small d-block">${v.species.map(speciesIcon).join(' ')} ${esc(v.timing || '')}</span>
            <button type="button" class="chip-btn" data-months="${v.key}">📅 ${esc(monthsText(v))}${v.ownMonths ? ' (yours)' : ''} — change</button>
            ${v.law ? `<span class="small d-block">⚖️ ${esc(v.law)}</span>` : ''}
            ${v.notes ? `<span class="small d-block">${esc(v.notes)}</span>` : ''}
            ${v.custom ? `<button type="button" class="link-btn small" data-del-custom="${v.key}">remove</button>` : ''}</span></label>`).join('')}</div>
        <button class="btn" id="add-custom">+ Add another vaccine</button>
        <h3>Sources</h3><ul class="small">${SOURCES.map(x => `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.label)}</a></li>`).join('')}</ul>
      </details>`;
  };
  render();
  el.addEventListener('click', async e => {
    const b = e.target.closest('[data-sp]');
    if (b) { sp = b.dataset.sp; render(); return; }
    const m = e.target.closest('[data-months]');
    if (m) { e.preventDefault(); editMonths(m.dataset.months); return; }
    const d = e.target.closest('[data-del-custom]');
    if (d) {
      e.preventDefault();
      const s = store.settings();
      await store.saveSettings({ customVaccines: (s.customVaccines || []).filter(v => v.key !== d.dataset.delCustom) });
      return;
    }
    if (e.target.id === 'add-custom') addCustom();
  });
  el.addEventListener('change', async e => {
    const t = e.target.closest('[data-toggle]');
    if (!t) return;
    const s = store.settings();
    await store.saveSettings({ vaccinePlan: { ...(s.vaccinePlan || {}), [t.dataset.toggle]: { ...((s.vaccinePlan || {})[t.dataset.toggle] || {}), enabled: t.checked } } });
  });
  return { onChange: () => { const open = $('details', el)?.open; render(); if (open) $('details', el).open = true; } };
}

function addCustom() {
  modal({
    title: 'Add a vaccine',
    body: `<form class="form">
      <label>Name <input name="name" required placeholder="e.g. Orf (vuilbek)"></label>
      <fieldset><legend>For</legend>${chips('species', speciesOptions(), ['cattle'], { multi: true })}</fieldset>
      <label>From age (months) <input type="number" name="minAgeMonths" value="3" min="0"></label>
      <label>Injections the first time <input type="number" name="doses" value="1" min="1" max="3"></label>
      <label>Weeks between first injections <input type="number" name="boosterWeeks" value="4" min="1"></label>
      <label>Repeat every (months, empty = once only) <input type="number" name="repeatMonths" value="12" min="1"></label>
      <label>Notes <input name="notes"></label>
      <button class="btn primary" type="submit">Add</button></form>`,
    onSubmit: async f => {
      const species = f.getAll('species');
      if (!species.length) { toast('Choose at least one species', 'bad'); return false; }
      const s = store.settings();
      const v = {
        key: 'c_' + Date.now().toString(36), name: f.get('name'), species,
        minAgeMonths: Number(f.get('minAgeMonths') || 0), doses: Number(f.get('doses') || 1),
        boosterWeeks: Number(f.get('boosterWeeks') || 4),
        repeatMonths: f.get('repeatMonths') ? Number(f.get('repeatMonths')) : null,
        notes: f.get('notes') || '', timing: '',
      };
      await store.saveSettings({ customVaccines: [...(s.customVaccines || []), v] });
      toast('Added', 'good');
    },
  });
}

export function one(el, [key]) {
  const s = store.settings();
  const ov = vaccineOverview(s).find(x => x.v.key === key) || (() => {
    // switched off: still show it
    const v = programme(s).find(x => x.key === key);
    return v ? vaccineOverview({ ...s, vaccinePlan: { ...(s.vaccinePlan || {}), [key]: { ...((s.vaccinePlan || {})[key] || {}), enabled: true } } }).find(x => x.v.key === key) : null;
  })();
  if (!ov) { el.innerHTML = emptyState('Unknown vaccine', '', '<a class="btn" href="#/vaccines">Back</a>'); return {}; }
  const { v, groups } = ov;
  const section = (title, items, showDue = true) => items.length ? `<div class="card"><h2>${title} (${items.length})</h2><div class="list">${items
    .sort((a, b) => String(a.st.due || '').localeCompare(String(b.st.due || '')))
    .map(({ a, st }) => `<a class="row" href="#/animal/${a.id}"><div class="row-main"><b class="tag">${esc(a.tag)}</b> ${speciesIcon(a.species)} ${esc(classLabel(a.species, a.cls))}
      <div class="muted small">${st.last ? `last ${fmtDate(st.last.date)}` : 'never'}${showDue && st.due ? ` · due ${st.by ? `${fmtDate(st.due)} – ${fmtDate(st.by)}` : `${fmtDate(st.due)} (${relDays(st.due)})`}` : ''}${st.text ? ` · ${esc(st.text)}` : ''}</div></div>${vaxBadge(st.state)}</a>`).join('')}</div></div>` : '';
  const round = lastRound(v.key);
  el.innerHTML = `
    <div class="card"><h1>${esc(v.name)}</h1>
      <p><span class="badge ${v.status === 'compulsory' ? 'bad' : 'muted'}">${STATUS_LABEL[v.status]}</span> ${v.law ? `⚖️ ${esc(v.law)}` : ''}</p>
      <p>${esc(v.timing || '')}</p>
      <p>📅 Planned: <b>${esc(monthsText(v))}</b>${v.ownMonths ? ' <span class="badge muted">your months</span>' : v.months.length ? ' <span class="badge muted">suggested</span>' : ''} <button class="link-btn small" id="months">change</button></p>
      ${round ? `<p class="small">Last round: <a href="#/visit/${round.visit.id}">${fmtDate(round.date)}</a> · ${round.head} head</p>` : ''}
      ${v.notes ? `<p class="small">${esc(v.notes)}</p>` : ''}
      <div class="row-btns"><button class="btn primary" id="go-vax">💉 Vaccinate now</button>
        <button class="btn ghost" id="past">Record past vaccination…</button></div>
      <p class="muted small">Starting out? Use <b>Record past vaccination</b> to enter what was already done (e.g. "all cattle on 15 March"), so the due dates are right.</p></div>
    ${section('Overdue', groups.overdue)}${section('Missed (too old now)', groups.missed, false)}${section('Due now', groups.due)}${section('Due within 30 days', groups.soon)}
    ${section('Too young yet', groups['too-young'])}${section('Up to date', [...groups.ok, ...groups.done])}`;
  $('#months', el).onclick = () => editMonths(v.key);
  $('#past', el).onclick = () => {
    const needs = [...groups.overdue, ...groups.due, ...groups.missed].map(x => x.a);
    const allA = Object.values(groups).flat().map(x => x.a);
    modal({
      title: `Record past ${v.name}`,
      body: `<form class="form">
        <label>Date it was given <input type="date" name="date" value="${todayISO()}" required></label>
        <fieldset><legend>Which animals</legend>
          <label class="check"><input type="radio" name="who" value="needs" checked> The ${needs.length} animals showing as due / overdue / never done</label>
          <label class="check"><input type="radio" name="who" value="all"> All ${allA.length} animals this vaccine applies to</label></fieldset>
        <label>Product <input name="product" placeholder="${esc(v.products || '')}"></label>
        <label>Batch / lot no. <input name="batch"></label>
        <label>Given by <input name="by" value="${esc(store.settings().lastBy || '')}"></label>
        <p class="muted small">Only animals already on the farm on that date are included.</p>
        <button class="btn primary" type="submit">Save</button></form>`,
      onSubmit: async f => {
        const date = f.get('date');
        const list = (f.get('who') === 'all' ? allA : needs).filter(a => !a.birthDate || a.birthDate <= date);
        const recs = list.map(a => {
          const prior = store.healthOfAnimal(a.id).filter(h => h.vaccineKey === v.key && h.date < date).length;
          return { type: 'vaccine', vaccineKey: v.key, name: v.name, animalId: a.id, date, product: f.get('product'), batch: f.get('batch'), by: f.get('by'), nextDue: nextDueFor(v, date, prior), note: 'Entered from earlier records' };
        });
        if (recs.length) await store.save('health', recs);
        toast(`Recorded for ${recs.length} animals`, 'good');
      },
    });
  };
  $('#go-vax', el).onclick = async () => {
    await store.saveSettings({ lastSpecies: v.species.filter(x => SPECIES[x]) });
    go('#/start/vaccinate');
    setTimeout(() => {
      const cb = document.querySelector(`input[name=vax][value="${key}"]`);
      if (cb && !cb.checked) cb.click();
    }, 80);
  };
  return {};
}

// ------------------------------------------------------------------ calendar
function inMonth(v, m) { return (v.months || []).includes(m); }

/** "This month / next month" summary on the Vaccines tab. */
function monthCard(list, sp) {
  const now = new Date();
  const m1 = now.getMonth() + 1, m2 = (m1 % 12) + 1;
  const line = m => {
    const items = list.filter(v => inMonth(v, m));
    return items.length ? items.map(v => `<a href="#/vaccine/${v.key}">${esc(v.name)}</a> ${v.species.filter(x => sp === 'all' || x === sp).map(speciesIcon).join('')}`).join(' · ') : '<span class="muted">nothing planned</span>';
  };
  return `<div class="card cal-card"><div class="spread"><h2>📅 Vaccination calendar</h2><a class="btn small" href="#/vaccines/calendar${sp !== 'all' ? '?species=' + sp : ''}">Whole year</a></div>
    <p><b>${MONTH_NAMES[m1 - 1]}</b> (this month): ${line(m1)}</p>
    <p><b>${MONTH_NAMES[m2 - 1]}</b>: ${line(m2)}</p>
    ${(() => {
      if (list.some(v => inMonth(v, m1) || inMonth(v, m2))) return '';
      for (let k = 2; k < 12; k++) {
        const m = ((m1 - 1 + k) % 12) + 1;
        if (list.some(v => inMonth(v, m))) return `<p><b>Next: ${MONTH_NAMES[m - 1]}</b> — ${line(m)}</p>`;
      }
      return '';
    })()}
    <p class="muted small">Suggested months — change them to suit your farm and confirm with your state vet.</p></div>`;
}

export function calendar(el, _p, qs) {
  let sp = qs.get('species') || 'all';
  const render = () => {
    const s = store.settings();
    const list = programme(s).filter(v => v.enabled && (sp === 'all' || v.species.includes(sp)));
    const ov = new Map(vaccineOverview(s, sp === 'all' ? null : sp).map(x => [x.v.key, x]));
    const nowM = new Date().getMonth() + 1;
    const noMonth = list.filter(v => !v.months.length);
    el.innerHTML = `
      <div class="report-bar no-print"><a class="btn ghost" href="#/vaccines">‹ Vaccines</a><a class="btn" href="#/report/calendar${sp !== 'all' ? '?species=' + sp : ''}">🖨 Print</a></div>
      <h1>Vaccination calendar</h1>
      <div class="seg wide">${[['all', 'All'], ...SPECIES_KEYS.map(k => [k, `${SPECIES[k].icon} ${SPECIES[k].label}`])].map(([k, l]) => `<button data-sp="${k}" class="${sp === k ? 'active' : ''}">${l}</button>`).join('')}</div>
      <p class="muted small">Which vaccine to give in which month. These are <b>suggested months</b> from common Namibian practice — DVS and the Meat Board publish no national month calendar, so confirm with your state vet. Tap a vaccine to change its months.</p>
      <div class="cal">${MONTH_NAMES.map((name, i) => {
        const m = i + 1;
        const items = list.filter(v => inMonth(v, m));
        return `<div class="cal-month ${m === nowM ? 'now' : ''}"><h3>${name}${m === nowM ? ' <span class="badge warn">this month</span>' : ''}</h3>
          ${items.length ? items.map(v => {
            const o = ov.get(v.key);
            const need = o ? o.groups.overdue.length + o.groups.due.length + o.groups.missed.length + (m === nowM ? 0 : o.groups.soon.length) : 0;
            const r = lastRound(v.key, sp === 'all' ? null : sp);
            return `<button class="cal-item ${v.status === 'compulsory' ? 'law' : ''}" data-months="${v.key}">
              <span><b>${esc(v.name)}</b> ${v.species.filter(x => sp === 'all' || x === sp).map(speciesIcon).join('')}${v.status === 'compulsory' ? ' <span class="badge bad">law</span>' : ''}</span>
              <span class="muted small">${esc(windowsLabel(v.months))}${r ? ` · last done ${fmtDate(r.date)} (${r.head} head)` : ''}${need && m === nowM ? ` · <b class="txt-bad">${need} tagged due</b>` : ''}</span></button>`;
          }).join('') : '<p class="muted small">Nothing planned</p>'}</div>`;
      }).join('')}</div>
      ${noMonth.length ? `<div class="card"><h2>No set month</h2><p class="muted small">These depend on age, mating time or the state vet — or you have not picked months yet.</p>
        ${noMonth.map(v => `<button class="cal-item" data-months="${v.key}"><span><b>${esc(v.name)}</b> ${v.species.map(speciesIcon).join('')} <span class="badge muted">${esc(monthsText(v))}</span></span><span class="muted small">${esc(v.timing || '')}</span></button>`).join('')}</div>` : ''}`;
  };
  render();
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-sp]');
    if (b) { sp = b.dataset.sp; render(); return; }
    const m = e.target.closest('[data-months]');
    if (m) editMonths(m.dataset.months);
  });
  return { onChange: render };
}
