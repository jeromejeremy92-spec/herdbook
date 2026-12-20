// Herd register, animal pages, add/edit, and the "Check herd" recheck page.

import * as store from '../store.js';
import { SPECIES, SPECIES_KEYS, classLabel, sexLabel, STATUSES, isOnFarm } from '../model.js';
import { searchTags, highlightTag, normTag } from '../tags.js';
import { programme, vaccineStatus, applies, TREATMENTS, nextDueFor } from '../vaccines.js';
import { herdChecks } from '../analysis.js';
import { esc, todayISO, fmtDate, fmtDateTime, ageLabel, addMonths, isoDate } from '../util.js';
import { $, toast, modal, confirmBox, chips, speciesOptions, classOptions, classBadge, statusBadge, vaxBadge, emptyState, go, speciesIcon } from '../ui.js';

// ------------------------------------------------------------------ list
export function list(el, _p, qs) {
  let species = qs.get('species') || 'all';
  let status = qs.get('status') || 'onfarm';
  let cls = 'all';
  let q = '';

  el.innerHTML = `
    <div class="spread"><h1>Herd</h1><a class="btn primary" href="#/animal/new">+ Add animal</a></div>
    <input id="hq" class="search" inputmode="decimal" placeholder="Find ear tag — e.g. 912.48" autocomplete="off">
    <div class="filters">
      <select id="f-species"><option value="all">All species</option>${SPECIES_KEYS.map(k => `<option value="${k}">${SPECIES[k].icon} ${SPECIES[k].label}</option>`).join('')}</select>
      <select id="f-class"><option value="all">All types</option></select>
      <select id="f-status">
        <option value="onfarm">On farm</option><option value="missing">Missing</option><option value="out">Sold / died / gone</option><option value="any">Everything</option>
      </select>
    </div>
    <a class="card check-link" href="#/check">🔍 <b>Check herd</b> — duplicates, missing animals, wrong ages, overdue compulsory vaccines</a>
    <div id="hcount" class="muted small"></div>
    <div id="hlist" class="list"></div>`;

  const fs = $('#f-species', el), fc = $('#f-class', el), fst = $('#f-status', el);
  fs.value = species; fst.value = status;
  const fillClasses = () => {
    fc.innerHTML = `<option value="all">All types</option>` + (species === 'all' ? '' : SPECIES[species].classes.map(c => `<option value="${c.key}">${esc(c.short || c.label)}</option>`).join(''));
    fc.value = cls;
  };
  fillClasses();

  const render = () => {
    let animals = store.all('animal');
    animals = animals.filter(a =>
      (species === 'all' || a.species === species) &&
      (cls === 'all' || a.cls === cls) &&
      (status === 'any' || (status === 'onfarm' ? isOnFarm(a) : status === 'missing' ? a.status === 'missing' : !isOnFarm(a))));
    let rows;
    if (q.trim()) rows = searchTags(animals, q, { limit: 200 });
    else rows = animals.sort((a, b) => normTag(a.tag).localeCompare(normTag(b.tag), undefined, { numeric: true })).map(a => ({ animal: a, ranges: [] }));
    $('#hcount', el).textContent = `${rows.length} animal${rows.length === 1 ? '' : 's'}`;
    const prog = programme(store.settings()).filter(v => v.enabled && v.status === 'compulsory');
    $('#hlist', el).innerHTML = rows.length ? rows.slice(0, 500).map(({ animal: a, ranges }) => {
      const ls = store.lastSeen(a.id);
      const overdue = prog.some(v => applies(v, a) && ['overdue', 'missed'].includes(vaccineStatus(v, a, store.healthOfAnimal(a.id)).state));
      return `<a class="row" href="#/animal/${a.id}">
        <div class="row-main"><b class="tag">${highlightTag(a.tag || '(no tag)', ranges, esc)}</b> ${speciesIcon(a.species)} ${classBadge(a)} ${statusBadge(a)} ${overdue ? '<span class="badge bad">💉 overdue</span>' : ''}
        <div class="muted small">${[a.breed, a.colour, ageLabel(a.birthDate), a.camp].filter(Boolean).map(esc).join(' · ')}${ls ? ` · seen ${fmtDate(isoDate(new Date(ls.seenAt)))}` : ''}</div></div>
        <span class="chev">›</span></a>`;
    }).join('') : emptyState(store.all('animal').length ? 'No matches' : 'No animals yet', store.all('animal').length ? 'Try other filters.' : 'Add your animals with their ear tags, or add them while counting in the field.', '<a class="btn primary" href="#/animal/new">+ Add animal</a>');
  };
  render();
  $('#hq', el).addEventListener('input', e => { q = e.target.value; render(); });
  fs.onchange = () => { species = fs.value; cls = 'all'; fillClasses(); render(); };
  fc.onchange = () => { cls = fc.value; render(); };
  fst.onchange = () => { status = fst.value; render(); };
  return { onChange: render };
}

// ------------------------------------------------------------------ detail
export function detail(el, [id]) {
  const a = store.get('animal', id);
  if (!a) { el.innerHTML = emptyState('Animal not found', 'It may have been deleted or merged.', '<a class="btn" href="#/herd">Back to herd</a>'); return {}; }
  const s = store.settings();
  const health = store.healthOfAnimal(a.id).slice().sort((x, y) => (x.date < y.date ? 1 : -1));
  const sightings = store.sightingsOfAnimal(a.id);
  const prog = programme(s).filter(v => v.enabled && applies(v, a));
  const dups = store.animalsByTag(a.tag).filter(x => x.id !== a.id && isOnFarm(x));

  // timeline: sightings + health + in/out
  const tl = [
    ...sightings.map(x => ({ at: x.seenAt, html: `✓ Seen${x.place ? ' at ' + esc(x.place) : ''}${x.wasMissing ? ' <span class="badge good">found again</span>' : ''}`, href: `#/visit/${x.visitId}` })),
    ...health.map(h => ({ at: new Date(h.date + 'T12:00').getTime(), html: `💉 <b>${esc(h.name)}</b>${h.product ? ' — ' + esc(h.product) : ''}${h.batch ? ' (batch ' + esc(h.batch) + ')' : ''}${h.by ? ' · ' + esc(h.by) : ''}`, hid: h.id })),
  ];
  if (a.acquiredDate || a.birthDate) tl.push({ at: new Date((a.acquiredDate || a.birthDate) + 'T12:00').getTime(), html: a.acquired === 'bought' ? `Bought${a.acquiredFrom ? ' from ' + esc(a.acquiredFrom) : ''}${a.permitIn ? ' · permit ' + esc(a.permitIn) : ''}` : 'Born' });
  if (a.status && a.status !== 'active' && a.statusDate) tl.push({ at: new Date(a.statusDate + 'T12:00').getTime(), html: `<b>${esc(STATUSES[a.status]?.label)}</b>${a.statusTo ? ' — ' + esc(a.statusTo) : ''}${a.permitOut ? ' · permit ' + esc(a.permitOut) : ''}${a.statusNote ? ' · ' + esc(a.statusNote) : ''}` });
  tl.sort((x, y) => y.at - x.at);

  el.innerHTML = `
    <div class="card">
      <div class="spread"><div><div class="big-tag">${esc(a.tag || '(no tag)')}</div>
        <div>${speciesIcon(a.species)} ${esc(classLabel(a.species, a.cls, false))} · ${esc(sexLabel(a))} ${statusBadge(a)}</div></div>
        <a class="btn" href="#/animal/${a.id}/edit">Edit</a></div>
      ${dups.length ? `<p class="txt-bad">⚠️ Another animal has the same tag. <a href="#/check">Fix in Check herd</a></p>` : ''}
      <dl class="facts">
        ${fact('Age', a.birthDate ? `${ageLabel(a.birthDate)} (born ${fmtDate(a.birthDate)}${a.birthApprox ? ', approx.' : ''})` : '')}
        ${fact('Breed', a.breed)}${fact('Colour / marks', a.colour)}${fact('Camp', a.camp)}
        ${fact('Mother (dam)', a.dam)}${fact('Father (sire)', a.sire)}
        ${fact('RFID / electronic', a.rfid)}
        ${fact('Last seen', sightings[0] ? fmtDateTime(sightings[0].seenAt) + (sightings[0].place ? ' at ' + sightings[0].place : '') : 'Never counted')}
        ${fact('Notes', a.notes)}
      </dl>
      <div class="row-btns">
        ${isOnFarm(a) ? `<button class="btn" id="mark-out">Sold / died / gone…</button>` : `<button class="btn" id="mark-back">Back on farm</button>`}
        ${a.status === 'missing' ? `<button class="btn" id="found">Found it</button>` : isOnFarm(a) ? `<button class="btn ghost" id="mark-missing">Mark missing</button>` : ''}
        <button class="btn ghost" id="add-health">+ Vaccination / treatment</button>
        <a class="btn ghost" href="#/report/cert?animal=${a.id}">🖨 Certificate</a>
      </div>
    </div>
    ${prog.length ? `<div class="card"><h2>Vaccination status</h2><table class="tbl"><thead><tr><th>Vaccine</th><th>Last given</th><th>Next due</th><th></th></tr></thead><tbody>
      ${prog.map(v => {
        const st = vaccineStatus(v, a, health);
        return `<tr><td><a href="#/vaccine/${v.key}">${esc(v.name)}</a>${v.status === 'compulsory' ? ' <span class="badge bad">law</span>' : ''}</td><td>${st.last ? fmtDate(st.last.date) : '—'}</td><td>${st.due ? fmtDate(st.due) : st.state === 'done' ? 'once only' : '—'}</td><td>${vaxBadge(st.state)}${st.text && st.state !== 'done' ? `<div class="muted small">${esc(st.text)}</div>` : ''}</td></tr>`;
      }).join('')}</tbody></table></div>` : ''}
    <div class="card"><h2>History</h2>
      ${tl.length ? `<ul class="timeline">${tl.map(t => `<li><span class="muted small">${fmtDate(isoDate(new Date(t.at)))}</span> ${t.href ? `<a href="${t.href}">${t.html}</a>` : t.html}${t.hid ? ` <button class="link-btn small" data-del-health="${t.hid}">remove</button>` : ''}</li>`).join('')}</ul>` : '<p class="muted">Nothing recorded yet.</p>'}
    </div>`;

  const on = (sel, fn) => { const b = $(sel, el); if (b) b.onclick = fn; };
  on('#mark-out', () => markOut(a));
  on('#mark-back', async () => { await store.save('animal', { ...a, status: 'active', statusDate: null, statusTo: '', permitOut: '' }); toast('Back on farm'); });
  on('#found', async () => { await store.save('animal', { ...a, status: 'active', statusNote: `Found ${fmtDate(todayISO())}` }); toast('Marked as found', 'good'); });
  on('#mark-missing', async () => { await store.save('animal', { ...a, status: 'missing', statusDate: todayISO() }); toast('Marked missing'); });
  on('#add-health', () => addHealth(a));
  el.addEventListener('click', async e => {
    const d = e.target.closest('[data-del-health]');
    if (d && await confirmBox('Remove record?', 'Remove this vaccination/treatment record?', 'Remove', true)) await store.remove('health', d.dataset.delHealth);
  });
  return {};
}
const fact = (k, v) => (v ? `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>` : '');

function markOut(a) {
  modal({
    title: `${a.tag} leaves the farm`,
    body: `<form class="form" id="out-form">
      ${chips('status', Object.entries(STATUSES).filter(([, s]) => s.out).map(([k, s]) => ({ value: k, label: s.label })), 'sold')}
      <label>Date <input type="date" name="statusDate" value="${todayISO()}" required></label>
      <label>To whom / where (buyer, auction, abattoir) <input name="statusTo"></label>
      <label>Movement permit no. <input name="permitOut"></label>
      <label>Note (price, cause of death…) <input name="statusNote"></label>
      <button class="btn primary" type="submit">Save</button></form>`,
    onSubmit: async f => {
      await store.save('animal', { ...a, status: f.get('status'), statusDate: f.get('statusDate'), statusTo: f.get('statusTo'), permitOut: f.get('permitOut'), statusNote: f.get('statusNote') });
      toast('Saved');
    },
  });
}

function addHealth(a) {
  const prog = programme(store.settings()).filter(v => applies(v, a));
  modal({
    title: `Vaccination / treatment — ${a.tag}`,
    body: `<form class="form">
      <label>What <select name="what" required>
        <optgroup label="Vaccines">${prog.map(v => `<option value="v:${v.key}">${esc(v.name)}</option>`).join('')}</optgroup>
        <optgroup label="Treatments">${TREATMENTS.map(t => `<option value="t:${t.key}">${esc(t.name)}</option>`).join('')}</optgroup>
      </select></label>
      <label>Date given <input type="date" name="date" value="${todayISO()}" required></label>
      <label>Product <input name="product"></label>
      <label>Batch / lot no. <input name="batch"></label>
      <label>Dose <input name="dose"></label>
      <label>Given by <input name="by" value="${esc(store.settings().lastBy || '')}"></label>
      <label>Next due (leave empty to use the schedule) <input type="date" name="nextDue"></label>
      <button class="btn primary" type="submit">Save</button></form>`,
    onSubmit: async f => {
      const [t, key] = f.get('what').split(':');
      const date = f.get('date');
      const rec = { animalId: a.id, date, product: f.get('product'), batch: f.get('batch'), dose: f.get('dose'), by: f.get('by') };
      if (t === 'v') {
        const v = prog.find(x => x.key === key);
        const prior = store.healthOfAnimal(a.id).filter(h => h.vaccineKey === key && h.date < date).length;
        Object.assign(rec, { type: 'vaccine', vaccineKey: key, name: v.name, nextDue: f.get('nextDue') || nextDueFor(v, date, prior), nextDueManual: !!f.get('nextDue') });
      } else {
        Object.assign(rec, { type: 'treatment', treatmentKey: key, name: TREATMENTS.find(x => x.key === key).name, nextDue: f.get('nextDue') || null });
      }
      await store.save('health', rec);
      toast('Recorded', 'good');
    },
  });
}

// ------------------------------------------------------------------ add / edit
function animalForm(a, { allowedSpecies } = {}) {
  const sp = a.species || 'cattle';
  const spOpts = speciesOptions().filter(o => !allowedSpecies || allowedSpecies.includes(o.value));
  return `
    <label>Ear tag number <input name="tag" value="${esc(a.tag || '')}" inputmode="decimal" autocomplete="off" required placeholder="e.g. 912564800"></label>
    <fieldset><legend>Species</legend>${chips('species', spOpts, sp)}</fieldset>
    <fieldset><legend>Type</legend><div id="cls-box">${chips('cls', classOptions(sp), a.cls || SPECIES[sp].classes[0].key)}</div></fieldset>
    <label>Date of birth <input type="date" name="birthDate" value="${esc(a.birthDate || '')}"></label>
    <div class="quick-age"><span class="muted small">Don't know? Approx. age:</span>
      ${[[3, '3 mo'], [6, '6 mo'], [12, '1 yr'], [24, '2 yr'], [36, '3 yr'], [60, '5 yr'], [96, '8 yr']].map(([m, l]) => `<button type="button" class="chip-btn" data-age="${m}">${l}</button>`).join('')}
      <input type="hidden" name="birthApprox" value="${a.birthApprox ? '1' : ''}"></div>
    <details class="more" ${a.breed || a.colour || a.dam || a.camp ? 'open' : ''}><summary>More details</summary>
      <label>Breed <input name="breed" value="${esc(a.breed || '')}" list="breeds"></label>
      <datalist id="breeds">${['Brahman', 'Bonsmara', 'Simmentaler', 'Simbra', 'Afrikaner', 'Nguni', 'Sanga', 'Angus', 'Hereford', 'Beefmaster', 'Dorper', 'Damara', 'Van Rooy', 'Karakul', 'Meatmaster', 'Merino', 'Boer goat', 'Kalahari Red', 'Savanna', 'Indigenous'].map(b => `<option value="${b}">`).join('')}</datalist>
      <label>Colour / marks <input name="colour" value="${esc(a.colour || '')}"></label>
      <label>Camp <input name="camp" value="${esc(a.camp || '')}"></label>
      <label>RFID / electronic tag no. <input name="rfid" value="${esc(a.rfid || '')}"></label>
      <label>Mother's tag (dam) <input name="dam" value="${esc(a.dam || '')}"></label>
      <label>Father's tag (sire) <input name="sire" value="${esc(a.sire || '')}"></label>
      <fieldset><legend>How it came to the farm</legend>${chips('acquired', [{ value: 'born', label: 'Born here' }, { value: 'bought', label: 'Bought' }, { value: 'other', label: 'Other' }], a.acquired || 'born')}</fieldset>
      <label>Date arrived (if bought) <input type="date" name="acquiredDate" value="${esc(a.acquiredDate || '')}"></label>
      <label>Bought from <input name="acquiredFrom" value="${esc(a.acquiredFrom || '')}"></label>
      <label>Movement permit in <input name="permitIn" value="${esc(a.permitIn || '')}"></label>
      <label>Notes <textarea name="notes" rows="2">${esc(a.notes || '')}</textarea></label>
    </details>`;
}

function wireAnimalForm(root) {
  root.addEventListener('change', e => {
    if (e.target.name === 'species') $('#cls-box', root).innerHTML = chips('cls', classOptions(e.target.value), SPECIES[e.target.value].classes[0].key);
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-age]');
    if (!b) return;
    $('input[name=birthDate]', root).value = addMonths(todayISO(), -Number(b.dataset.age));
    $('input[name=birthApprox]', root).value = '1';
  });
}

function formToAnimal(f) {
  const o = {};
  for (const k of ['tag', 'species', 'cls', 'birthDate', 'breed', 'colour', 'camp', 'rfid', 'dam', 'sire', 'acquired', 'acquiredDate', 'acquiredFrom', 'permitIn', 'notes']) {
    if (f.has(k)) o[k] = String(f.get(k) || '').trim();
  }
  o.tag = normTag(o.tag);
  o.birthApprox = !!f.get('birthApprox');
  return o;
}

async function checkDuplicate(tag, selfId) {
  const d = store.animalsByTag(tag).filter(x => x.id !== selfId && isOnFarm(x));
  if (!d.length) return true;
  return confirmBox('Tag already in use', `Tag <b>${esc(tag)}</b> already belongs to ${d.map(x => `${esc(classLabel(x.species, x.cls))} (${esc(x.breed || x.colour || 'no details')})`).join(', ')}. Save anyway?`, 'Save anyway');
}

export function edit(el, [id]) {
  const a = id ? store.get('animal', id) : { species: store.settings().lastSpecies?.[0] || 'cattle' };
  if (id && !a) { el.innerHTML = emptyState('Animal not found', '', '<a class="btn" href="#/herd">Back</a>'); return {}; }
  el.innerHTML = `<form class="card form" id="af"><h1>${id ? `Edit ${esc(a.tag)}` : 'Add animal'}</h1>${animalForm(a)}
    <div class="row-btns spread"><button class="btn big primary" type="submit">Save</button>${id ? `<button type="button" class="btn danger ghost" id="del">Delete</button>` : `<button type="submit" class="btn ghost" name="again" value="1">Save & add another</button>`}</div></form>`;
  const form = $('#af', el);
  wireAnimalForm(form);
  form.onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(form);
    const o = formToAnimal(f);
    if (!o.tag) { toast('Enter the ear tag number', 'bad'); return; }
    if (!(await checkDuplicate(o.tag, id))) return;
    const saved = await store.save('animal', { ...(id ? a : { status: 'active' }), ...o });
    toast('Saved', 'good');
    if (e.submitter?.name === 'again') {
      store.saveSettings({ lastSpecies: [o.species] });
      go('#/animal/new');
      return;
    }
    go(`#/animal/${saved.id}`);
  };
  const del = $('#del', el);
  if (del) del.onclick = async () => {
    if (!(await confirmBox('Delete animal?', `Delete <b>${esc(a.tag)}</b> and its history? If it was sold or died, use "Sold / died / gone" instead so it stays on your records.`, 'Delete', true))) return;
    await store.remove('sighting', store.all('sighting').filter(s => s.animalId === a.id).map(s => s.id));
    await store.remove('health', store.healthOfAnimal(a.id).map(h => h.id));
    await store.remove('animal', a.id);
    go('#/herd');
  };
  return { static: true };
}

/** Add an animal from the counting screen. Resolves with the new animal or null. */
export function quickAddAnimal({ tag = '', species = 'cattle', camp = '', addedVisitId, allowedSpecies }) {
  return new Promise(resolve => {
    let saved = null;
    const m = modal({
      title: 'New animal',
      body: `<form class="form">${animalForm({ tag, species, camp }, { allowedSpecies })}<button class="btn big primary" type="submit">Save & tick</button></form>`,
      onOpen: root => { wireAnimalForm(root); setTimeout(() => $('input[name=tag]', root)?.focus(), 50); },
      onSubmit: async f => {
        const o = formToAnimal(f);
        if (!o.tag) { toast('Enter the ear tag number', 'bad'); return false; }
        if (!(await checkDuplicate(o.tag))) return false;
        saved = await store.save('animal', { ...o, status: 'active', addedVisitId });
        return true;
      },
    });
    const obs = new MutationObserver(() => { if (!m.el.isConnected) { obs.disconnect(); resolve(saved); } });
    obs.observe(document.getElementById('modal-root'), { childList: true });
  });
}

// ------------------------------------------------------------------ check herd (recheck)
export function check(el) {
  const c = herdChecks(store.settings());
  const pills = list => `<div class="tag-cloud">${list.map(a => `<a class="tag-pill" href="#/animal/${a.id}">${esc(a.tag)} <small>${speciesIcon(a.species)} ${esc(classLabel(a.species, a.cls))}</small></a>`).join('')}</div>`;
  const total = c.duplicates.length + c.classAge.length + c.notSeenRecent.length + c.compulsoryOverdue.length;
  const unsynced = store.dirtyCount();
  el.innerHTML = `
    <h1>Check herd</h1>
    <p class="muted">HerdBook rechecks your register against every count and vaccination you have recorded${unsynced ? ` <span class="txt-bad">(${unsynced} records not uploaded yet — sync to include other devices)</span>` : ''}.</p>
    ${total === 0 && !c.missing.length ? `<div class="card good-soft"><h2>✓ All good</h2><p>No duplicate tags, no animals lost between counts, compulsory vaccines up to date.</p></div>` : ''}
    ${c.duplicates.length ? `<div class="card bad-soft"><h2>Same tag on two animals (${c.duplicates.length})</h2>
      <p class="muted small">Usually the same animal added on two phones while offline. Merge keeps one record and moves all counts and vaccinations onto it.</p>
      ${c.duplicates.map(d => `<div class="dup"><b class="tag">${esc(d.tag)}</b>: ${d.animals.map(a => `<a href="#/animal/${a.id}">${esc(classLabel(a.species, a.cls))}${a.breed ? ' ' + esc(a.breed) : ''}</a> (${store.sightingsOfAnimal(a.id).length} counts)`).join(' · ')}
        <button class="btn small" data-merge="${esc(d.tag)}">Merge</button></div>`).join('')}</div>` : ''}
    ${c.notSeenRecent.length ? `<div class="card bad-soft"><h2>Not seen at the last 2 counts (${c.notSeenRecent.length})</h2>${pills(c.notSeenRecent)}
      <button class="btn small" id="mm">Mark all as missing</button></div>` : ''}
    ${c.compulsoryOverdue.length ? `<div class="card bad-soft"><h2>Compulsory vaccinations due (${c.compulsoryOverdue.length})</h2>
      ${[...new Set(c.compulsoryOverdue.map(x => x.v.key))].map(k => {
        const items = c.compulsoryOverdue.filter(x => x.v.key === k);
        return `<p><a href="#/vaccine/${k}"><b>${esc(items[0].v.name)}</b></a> — ${items.length} animal(s)</p>`;
      }).join('')}</div>` : ''}
    ${c.classAge.length ? `<div class="card"><h2>Type doesn't match age (${c.classAge.length})</h2>
      ${c.classAge.map(x => `<div class="row"><div class="row-main"><b class="tag">${esc(x.a.tag)}</b> <span class="muted small">${esc(x.text)}</span></div><a class="btn small" href="#/animal/${x.a.id}/edit">Fix</a></div>`).join('')}</div>` : ''}
    ${c.missing.length ? `<div class="card"><h2>Marked missing (${c.missing.length})</h2>${pills(c.missing)}</div>` : ''}
    ${c.neverCounted.length ? `<div class="card"><h2>Never ticked at a count (${c.neverCounted.length})</h2>${pills(c.neverCounted)}</div>` : ''}
    ${c.noBirth.length ? `<div class="card"><h2>No date of birth (${c.noBirth.length})</h2><p class="muted small">Without an age HerdBook assumes they are old enough for every vaccine.</p>${pills(c.noBirth.slice(0, 80))}</div>` : ''}`;

  el.addEventListener('click', async e => {
    const m = e.target.closest('[data-merge]');
    if (m) mergeDialog(m.dataset.merge);
    if (e.target.id === 'mm') {
      if (!(await confirmBox('Mark missing?', `${c.notSeenRecent.length} animals will be marked Missing.`, 'Mark missing'))) return;
      await store.save('animal', c.notSeenRecent.map(a => ({ ...a, status: 'missing', statusDate: todayISO(), statusNote: 'Not seen at last 2 counts' })));
    }
  });
  return {};
}

function mergeDialog(tag) {
  const list = store.animalsByTag(tag).filter(isOnFarm);
  modal({
    title: `Merge tag ${tag}`,
    body: `<form class="form"><p>Which record should be kept? The others' counts and vaccinations move onto it, and empty details are filled in from them.</p>
      ${list.map((a, i) => `<label class="check"><input type="radio" name="keep" value="${a.id}" ${i === 0 ? 'checked' : ''}>
        ${speciesIcon(a.species)} ${esc(classLabel(a.species, a.cls))} · ${esc([a.breed, a.colour, ageLabel(a.birthDate)].filter(Boolean).join(' · ') || 'no details')} · ${store.sightingsOfAnimal(a.id).length} counts · ${store.healthOfAnimal(a.id).length} vaccinations · added ${fmtDateTime(a.createdAt)}</label>`).join('')}
      <p class="muted small">If these are really two different animals, cancel and correct one of the tag numbers instead.</p>
      <button class="btn primary" type="submit">Merge</button></form>`,
    onSubmit: async f => {
      const keepId = f.get('keep');
      await mergeAnimals(keepId, list.filter(a => a.id !== keepId).map(a => a.id));
      toast('Merged', 'good');
    },
  });
}

export async function mergeAnimals(keepId, otherIds) {
  let keep = store.get('animal', keepId);
  const others = otherIds.map(id => store.get('animal', id)).filter(Boolean);
  for (const o of others) for (const [k, v] of Object.entries(o)) if (v && !keep[k] && !['id', 'deleted', 'updatedAt', '_dirty'].includes(k)) keep = { ...keep, [k]: v };
  await store.save('animal', keep);
  const s = store.all('sighting').filter(x => otherIds.includes(x.animalId)).map(x => ({ ...x, animalId: keepId }));
  const h = store.all('health').filter(x => otherIds.includes(x.animalId)).map(x => ({ ...x, animalId: keepId }));
  if (s.length) await store.save('sighting', s);
  if (h.length) await store.save('health', h);
  await store.remove('animal', otherIds);
}
