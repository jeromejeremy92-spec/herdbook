// Printable reports. Each report is shown on screen as a "paper" page with a Print button.
// On iPhone/iPad: Print → pinch out on the preview (or Share) → Save to Files as PDF.

import * as store from '../store.js';
import { SPECIES, SPECIES_KEYS, classLabel, sexLabel, STATUSES } from '../model.js';
import { programme, vaccineStatus, applies, STATUS_LABEL, SOURCES, windowsLabel, MONTH_NAMES } from '../vaccines.js';
import { analyseVisit, stockRegister, onFarm, vaccineOverview } from '../analysis.js';
import { parseQuery, normTag } from '../tags.js';
import { esc, todayISO, fmtDate, fmtDateTime, fmtTime, ageLabel, isoDate, toCSV, addMonths } from '../util.js';
import { $, toast, chips, speciesOptions, download, emptyState } from '../ui.js';

// ------------------------------------------------------------------ menu
export function home(el) {
  const year = new Date().getFullYear();
  el.innerHTML = `
    <h1>Reports</h1>
    <form class="card form" id="cert">
      <h2>🧾 Vaccination certificate (for selling)</h2>
      <p class="muted small">Every vaccination and treatment for the animals you choose, with your farm details and signature lines.</p>
      ${chips('pick', [{ value: 'species', label: 'All on farm' }, { value: 'tags', label: 'Chosen tags' }, { value: 'sold', label: 'Sold in a period' }], 'species')}
      <div data-show="species">${chips('species', speciesOptions(), 'cattle')}</div>
      <label data-show="tags" hidden>Ear tags (full or partial, separated by commas or new lines)
        <textarea name="tags" rows="3" placeholder="9125648, 9125651&#10;or 912.48"></textarea></label>
      <div data-show="sold" hidden class="two">
        <label>From <input type="date" name="from" value="${year}-01-01"></label>
        <label>To <input type="date" name="to" value="${todayISO()}"></label></div>
      <label class="check"><input type="checkbox" name="detail" checked> Include full history for each animal</label>
      <button class="btn primary" type="submit">Show certificate</button>
    </form>
    <div class="card"><h2>📅 Vaccination schedule</h2><p class="muted small">Programme, when each vaccine is due and a per-animal table of last/next dates.</p>
      <div class="row-btns">${SPECIES_KEYS.map(k => `<a class="btn" href="#/report/schedule?species=${k}">${SPECIES[k].icon} ${SPECIES[k].label}</a>`).join('')}</div></div>
    <div class="card"><h2>🗓 Vaccination calendar</h2><p class="muted small">One page: which vaccine in which month, as planned for this farm.</p>
      <div class="row-btns">${SPECIES_KEYS.map(k => `<a class="btn" href="#/report/calendar?species=${k}">${SPECIES[k].icon} ${SPECIES[k].label}</a>`).join('')}<a class="btn" href="#/report/calendar">All</a></div></div>
    <div class="card"><h2>📋 Herd register</h2><p class="muted small">All animals on the farm with tag, type, age and last seen.</p>
      <div class="row-btns">${SPECIES_KEYS.map(k => `<a class="btn" href="#/report/register?species=${k}">${SPECIES[k].icon} ${SPECIES[k].label}</a>`).join('')}<a class="btn" href="#/report/register">All</a></div></div>
    <form class="card form" id="stock"><h2>📒 Stock register (reg. 33)</h2>
      <p class="muted small">Animals born, bought, sold, died — with running totals, like the official register.</p>
      ${chips('species', speciesOptions(), 'cattle')}
      <div class="two"><label>From <input type="date" name="from" value="${year}-01-01"></label><label>To <input type="date" name="to" value="${todayISO()}"></label></div>
      <button class="btn" type="submit">Show stock register</button></form>
    <div class="card"><h2>✓ Count reports</h2><p class="muted small">Open any past visit on the Count tab and tap Print.</p></div>
    <div class="card"><h2>⬇️ Spreadsheets (CSV)</h2><p class="muted small">Open in Excel or Numbers.</p>
      <div class="row-btns"><button class="btn" data-csv="animals">Animals</button><button class="btn" data-csv="health">Vaccinations & treatments</button><button class="btn" data-csv="counts">Counts (every tick)</button></div></div>`;

  const cert = $('#cert', el);
  cert.addEventListener('change', e => {
    if (e.target.name === 'pick') el.querySelectorAll('#cert [data-show]').forEach(x => { x.hidden = x.dataset.show !== e.target.value; });
  });
  cert.onsubmit = e => {
    e.preventDefault();
    const f = new FormData(cert);
    const p = new URLSearchParams();
    const pick = f.get('pick');
    if (pick === 'species') p.set('species', f.get('species'));
    if (pick === 'tags') { if (!String(f.get('tags')).trim()) { toast('Type some ear tags', 'bad'); return; } p.set('tags', String(f.get('tags')).trim()); }
    if (pick === 'sold') { p.set('soldFrom', f.get('from')); p.set('soldTo', f.get('to')); }
    if (f.get('detail')) p.set('detail', '1');
    location.hash = `#/report/cert?${p}`;
  };
  $('#stock', el).onsubmit = e => {
    e.preventDefault();
    const f = new FormData(e.target);
    location.hash = `#/report/stock?species=${f.get('species')}&from=${f.get('from')}&to=${f.get('to')}`;
  };
  el.addEventListener('click', e => {
    const b = e.target.closest('[data-csv]');
    if (b) exportCSV(b.dataset.csv);
  });
  return { static: true };
}

// ------------------------------------------------------------------ show a report
export function show(el, [kind, id], qs) {
  let html;
  try {
    if (kind === 'cert') html = certificate(qs);
    else if (kind === 'schedule') html = schedule(qs.get('species') || 'cattle');
    else if (kind === 'calendar') html = calendarPaper(qs.get('species'));
    else if (kind === 'register') html = register(qs.get('species'));
    else if (kind === 'stock') html = stockReport(qs.get('species') || 'cattle', qs.get('from'), qs.get('to'));
    else if (kind === 'visit') html = visitPaper(id);
    else html = emptyState('Unknown report', '');
  } catch (e) {
    console.error(e);
    html = `<p class="txt-bad">${esc(e.message)}</p>`;
  }
  el.innerHTML = `
    <div class="report-bar no-print"><button class="btn ghost" id="back">‹ Back</button><button class="btn primary" id="print">🖨 Print / Save PDF</button></div>
    <div class="paper ${kind === 'schedule' || kind === 'calendar' ? 'landscape' : ''}">${html}</div>`;
  $('#back', el).onclick = () => history.back();
  $('#print', el).onclick = () => {
    window.print();
  };
  return {};
}

function farmHeader(title, subtitle = '') {
  const s = store.settings();
  const rows = [
    ['Owner', s.ownerName], ['Farm', s.farmName], ['Farm no. / establishment', s.farmNumber], ['Stock brand', s.brandNumber],
    ['Region / district', [s.region, s.district].filter(Boolean).join(' / ')], ['State vet office', s.stateVet], ['Phone', s.phone],
  ].filter(([, v]) => v);
  return `<header class="p-head"><div><h1>${esc(title)}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>
    <div class="p-meta">Printed ${fmtDate(todayISO())}</div></header>
    ${rows.length ? `<table class="p-farm">${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>` : '<p class="p-warn no-print">Tip: add your farm details in Settings so they print here.</p>'}`;
}
const signature = (who = ['Owner / manager', 'State veterinarian / official (stamp)']) => `
  <div class="p-sign">${who.map(w => `<div><div class="line"></div><small>${esc(w)} — signature & date</small></div>`).join('')}</div>`;
const footer = () => `<footer class="p-foot">Recorded with HerdBook. Programme based on the Namibian Animal Health Regulations 2018 (Government Gazette 6803) and recommended practice; always follow product labels and your state veterinarian.</footer>`;

// ------------------------------------------------------------------ certificate
function selectAnimals(qs) {
  if (qs.get('animal')) return [store.get('animal', qs.get('animal'))].filter(Boolean);
  if (qs.get('tags')) {
    const wanted = qs.get('tags').split(/[,;\n]+/).map(t => t.trim()).filter(Boolean);
    const all = store.all('animal');
    const out = new Map();
    for (const w of wanted) {
      const exact = all.filter(a => normTag(a.tag) === normTag(w));
      const hits = exact.length ? exact : all.filter(a => {
        const parts = parseQuery(w);
        const t = normTag(a.tag);
        return parts.length > 1 ? t.startsWith(parts[0]) && t.endsWith(parts[parts.length - 1]) : t.endsWith(parts[0]) || t.startsWith(parts[0]);
      });
      if (hits.length === 1 || exact.length) hits.forEach(a => out.set(a.id, a));
    }
    return [...out.values()];
  }
  if (qs.get('soldFrom')) {
    const f = qs.get('soldFrom'), t = qs.get('soldTo') || todayISO();
    return store.all('animal').filter(a => a.status === 'sold' && a.statusDate >= f && a.statusDate <= t);
  }
  const sp = qs.get('species');
  return onFarm().filter(a => !sp || a.species === sp);
}

function certificate(qs) {
  const animals = selectAnimals(qs).sort((a, b) => normTag(a.tag).localeCompare(normTag(b.tag), undefined, { numeric: true }));
  const flockSp = !qs.get('tags') && !qs.get('soldFrom') && !qs.get('animal') ? qs.get('species') : null;
  if (!animals.length) {
    const fr = flockSp ? flockRounds(flockSp) : '';
    if (!fr) return farmHeader('Vaccination & treatment record') + '<p>No animals match this selection.</p>';
    return farmHeader('Vaccination & treatment record', `${SPECIES[flockSp].label} — animals without ear tags`) + fr +
      `<p class="small">I declare that the information above is a true record of the vaccinations and treatments given to these animals.</p>${signature()}${footer()}`;
  }
  const s = store.settings();
  const species = [...new Set(animals.map(a => a.species))];
  const detail = qs.get('detail') === '1' || animals.length === 1;
  let html = farmHeader('Vaccination & treatment record', `${animals.length} animal${animals.length === 1 ? '' : 's'} · ${species.map(x => SPECIES[x].label).join(', ')}`);

  for (const sp of species) {
    const list = animals.filter(a => a.species === sp);
    const vaxes = programme(s).filter(v => v.species.includes(sp) && (v.enabled || list.some(a => store.healthOfAnimal(a.id).some(h => h.vaccineKey === v.key))));
    html += `<h2>${SPECIES[sp].label} — summary</h2>
      <table class="p-tbl small"><thead><tr><th>Ear tag</th><th>Type</th><th>Age</th>${vaxes.map(v => `<th>${esc(v.name.replace(/\s*\(.*\)/, ''))}${v.status === 'compulsory' ? ' *' : ''}</th>`).join('')}</tr></thead><tbody>
      ${list.map(a => {
        const h = store.healthOfAnimal(a.id);
        return `<tr><td><b>${esc(a.tag)}</b></td><td>${esc(classLabel(a.species, a.cls))}</td><td>${esc(ageLabel(a.birthDate))}</td>${vaxes.map(v => {
          if (!applies(v, a)) return '<td class="na">n/a</td>';
          const st = vaccineStatus(v, a, h);
          return `<td class="${['overdue', 'missed'].includes(st.state) ? 'p-bad' : ''}">${st.last ? fmtDate(st.last.date) : st.state === 'too-young' ? 'too young' : '—'}</td>`;
        }).join('')}</tr>`;
      }).join('')}</tbody></table>
      <p class="small">* compulsory by law. Dates show the most recent vaccination.</p>`;
  }

  if (flockSp) html += flockRounds(flockSp);

  if (detail) {
    html += '<h2>Full history per animal</h2>';
    for (const a of animals) {
      const h = store.healthOfAnimal(a.id).slice().sort((x, y) => (x.date < y.date ? -1 : 1));
      html += `<section class="p-animal"><h3>${esc(a.tag)} — ${esc(SPECIES[a.species].label)}, ${esc(classLabel(a.species, a.cls, false))}, ${esc(sexLabel(a))}</h3>
        <p class="small">${[a.birthDate && `Born ${fmtDate(a.birthDate)}${a.birthApprox ? ' (approx.)' : ''}`, a.breed && `Breed ${a.breed}`, a.colour && `Colour ${a.colour}`, a.rfid && `RFID ${a.rfid}`, a.acquired === 'bought' && `Bought${a.acquiredFrom ? ' from ' + a.acquiredFrom : ''}${a.acquiredDate ? ' on ' + fmtDate(a.acquiredDate) : ''}`].filter(Boolean).map(esc).join(' · ')}</p>
        ${h.length ? `<table class="p-tbl small"><thead><tr><th>Date</th><th>Vaccine / treatment</th><th>Product</th><th>Batch</th><th>Dose</th><th>Given by</th></tr></thead><tbody>
          ${h.map(x => `<tr><td>${fmtDate(x.date)}</td><td>${esc(x.name)}</td><td>${esc(x.product || '')}</td><td>${esc(x.batch || '')}</td><td>${esc(x.dose || '')}</td><td>${esc(x.by || '')}</td></tr>`).join('')}</tbody></table>` : '<p class="small">No vaccinations recorded.</p>'}
      </section>`;
    }
  }
  html += `<p class="small">I declare that the information above is a true record of the vaccinations and treatments given to these animals.</p>${signature()}${footer()}`;
  return html;
}

/** Vaccinations given to animals without ear tags (counted in groups on vaccinating visits). */
function flockRounds(sp) {
  const visits = store.visitsNewestFirst().filter(v => v.mode === 'vaccinate' && v.tallies?.[sp] && Object.values(v.tallies[sp]).some(n => n > 0)).slice().reverse();
  if (!visits.length) return '';
  return `<h2>${SPECIES[sp].label} without ear tags — vaccinated as a group</h2>
    <table class="p-tbl small"><thead><tr><th>Date</th><th>Place</th><th>Head (by type)</th><th>Vaccine / treatment</th><th>Product</th><th>Batch</th><th>Given by</th></tr></thead><tbody>
    ${visits.map(v => {
      const t = v.tallies[sp];
      const n = Object.values(t).reduce((a, b) => a + b, 0);
      const by = Object.entries(t).filter(([, x]) => x > 0).map(([c, x]) => `${x} ${esc(classLabel(sp, c))}`).join(', ');
      return (v.vax || []).map((x, i) => `<tr>${i === 0 ? `<td rowspan="${v.vax.length}">${fmtDate(v.date)}</td><td rowspan="${v.vax.length}">${esc(v.place || '')}</td><td rowspan="${v.vax.length}"><b>${n}</b><br><small>${by}</small></td>` : ''}<td>${esc(x.name)}</td><td>${esc(x.product || '')}</td><td>${esc(x.batch || '')}</td><td>${esc(v.by || '')}</td></tr>`).join('');
    }).join('')}</tbody></table>`;
}

// ------------------------------------------------------------------ calendar (printable)
function calendarPaper(sp) {
  const s = store.settings();
  const list = programme(s).filter(v => v.enabled && (!sp || v.species.includes(sp)));
  const noMonth = list.filter(v => !v.months?.length);
  return farmHeader(`Vaccination calendar${sp ? ' — ' + SPECIES[sp].label : ''}`, 'Months this farm plans to vaccinate') + `
    <table class="p-tbl small cal-tbl"><thead><tr><th>Vaccine</th><th>Animals</th>${MONTH_NAMES.map(m => `<th>${m.slice(0, 3)}</th>`).join('')}</tr></thead><tbody>
    ${list.filter(v => v.months?.length).map(v => `<tr><td><b>${esc(v.name)}</b>${v.status === 'compulsory' ? ' *' : ''}</td><td>${v.species.filter(x => !sp || x === sp).map(x => SPECIES[x].label).join(', ')}</td>${MONTH_NAMES.map((_, i) => `<td class="${v.months.includes(i + 1) ? 'cal-on' : ''}">${v.months.includes(i + 1) ? '●' : ''}</td>`).join('')}</tr>`).join('')}
    </tbody></table>
    <p class="small">* compulsory by law (Animal Health Regulations 2018) — never more than 12 months between anthrax vaccinations for cattle.</p>
    ${noMonth.length ? `<h2>No set month</h2><ul class="small">${noMonth.map(v => `<li><b>${esc(v.name)}</b> — ${esc(v.timing || '')}</li>`).join('')}</ul>` : ''}
    <p class="small">Months are suggestions from common Namibian practice, adjusted by the farm. Confirm with your state veterinarian.</p>${footer()}`;
}

// ------------------------------------------------------------------ schedule
function schedule(sp) {
  const s = store.settings();
  const ov = vaccineOverview(s, sp);
  const animals = onFarm().filter(a => a.species === sp && a.status !== 'missing').sort((a, b) => normTag(a.tag).localeCompare(normTag(b.tag), undefined, { numeric: true }));
  const vaxes = ov.map(x => x.v);
  // 12-month plan
  const months = [];
  for (let i = 0; i < 12; i++) {
    const iso = addMonths(todayISO().slice(0, 8) + '01', i);
    const m = Number(iso.slice(5, 7));
    const ym = iso.slice(0, 7);
    const items = [];
    for (const { v, groups } of ov) {
      // animals due in this month; the first month also carries everything already overdue
      const due = Object.values(groups).flat().filter(x => x.st.due && (x.st.due.slice(0, 7) === ym || (i === 0 && x.st.due.slice(0, 7) < ym))).length;
      if (due) items.push(`${esc(v.name)} — ${due}`);
      else if (v.months?.includes(m)) items.push(`<span class="p-muted">${esc(v.name)} (planned ${esc(windowsLabel(v.months))})</span>`);
    }
    months.push({ iso, items });
  }
  const MN = MONTH_NAMES;

  return farmHeader(`Vaccination schedule — ${SPECIES[sp].label}`, `${animals.length} animals on farm`) + `
    <h2>Programme</h2>
    <table class="p-tbl small"><thead><tr><th>Vaccine</th><th>Status</th><th>When</th><th>Due / overdue now</th></tr></thead><tbody>
      ${ov.map(({ v, groups }) => `<tr><td><b>${esc(v.name)}</b>${v.law ? `<br><small>${esc(v.law)}</small>` : ''}</td><td>${STATUS_LABEL[v.status]}</td>
        <td>${v.months?.length ? `<b>${esc(windowsLabel(v.months))}</b><br>` : ''}${esc(v.timing || '')}${v.notes ? `<br><small>${esc(v.notes)}</small>` : ''}</td>
        <td>${groups.overdue.length + groups.due.length + groups.missed.length} now · ${groups.soon.length} within 30 days</td></tr>`).join('')}
    </tbody></table>
    ${flockRounds(sp)}
    <h2>Next 12 months</h2>
    <table class="p-tbl small"><tbody>${months.map(m => `<tr><th>${MN[Number(m.iso.slice(5, 7)) - 1]} ${m.iso.slice(0, 4)}</th><td>${m.items.join('<br>') || '—'}</td></tr>`).join('')}</tbody></table>
    <h2>Per animal — last given / next due</h2>
    <table class="p-tbl xsmall"><thead><tr><th>Tag</th><th>Type</th><th>Age</th>${vaxes.map(v => `<th>${esc(v.name.replace(/\s*\(.*\)/, ''))}</th>`).join('')}</tr></thead><tbody>
      ${animals.map(a => {
        const h = store.healthOfAnimal(a.id);
        return `<tr><td><b>${esc(a.tag)}</b></td><td>${esc(classLabel(a.species, a.cls))}</td><td>${esc(ageLabel(a.birthDate))}</td>${vaxes.map(v => {
          if (!applies(v, a)) return '<td class="na">n/a</td>';
          const st = vaccineStatus(v, a, h);
          const bad = ['overdue', 'missed', 'due'].includes(st.state);
          return `<td class="${bad ? 'p-bad' : ''}">${st.last ? fmtDate(st.last.date) : '—'}${st.due ? `<br>→ ${fmtDate(st.due)}` : st.state === 'done' ? '<br>done' : ''}</td>`;
        }).join('')}</tr>`;
      }).join('')}</tbody></table>
    <h3>Sources</h3><ul class="xsmall">${SOURCES.map(x => `<li>${esc(x.label)} — ${esc(x.url)}</li>`).join('')}</ul>
    ${footer()}`;
}

// ------------------------------------------------------------------ register
function register(sp) {
  const animals = onFarm().filter(a => !sp || a.species === sp).sort((a, b) => a.species.localeCompare(b.species) || normTag(a.tag).localeCompare(normTag(b.tag), undefined, { numeric: true }));
  const counts = SPECIES_KEYS.map(k => {
    const l = animals.filter(a => a.species === k);
    if (!l.length) return '';
    return `<p><b>${SPECIES[k].label}: ${l.length}</b> — ${SPECIES[k].classes.map(c => [c, l.filter(a => a.cls === c.key).length]).filter(([, n]) => n).map(([c, n]) => `${esc(c.short || c.label)} ${n}`).join(', ')}</p>`;
  }).join('');
  return farmHeader(`Herd register${sp ? ' — ' + SPECIES[sp].label : ''}`, `${animals.length} animals on farm`) + counts + `
    <table class="p-tbl small"><thead><tr><th>#</th><th>Ear tag</th><th>Species</th><th>Type</th><th>Sex</th><th>Age</th><th>Breed / colour</th><th>Camp</th><th>Last seen</th><th>Status</th></tr></thead><tbody>
    ${animals.map((a, i) => {
      const ls = store.lastSeen(a.id);
      return `<tr><td>${i + 1}</td><td><b>${esc(a.tag)}</b></td><td>${SPECIES[a.species].label}</td><td>${esc(classLabel(a.species, a.cls))}</td><td>${esc(sexLabel(a))}</td><td>${esc(ageLabel(a.birthDate))}</td><td>${esc([a.breed, a.colour].filter(Boolean).join(', '))}</td><td>${esc(a.camp || '')}</td><td>${ls ? fmtDate(isoDate(new Date(ls.seenAt))) : '—'}</td><td>${esc(STATUSES[a.status || 'active'].label)}</td></tr>`;
    }).join('')}</tbody></table>${signature(['Owner / manager'])}${footer()}`;
}

// ------------------------------------------------------------------ stock register
function stockReport(sp, from, to) {
  const r = stockRegister(sp, from, to);
  return farmHeader(`Stock register — ${SPECIES[sp].label}`, `${from ? fmtDate(from) : 'start'} to ${to ? fmtDate(to) : 'today'} · Animal Health Regulations 2018, reg. 33`) + `
    <p><b>Opening total:</b> ${r.opening}</p>
    <table class="p-tbl small"><thead><tr><th>Date</th><th>Origin or destination</th><th>No. moved in or born</th><th>No. moved out or dead</th><th>Permit no.</th><th>Type of animal</th><th>Description</th><th>Total present</th></tr></thead><tbody>
    ${r.lines.map(l => `<tr><td>${fmtDate(l.date)}</td><td>${esc(l.where || (l.dir === 'in' ? (l.how === 'Born' ? 'Born on farm' : '') : ''))}</td>
      <td>${l.dir === 'in' ? '1' : ''}</td><td>${l.dir === 'out' ? '1' : ''}</td><td>${esc(l.permit)}</td><td>${SPECIES[sp].label}</td>
      <td>${esc(l.a.tag)} ${esc(classLabel(l.a.species, l.a.cls))} — ${esc(l.dir === 'in' ? l.how : STATUSES[l.how]?.label || l.how)}${l.dir === 'out' && l.a.statusNote ? ' (' + esc(l.a.statusNote) + ')' : ''}</td><td>${l.total}</td></tr>`).join('') || '<tr><td colspan="8">No movements in this period.</td></tr>'}
    </tbody></table>
    <p><b>Closing total:</b> ${r.closing} <small>(tagged animals in HerdBook; untagged young stock counted at visits are not included)</small></p>
    ${signature(['Owner / manager'])}${footer()}`;
}

// ------------------------------------------------------------------ visit paper
function visitPaper(id) {
  const v = store.get('visit', id);
  if (!v) return '<p>Visit not found.</p>';
  const r = analyseVisit(v);
  const tags = list => list.length ? list.map(a => `${esc(a.tag)} <small>(${esc(classLabel(a.species, a.cls))})</small>`).join(', ') : '—';
  return farmHeader(`${v.mode === 'vaccinate' ? 'Vaccination' : v.mode === 'headcount' ? 'Head count' : 'Count'} report — ${fmtDate(v.date)}`,
    `${esc(v.place || '')} · ${fmtDateTime(v.startedAt)}–${v.endedAt ? fmtTime(v.endedAt) : 'in progress'}${v.by ? ' · ' + esc(v.by) : ''}${v.gps ? ` · GPS ${v.gps.lat}, ${v.gps.lon}` : ''}`) + `
    <p><b>Head counted: ${r.headCount}</b> (${r.seen.length} tagged + ${r.untaggedTotal} without tag). Expected tagged: ${r.expected.length}. Not seen: ${r.notSeen.length}.</p>
    ${v.notes ? `<p>${esc(v.notes)}</p>` : ''}
    <table class="p-tbl small"><thead><tr><th>Species</th><th>Type</th><th>Expected</th><th>Seen</th><th>Not seen</th><th>No tag</th></tr></thead><tbody>
    ${r.table.map(t => `<tr><td>${SPECIES[t.species].label}</td><td>${esc(classLabel(t.species, t.cls))}</td><td>${t.expected}</td><td>${t.seen}</td><td>${Math.max(0, t.expected - t.seen)}</td><td>${t.untagged || ''}</td></tr>`).join('')}
    </tbody></table>
    ${r.prev ? `<h3>Seen at previous visit (${fmtDate(r.prev.date)}) but not today: ${r.goneSincePrev.length}</h3><p>${tags(r.goneSincePrev)}</p>` : ''}
    ${r.notSeenTwice.length ? `<h3>Not seen at the last 2 counts: ${r.notSeenTwice.length}</h3><p>${tags(r.notSeenTwice)}</p>` : ''}
    ${r.found.length ? `<h3>Found again</h3><p>${tags(r.found)}</p>` : ''}
    ${r.added.length ? `<h3>New animals added</h3><p>${tags(r.added)}</p>` : ''}
    ${v.vax?.length ? `<h3>Given</h3><ul>${v.vax.map(x => `<li>${esc(x.name)} — ${esc(x.product || '')} ${x.batch ? 'batch ' + esc(x.batch) : ''} ${esc(x.dose || '')}: ${r.byTreatment.get(x.name) || 0} tagged${r.untaggedTotal ? ` + ${r.untaggedTotal} untagged` : ''}</li>`).join('')}</ul>` : ''}
    <h3>Not seen (${r.notSeen.length})</h3><p>${tags(r.notSeen)}</p>
    <h3>Seen (${r.seen.length})</h3><p class="small">${r.seen.map(x => `${esc(x.a.tag)} ${fmtTime(x.s.seenAt)}`).join(', ') || '—'}</p>
    ${signature(['Counted by'])}${footer()}`;
}

// ------------------------------------------------------------------ CSV
function exportCSV(kind) {
  const d = todayISO();
  if (kind === 'animals') {
    const rows = [['Ear tag', 'Species', 'Type', 'Sex', 'Date of birth', 'Age', 'Breed', 'Colour', 'Camp', 'RFID', 'Dam', 'Sire', 'Status', 'Status date', 'To', 'Permit out', 'Acquired', 'Acquired date', 'From', 'Permit in', 'Last seen', 'Notes']];
    for (const a of store.all('animal')) {
      const ls = store.lastSeen(a.id);
      rows.push([a.tag, a.species, classLabel(a.species, a.cls), sexLabel(a), a.birthDate, ageLabel(a.birthDate), a.breed, a.colour, a.camp, a.rfid, a.dam, a.sire, STATUSES[a.status || 'active']?.label, a.statusDate, a.statusTo, a.permitOut, a.acquired, a.acquiredDate, a.acquiredFrom, a.permitIn, ls ? isoDate(new Date(ls.seenAt)) : '', a.notes]);
    }
    download(`herdbook-animals-${d}.csv`, toCSV(rows), 'text/csv');
  } else if (kind === 'health') {
    const rows = [['Date', 'Ear tag', 'Species', 'Type', 'Vaccine / treatment', 'Product', 'Batch', 'Dose', 'Given by', 'Next due']];
    for (const h of store.all('health').sort((a, b) => (a.date < b.date ? -1 : 1))) {
      const a = store.get('animal', h.animalId);
      rows.push([h.date, a?.tag, a?.species, a ? classLabel(a.species, a.cls) : '', h.name, h.product, h.batch, h.dose, h.by, h.nextDue]);
    }
    download(`herdbook-vaccinations-${d}.csv`, toCSV(rows), 'text/csv');
  } else {
    const rows = [['Visit date', 'Place', 'Time ticked', 'Ear tag', 'Species', 'Type']];
    for (const s of store.all('sighting').sort((a, b) => a.seenAt - b.seenAt)) {
      const v = store.get('visit', s.visitId), a = store.get('animal', s.animalId);
      if (!v || !a) continue;
      rows.push([v.date, v.place, fmtDateTime(s.seenAt), a.tag, a.species, classLabel(a.species, a.cls)]);
    }
    download(`herdbook-counts-${d}.csv`, toCSV(rows), 'text/csv');
  }
}
