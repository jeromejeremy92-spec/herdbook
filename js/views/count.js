// Counting & vaccinating in the field.

import * as store from '../store.js';
import { SPECIES, SPECIES_KEYS, classLabel, isOnFarm, STATUSES } from '../model.js';
import { searchTags, highlightTag, normTag, parseQuery } from '../tags.js';
import { programme, TREATMENTS, applies, nextDueFor, STATUS_LABEL } from '../vaccines.js';
import { analyseVisit, expectedFor, onFarm, vaccineOverview } from '../analysis.js';
import { esc, todayISO, fmtDate, fmtTime, fmtDateTime } from '../util.js';
import { $, $$, toast, confirmBox, chips, speciesOptions, statusBadge, beep, emptyState, go, speciesIcon, isInstalled, installSteps } from '../ui.js';
import { quickAddAnimal } from './herd.js';
import { latestHeadCount } from './headcount.js';

// ------------------------------------------------------------------ home
export function home(el) {
  const animals = onFarm();
  const s = store.settings();
  const open = store.visitsNewestFirst().filter(v => !v.endedAt);
  const done = store.visitsNewestFirst().filter(v => v.endedAt && v.mode !== 'headcount').slice(0, 30);
  const missing = animals.filter(a => a.status === 'missing').length;
  const ov = vaccineOverview(s);
  const vaxNeeds = ov.reduce((n, x) => n + x.needs, 0);
  const compulsory = ov.filter(x => x.v.status === 'compulsory').reduce((n, x) => n + x.needs, 0);

  const showInstall = !isInstalled() && localStorage.getItem('hb-install-hint') !== 'off';
  el.innerHTML = `
    ${showInstall ? `<div class="card install-hint"><div class="spread"><b>📲 Put HerdBook on your Home Screen</b><button class="link-btn small" id="hide-install">Hide</button></div>
      <p class="small">You are using HerdBook inside the browser. Install it as an app icon so it opens straight away and works with no signal:</p>${installSteps()}</div>` : ''}
    ${!s.farmName ? `<div class="card hint"><b>Welcome to HerdBook.</b> Start by adding your farm details in <a href="#/settings">Settings</a>, then add your animals in <a href="#/herd">Herd</a> — or just start counting and add animals as you go.</div>` : ''}
    <div class="stat-row">
      ${SPECIES_KEYS.map(k => {
        const n = animals.filter(a => a.species === k).length;
        const hc = latestHeadCount(k);
        const showHc = hc && hc.total > n;
        return `<a class="stat" href="${showHc ? '#/headcount' : `#/herd?species=${k}`}"><span class="stat-ico">${SPECIES[k].icon}</span><b>${showHc ? hc.total : n}</b><small>${SPECIES[k].label}</small>${showHc ? `<small class="d-block muted">head count · ${n} tagged</small>` : ''}</a>`;
      }).join('')}
    </div>
    ${open.map(v => `
      <a class="card open-visit" href="#/visit/${v.id}">
        <div><span class="badge warn">In progress</span> <b>${v.mode === 'vaccinate' ? 'Vaccinating' : 'Counting'}</b> · ${esc(v.place || 'No place')} · ${fmtDate(v.date)}</div>
        <div class="muted">${store.sightingsOfVisit(v.id).length} ticked · tap to continue</div>
      </a>`).join('')}
    <div class="big-actions">
      <a class="btn big primary" href="#/start/count">✓ Start a count</a>
      <a class="btn big secondary" href="#/start/vaccinate">💉 Start vaccinating</a>
    </div>
    ${(missing || vaxNeeds) ? `<div class="alerts">
      ${compulsory ? `<a class="alert bad" href="#/vaccines"><b>${compulsory}</b> compulsory vaccinations due or overdue</a>` : ''}
      ${vaxNeeds - compulsory > 0 ? `<a class="alert warn" href="#/vaccines"><b>${vaxNeeds - compulsory}</b> other vaccinations due</a>` : ''}
      ${missing ? `<a class="alert warn" href="#/herd?status=missing"><b>${missing}</b> animals marked missing</a>` : ''}
    </div>` : ''}
    <h2 class="section">Past visits</h2>
    ${done.length ? `<div class="list">${done.map(v => {
      const a = analyseVisit(v);
      return `<a class="row" href="#/visit/${v.id}">
        <div class="row-main"><b>${fmtDate(v.date)}</b> · ${esc(v.place || '—')} ${v.mode === 'vaccinate' ? '<span class="badge">💉</span>' : ''}
          <div class="muted">${(v.species || []).map(speciesIcon).join(' ')} ${a.seen.length} of ${a.expected.length} tagged seen${a.untaggedTotal ? ` + ${a.untaggedTotal} untagged` : ''}${a.goneSincePrev.length ? ` · <span class="txt-bad">${a.goneSincePrev.length} not seen since last time</span>` : ''}</div></div>
        <span class="chev">›</span></a>`;
    }).join('')}</div>` : emptyState('No visits yet', 'When you go out to the animals, tap <b>Start a count</b>. Each visit is saved with the date, the place and exactly which tags you saw.')}
  `;
  const h = $('#hide-install', el);
  if (h) h.onclick = () => { localStorage.setItem('hb-install-hint', 'off'); h.closest('.card').remove(); };
}

// ------------------------------------------------------------------ start a visit
export function start(el, [mode]) {
  const s = store.settings();
  const places = [...new Set([...store.all('visit').map(v => v.place), ...store.all('animal').map(a => a.camp)].filter(Boolean))].sort();
  const lastSpecies = s.lastSpecies || ['cattle'];
  const prog = programme(s).filter(v => v.enabled);

  el.innerHTML = `
    <form class="card form" id="start-form">
      <h1>${mode === 'vaccinate' ? '💉 Start vaccinating' : '✓ Start a count'}</h1>
      <label>Date <input type="date" name="date" value="${todayISO()}" required></label>
      <label>Place / camp / kraal
        <input name="place" list="places" placeholder="e.g. Camp 3, Waterpoint, Kraal" autocomplete="off" value="${esc(s.lastPlace || '')}">
        <datalist id="places">${places.map(p => `<option value="${esc(p)}">`).join('')}</datalist>
      </label>
      <fieldset><legend>What are you ${mode === 'vaccinate' ? 'vaccinating' : 'counting'}?</legend>
        ${chips('species', speciesOptions(), lastSpecies, { multi: true })}
      </fieldset>
      <label class="check"><input type="checkbox" name="campOnly"> Only expect animals that belong to this camp</label>
      ${mode === 'vaccinate' ? `
        <fieldset><legend>Vaccines / treatments given</legend>
          <div id="vax-pick"></div>
          <details class="more"><summary>+ Dosing, dipping or other treatment</summary>
            <div class="treat-pick">${TREATMENTS.map(t => `
              <label class="check"><input type="checkbox" name="treat" value="${t.key}"> ${esc(t.name)}</label>`).join('')}
              <label>Product used (for treatments) <input name="treatProduct" placeholder="e.g. Dectomax, Triatix"></label>
            </div>
          </details>
        </fieldset>
        <label>Given by <input name="by" value="${esc(s.lastBy || s.ownerName || '')}" placeholder="Your name / vet"></label>
      ` : ''}
      <label>Notes <input name="notes" placeholder="optional — weather, grazing, water…"></label>
      <div class="row-btns">
        <button type="button" class="btn ghost" id="gps-btn">📍 Add GPS location</button>
        <span class="muted" id="gps-out"></span>
      </div>
      <button class="btn big primary" type="submit">Start</button>
    </form>`;

  let gps = null;
  $('#gps-btn', el).onclick = () => {
    if (!navigator.geolocation) { toast('GPS not available on this device', 'bad'); return; }
    $('#gps-out', el).textContent = 'Finding location…';
    navigator.geolocation.getCurrentPosition(p => {
      gps = { lat: +p.coords.latitude.toFixed(6), lon: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy) };
      $('#gps-out', el).textContent = `${gps.lat}, ${gps.lon} (±${gps.acc} m)`;
    }, err => { $('#gps-out', el).textContent = 'Could not get location: ' + err.message; }, { enableHighAccuracy: true, timeout: 30000, maximumAge: 60000 });
  };

  const renderVax = () => {
    const box = $('#vax-pick', el);
    if (!box) return;
    const sp = $$('input[name=species]:checked', el).map(i => i.value);
    const keep = new Set($$('input[name=vax]:checked', el).map(i => i.value));
    const list = prog.filter(v => v.species.some(x => sp.includes(x)));
    box.innerHTML = list.length ? list.map(v => `
      <div class="vax-opt">
        <label class="check"><input type="checkbox" name="vax" value="${v.key}" ${keep.has(v.key) ? 'checked' : ''}>
          <span><b>${esc(v.name)}</b> <span class="badge ${v.status === 'compulsory' ? 'bad' : v.status === 'state' ? 'warn' : 'muted'}">${STATUS_LABEL[v.status]}</span></span></label>
        <div class="vax-extra" ${keep.has(v.key) ? '' : 'hidden'}>
          <input name="product_${v.key}" placeholder="Product name${v.products ? ' — e.g. ' + esc(v.products) : ''}" value="${esc(s.lastProducts?.[v.key]?.product || '')}">
          <input name="batch_${v.key}" placeholder="Batch / lot no." value="${esc(s.lastProducts?.[v.key]?.batch || '')}">
          <input name="dose_${v.key}" placeholder="Dose e.g. 2 ml SC" value="${esc(s.lastProducts?.[v.key]?.dose || '')}">
        </div>
      </div>`).join('') : '<p class="muted">Choose the animals above to see their vaccines.</p>';
  };
  renderVax();
  el.addEventListener('change', e => {
    if (e.target.name === 'species') renderVax();
    if (e.target.name === 'vax') e.target.closest('.vax-opt').querySelector('.vax-extra').hidden = !e.target.checked;
  });

  $('#start-form', el).onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    const species = f.getAll('species');
    if (!species.length) { toast('Choose cattle, sheep or goats', 'bad'); return; }
    const vax = [];
    const lastProducts = { ...(s.lastProducts || {}) };
    for (const key of f.getAll('vax')) {
      const v = prog.find(x => x.key === key);
      const item = { type: 'vaccine', vaccineKey: key, name: v.name, product: f.get(`product_${key}`) || '', batch: f.get(`batch_${key}`) || '', dose: f.get(`dose_${key}`) || '' };
      lastProducts[key] = { product: item.product, batch: item.batch, dose: item.dose };
      vax.push(item);
    }
    for (const key of f.getAll('treat')) {
      const t = TREATMENTS.find(x => x.key === key);
      vax.push({ type: 'treatment', treatmentKey: key, name: t.name, product: f.get('treatProduct') || '' });
    }
    if (mode === 'vaccinate' && !vax.length) { toast('Tick at least one vaccine or treatment', 'bad'); return; }
    const visit = await store.save('visit', {
      date: f.get('date'), place: (f.get('place') || '').trim(), species, mode, vax,
      campOnly: !!f.get('campOnly'), notes: f.get('notes') || '', by: f.get('by') || '',
      startedAt: Date.now(), tallies: {}, gps,
    });
    await store.saveSettings({ lastSpecies: species, lastPlace: visit.place, lastBy: f.get('by') || s.lastBy, lastProducts });
    go(`#/visit/${visit.id}`);
  };
  return { static: true };
}

// ------------------------------------------------------------------ visit (live or report)
export function visit(el, [id]) {
  const v = store.get('visit', id);
  if (!v) { el.innerHTML = emptyState('Visit not found', 'It may have been deleted.', '<a class="btn" href="#/count">Back</a>'); return {}; }
  if (v.endedAt) return visitReport(el, v);
  return liveVisit(el, v);
}

function liveVisit(el, v0) {
  let panel = 'ticked';
  let query = '';
  let lastTick = null;
  const visitNow = () => store.get('visit', v0.id) || v0;

  el.innerHTML = `
    <div class="visit-head">
      <div class="vh-top">
        <div><b>${v0.mode === 'vaccinate' ? '💉 Vaccinating' : '✓ Counting'}</b> · ${esc(v0.place || 'No place')} · ${fmtDate(v0.date)}
          ${v0.mode === 'vaccinate' ? `<div class="muted small">${v0.vax.map(x => esc(x.name)).join(' · ')}</div>` : ''}</div>
        <button class="btn small" id="finish">Finish</button>
      </div>
      <div id="progress"></div>
    </div>
    <div class="tag-entry">
      <div class="tag-input-wrap">
        <input id="q" class="tag-input" inputmode="decimal" autocomplete="off" autocorrect="off" spellcheck="false"
          placeholder="Ear tag" aria-label="Type part of the ear tag">
        <button type="button" class="icon-btn" id="kbd" title="Switch keyboard (letters)">ABC</button>
        <button type="button" class="icon-btn" id="clear" aria-label="Clear">✕</button>
      </div>
      <div class="muted small hint-line">Type the first digits, a dot, then the last digits: <b>912.48</b> finds 9125648. Or just <b>91248</b>.</div>
      <div id="last"></div>
      <div id="results" aria-live="polite"></div>
    </div>
    <div class="seg" role="tablist">
      <button data-p="ticked">Ticked</button><button data-p="notseen">Not seen yet</button><button data-p="tally">No tag</button>
    </div>
    <div id="panel"></div>`;

  const q = $('#q', el);
  const expected = () => expectedFor(visitNow());
  const ticked = () => store.sightingsOfVisit(v0.id);
  const tickedMap = () => new Map(ticked().map(s => [s.animalId, s]));

  function renderProgress() {
    const v = visitNow();
    const exp = expected();
    const tm = tickedMap();
    const parts = (v.species || []).map(sp => {
      const e = exp.filter(a => a.species === sp);
      const t = e.filter(a => tm.has(a.id)).length;
      const u = Object.values(v.tallies?.[sp] || {}).reduce((n, x) => n + x, 0);
      return `<span class="prog-sp">${SPECIES[sp].icon} <b>${t}</b>/${e.length}${u ? ` <small>+${u} no tag</small>` : ''}</span>`;
    }).join('');
    const total = exp.length, done = exp.filter(a => tm.has(a.id)).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    $('#progress', el).innerHTML = `<div class="progress"><div style="width:${pct}%"></div></div><div class="prog-line">${parts}<span class="prog-total">${done} of ${total} seen</span></div>`;
  }

  function candidates() {
    return store.all('animal');
  }

  function renderResults() {
    const box = $('#results', el);
    if (!query.trim()) { box.innerHTML = ''; return; }
    const v = visitNow();
    const tm = tickedMap();
    const sp = new Set(v.species);
    const res = searchTags(candidates(), query, {
      limit: 8,
      rank: a => (isOnFarm(a) ? 6 : -20) + (sp.has(a.species) ? 3 : 0) + (tm.has(a.id) ? -2 : 0),
    });
    if (!res.length) {
      const parts = parseQuery(query);
      const full = parts.length === 1 && parts[0].length >= 4 ? parts[0] : '';
      box.innerHTML = `<div class="no-match">
        <p>No animal matches <b>${esc(query)}</b>.</p>
        <button class="btn primary" id="add-new">+ Add new animal${full ? ` with tag ${esc(full)}` : ''}</button>
      </div>`;
      $('#add-new', box).onclick = () => addNew(full);
      return;
    }
    const top = res[0];
    const unique = res.length === 1 || top.score > res[1].score + 5;
    box.innerHTML = res.map((r, i) => {
      const a = r.animal;
      const s = tm.get(a.id);
      const out = !isOnFarm(a);
      const big = i === 0 && unique && !s && !out;
      return `<button class="result ${big ? 'confirm' : ''} ${s ? 'is-ticked' : ''} ${out ? 'is-out' : ''}" data-id="${a.id}">
        <span class="r-tag">${highlightTag(a.tag, r.ranges, esc)}</span>
        <span class="r-info">${SPECIES[a.species]?.icon || ''} ${esc(classLabel(a.species, a.cls))}${a.breed ? ` · ${esc(a.breed)}` : ''}${a.colour ? ` · ${esc(a.colour)}` : ''}
          ${out ? `<span class="badge muted">${esc(STATUSES[a.status]?.label)} ${a.statusDate ? fmtDate(a.statusDate) : ''}</span>` : ''}
          ${a.status === 'missing' ? '<span class="badge warn">was missing</span>' : ''}</span>
        <span class="r-act">${s ? `✓ ${fmtTime(s.seenAt)}` : out ? 'Not on farm' : big ? '✓ Yes, tick' : 'Tick'}</span>
      </button>`;
    }).join('') + (unique ? '' : `<p class="muted small center">${res.length} tags match — tap the right one or type more digits.</p>`);
  }

  function renderLast() {
    const box = $('#last', el);
    if (!lastTick) { box.innerHTML = ''; return; }
    const a = store.get('animal', lastTick.animalId);
    box.innerHTML = a ? `<div class="last-tick"><span>✓ <b>${esc(a.tag)}</b> ${esc(classLabel(a.species, a.cls))} ticked${lastTick.vaxCount ? ` · ${lastTick.vaxCount} vaccine${lastTick.vaxCount > 1 ? 's' : ''} recorded` : ''}</span>
      <button class="link-btn" id="undo">Undo</button></div>` : '';
    const u = $('#undo', box);
    if (u) u.onclick = () => untick(lastTick.sightingId);
  }

  function renderPanel() {
    $$('.seg button', el).forEach(b => b.classList.toggle('active', b.dataset.p === panel));
    const box = $('#panel', el);
    const v = visitNow();
    if (panel === 'ticked') {
      const list = ticked().slice().sort((a, b) => b.seenAt - a.seenAt);
      $('.seg [data-p=ticked]', el).textContent = `Ticked (${list.length})`;
      box.innerHTML = list.length ? `<div class="list">${list.map(s => {
        const a = store.get('animal', s.animalId);
        if (!a) return '';
        const h = store.all('health').filter(x => x.sightingId === s.id);
        return `<div class="row"><div class="row-main"><b class="tag">${esc(a.tag)}</b> ${speciesIcon(a.species)} ${esc(classLabel(a.species, a.cls))} ${s.wasMissing ? '<span class="badge good">found</span>' : ''}
          <div class="muted small">${fmtTime(s.seenAt)}${h.length ? ' · 💉 ' + h.map(x => esc(x.name)).join(', ') : ''}</div></div>
          <button class="icon-btn" data-untick="${s.id}" aria-label="Undo">↶</button></div>`;
      }).join('')}</div>` : `<p class="muted center">Nothing ticked yet. Type an ear tag above.</p>`;
    } else if (panel === 'notseen') {
      const tm = tickedMap();
      const list = expected().filter(a => !tm.has(a.id)).sort((a, b) => normTag(a.tag).localeCompare(normTag(b.tag), undefined, { numeric: true }));
      $('.seg [data-p=notseen]', el).textContent = `Not seen yet (${list.length})`;
      box.innerHTML = list.length ? `<div class="list">${list.slice(0, 400).map(a => {
        const ls = store.lastSeen(a.id);
        return `<div class="row"><div class="row-main"><b class="tag">${esc(a.tag)}</b> ${speciesIcon(a.species)} ${esc(classLabel(a.species, a.cls))} ${statusBadge(a)}
          <div class="muted small">${ls ? `last seen ${fmtDate(new Date(ls.seenAt).toISOString().slice(0, 10))}` : 'never counted'}${a.camp ? ` · ${esc(a.camp)}` : ''}</div></div>
          <button class="btn small" data-tick="${a.id}">Tick</button></div>`;
      }).join('')}${list.length > 400 ? `<p class="muted center">…and ${list.length - 400} more</p>` : ''}</div>` : `<p class="center good-txt">🎉 Every expected animal has been seen.</p>`;
    } else {
      $('.seg [data-p=tally]', el).textContent = 'No tag';
      box.innerHTML = `<p class="muted small">Count animals without ear tags here (e.g. young lambs, calves not yet tagged).${v.mode === 'vaccinate' ? ' They are recorded as vaccinated as a group.' : ''}</p>` +
        (v.species || []).map(sp => `<div class="tally-group"><h3>${SPECIES[sp].icon} ${SPECIES[sp].label}</h3>${SPECIES[sp].classes.map(c => {
          const n = v.tallies?.[sp]?.[c.key] || 0;
          return `<div class="tally"><span>${esc(c.short || c.label)}</span><div class="stepper">
            <button class="step" data-tally="${sp}|${c.key}|-1" aria-label="minus">−</button>
            <input class="tally-num" type="number" inputmode="numeric" min="0" step="1" data-tally-set="${sp}|${c.key}" value="${n || ''}" placeholder="0" aria-label="${esc(c.label)}">
            <button class="step" data-tally="${sp}|${c.key}|1" aria-label="plus">+</button></div></div>`;
        }).join('')}</div>`).join('');
    }
  }

  async function tick(animalId) {
    const v = visitNow();
    const a = store.get('animal', animalId);
    if (!a) return;
    if (tickedMap().has(a.id)) { toast(`${a.tag} is already ticked`, 'warn'); beep(false); return; }
    // Clear the box straight away so the next tag can be typed while this one saves.
    q.value = '';
    query = '';
    renderResults();
    if (!isOnFarm(a)) {
      const ok = await confirmBox('Not on the farm', `${esc(a.tag)} is recorded as <b>${esc(STATUSES[a.status]?.label)}</b>${a.statusDate ? ' on ' + fmtDate(a.statusDate) : ''}. Mark it back on the farm and tick it?`, 'Yes, it is here');
      if (!ok) return;
    }
    const wasMissing = a.status === 'missing' || !isOnFarm(a);
    const s = await store.save('sighting', { visitId: v.id, animalId: a.id, tag: a.tag, seenAt: Date.now(), place: v.place, wasMissing });
    if (wasMissing) await store.save('animal', { ...a, status: 'active', statusDate: null, statusNote: `Found on ${fmtDate(v.date)}` });
    let vaxCount = 0;
    if (v.mode === 'vaccinate') {
      const recs = [];
      const prog = programme(store.settings());
      for (const item of v.vax || []) {
        if (item.type === 'vaccine') {
          const def = prog.find(x => x.key === item.vaccineKey);
          if (def && !applies(def, a)) continue;
          const prior = store.healthOfAnimal(a.id).filter(h => h.vaccineKey === item.vaccineKey).length;
          recs.push({ ...item, animalId: a.id, visitId: v.id, sightingId: s.id, date: v.date, by: v.by, nextDue: nextDueFor(def, v.date, prior) });
        } else {
          recs.push({ ...item, animalId: a.id, visitId: v.id, sightingId: s.id, date: v.date, by: v.by });
        }
      }
      if (recs.length) await store.save('health', recs);
      vaxCount = recs.length;
    }
    lastTick = { animalId: a.id, sightingId: s.id, vaxCount };
    beep(true);
    if (wasMissing) toast(`Found ${a.tag}! No longer missing.`, 'good');
    query = q.value; // keep anything typed meanwhile
    renderAll();
    q.focus();
  }

  async function untick(sightingId) {
    const s = store.get('sighting', sightingId);
    if (!s) return;
    const h = store.all('health').filter(x => x.sightingId === sightingId).map(x => x.id);
    if (h.length) await store.remove('health', h);
    await store.remove('sighting', sightingId);
    if (lastTick?.sightingId === sightingId) lastTick = null;
    toast(`Un-ticked ${s.tag}`);
    renderAll();
  }

  async function addNew(tag) {
    const v = visitNow();
    const a = await quickAddAnimal({ tag, species: v.species[0], camp: v.campOnly ? v.place : '', addedVisitId: v.id, allowedSpecies: v.species });
    if (a) await tick(a.id);
  }

  function renderAll() { renderProgress(); renderResults(); renderLast(); renderPanel(); }

  q.addEventListener('input', () => { query = q.value; renderResults(); });
  q.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const btn = $('#results .result.confirm', el);
    if (btn) tick(btn.dataset.id);
    else if ($('#results .result', el)) { beep(false); toast('More than one tag matches — tap the right one', 'warn'); }
    else if ($('#add-new', el)) $('#add-new', el).click();
  });
  $('#clear', el).onclick = () => { q.value = ''; query = ''; renderResults(); q.focus(); };
  $('#kbd', el).onclick = e => {
    const txt = q.getAttribute('inputmode') === 'text';
    q.setAttribute('inputmode', txt ? 'decimal' : 'text');
    e.target.textContent = txt ? 'ABC' : '123';
    q.blur(); setTimeout(() => q.focus(), 50);
  };
  el.addEventListener('click', async e => {
    const r = e.target.closest('.result');
    if (r) {
      const s = tickedMap().get(r.dataset.id);
      if (s) {
        if (await confirmBox('Already ticked', `${esc(s.tag)} was ticked at ${fmtTime(s.seenAt)}. Undo that tick?`, 'Undo tick')) untick(s.id);
      } else tick(r.dataset.id);
      return;
    }
    const t = e.target.closest('[data-tick]');
    if (t) { tick(t.dataset.tick); return; }
    const u = e.target.closest('[data-untick]');
    if (u) { untick(u.dataset.untick); return; }
    const p = e.target.closest('.seg button');
    if (p) { panel = p.dataset.p; renderPanel(); return; }
    const ty = e.target.closest('[data-tally]');
    if (ty) {
      const [sp, cls, d] = ty.dataset.tally.split('|');
      const v = visitNow();
      const tallies = structuredClone(v.tallies || {});
      tallies[sp] = tallies[sp] || {};
      tallies[sp][cls] = Math.max(0, (tallies[sp][cls] || 0) + Number(d));
      await store.save('visit', { ...v, tallies });
      if (Number(d) > 0) beep(true);
    }
  });
  el.addEventListener('change', async e => {
    const i = e.target.closest('[data-tally-set]');
    if (!i) return;
    const [sp, cls] = i.dataset.tallySet.split('|');
    const v = visitNow();
    const tallies = structuredClone(v.tallies || {});
    tallies[sp] = tallies[sp] || {};
    tallies[sp][cls] = Math.max(0, Math.round(Number(i.value) || 0));
    await store.save('visit', { ...v, tallies });
  });
  el.addEventListener('focusin', e => { if (e.target.matches?.('.tally-num')) setTimeout(() => e.target.select(), 0); });
  $('#finish', el).onclick = async () => {
    const v = visitNow();
    const exp = expected();
    const tm = tickedMap();
    const missingN = exp.filter(a => !tm.has(a.id)).length;
    const ok = await confirmBox('Finish this visit?', `${exp.length - missingN} of ${exp.length} tagged animals seen${missingN ? `; <b>${missingN} not seen</b>` : ''}. You can reopen the visit later if needed.`, 'Finish visit');
    if (!ok) return;
    await store.save('visit', { ...v, endedAt: Date.now(), expectedIds: exp.map(a => a.id) });
    go(`#/visit/${v.id}`);
  };

  renderAll();
  setTimeout(() => q.focus(), 100);
  return {
    onChange() {
      if (!store.get('visit', v0.id)) { go('#/count'); return; }
      if (store.get('visit', v0.id).endedAt) { go(`#/visit/${v0.id}`); return; }
      renderProgress(); renderResults(); renderLast();
      if (!document.activeElement?.classList.contains('tally-num')) renderPanel();
    },
  };
}

// ------------------------------------------------------------------ report after a visit
function visitReport(el, v) {
  const r = analyseVisit(v);
  const tagList = (list, empty) => list.length
    ? `<div class="tag-cloud">${list.map(a => `<a class="tag-pill" href="#/animal/${a.id}">${esc(a.tag)} <small>${esc(classLabel(a.species, a.cls))}</small></a>`).join('')}</div>`
    : `<p class="muted">${empty}</p>`;

  el.innerHTML = `
    <div class="card">
      <div class="spread"><h1>${v.mode === 'vaccinate' ? '💉 Vaccination visit' : '✓ Count'} — ${fmtDate(v.date)}</h1>
        <a class="btn small" href="#/report/visit/${v.id}">🖨 Print</a></div>
      <p class="muted">${esc(v.place || 'No place')} · ${fmtDateTime(v.startedAt)} – ${fmtTime(v.endedAt)}${v.by ? ` · by ${esc(v.by)}` : ''}${v.gps ? ` · 📍 ${v.gps.lat}, ${v.gps.lon}` : ''}</p>
      ${v.notes ? `<p>${esc(v.notes)}</p>` : ''}
      <div class="kpis">
        <div class="kpi"><b>${r.headCount}</b><small>head counted</small></div>
        <div class="kpi"><b>${r.seen.length}</b><small>tagged seen</small></div>
        <div class="kpi ${r.notSeen.length ? 'bad' : 'good'}"><b>${r.notSeen.length}</b><small>expected, not seen</small></div>
        <div class="kpi"><b>${r.untaggedTotal}</b><small>no tag</small></div>
      </div>
    </div>

    ${r.goneSincePrev.length ? `<div class="card bad-soft"><h2>⚠️ Seen last time, not seen today (${r.goneSincePrev.length})</h2>
      <p class="muted small">Last visit: ${fmtDate(r.prev.date)} at ${esc(r.prev.place || '—')}</p>${tagList(r.goneSincePrev)}
      <button class="btn small" data-mark-missing="gone">Mark these as missing</button></div>` : ''}
    ${r.notSeenTwice.length ? `<div class="card bad-soft"><h2>Not seen at the last 2 counts (${r.notSeenTwice.length})</h2>${tagList(r.notSeenTwice)}
      <button class="btn small" data-mark-missing="twice">Mark these as missing</button></div>` : ''}
    ${r.found.length ? `<div class="card good-soft"><h2>Found again (${r.found.length})</h2>${tagList(r.found)}</div>` : ''}
    ${r.added.length ? `<div class="card"><h2>New animals added on this visit (${r.added.length})</h2>${tagList(r.added)}</div>` : ''}

    <div class="card"><h2>By type</h2>
      <table class="tbl"><thead><tr><th>Type</th><th>Expected</th><th>Seen</th><th>Not seen</th><th>No tag</th></tr></thead><tbody>
      ${r.table.map(t => `<tr><td>${SPECIES[t.species].icon} ${esc(classLabel(t.species, t.cls))}</td><td>${t.expected}</td><td>${t.seen}</td><td class="${t.expected - t.seen > 0 ? 'txt-bad' : ''}">${Math.max(0, t.expected - t.seen)}</td><td>${t.untagged || ''}</td></tr>`).join('')}
      </tbody></table>
    </div>

    ${v.vax?.length ? `<div class="card"><h2>💉 Given on this visit</h2><ul>${v.vax.map(x => { const n = r.byTreatment.get(x.name) || 0; return `<li><b>${esc(x.name)}</b>: ${n} tagged animal${n === 1 ? '' : 's'}${r.untaggedTotal ? ` + ${r.untaggedTotal} without tag` : ''}</li>`; }).join('')}</ul>
      ${v.vax?.length ? `<p class="muted small">${v.vax.map(x => `${esc(x.name)}: ${esc(x.product || '')} ${x.batch ? 'batch ' + esc(x.batch) : ''} ${esc(x.dose || '')}`).join('<br>')}</p>` : ''}</div>` : ''}

    <div class="card"><h2>Not seen (${r.notSeen.length})</h2>${tagList(r.notSeen, 'All expected animals were seen. 🎉')}</div>
    <div class="card"><h2>Seen (${r.seen.length})</h2>${tagList(r.seen.map(x => x.a), 'None.')}</div>

    <div class="row-btns spread">
      <button class="btn ghost" id="reopen">Reopen visit</button>
      <button class="btn danger ghost" id="del">Delete visit</button>
    </div>`;

  el.addEventListener('click', async e => {
    const mm = e.target.closest('[data-mark-missing]');
    if (mm) {
      const list = mm.dataset.markMissing === 'gone' ? r.goneSincePrev : r.notSeenTwice;
      if (!(await confirmBox('Mark as missing?', `${list.length} animal(s) will be marked <b>Missing</b>. They stay on the count list and are marked found automatically when you tick them again.`, 'Mark missing'))) return;
      await store.save('animal', list.map(a => ({ ...a, status: 'missing', statusDate: v.date, statusNote: `Not seen at count ${fmtDate(v.date)}` })));
      toast(`${list.length} marked missing`);
    }
  });
  $('#reopen', el).onclick = async () => { await store.save('visit', { ...v, endedAt: null, expectedIds: null }); go(`#/visit/${v.id}`); };
  $('#del', el).onclick = async () => {
    const sightings = store.sightingsOfVisit(v.id);
    const health = store.healthOfVisit(v.id);
    if (!(await confirmBox('Delete this visit?', `This removes the visit, its ${sightings.length} ticks and ${health.length} vaccination records.`, 'Delete', true))) return;
    await store.remove('health', health.map(h => h.id));
    await store.remove('sighting', store.all('sighting').filter(s => s.visitId === v.id).map(s => s.id));
    await store.remove('visit', v.id);
    go('#/count');
  };
  return {};
}
