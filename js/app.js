// HerdBook — offline livestock register, counts and vaccinations.

import * as store from './store.js';
import * as sync from './sync.js';
import { persist } from './db.js';
import { $, toast } from './ui.js';
import { esc } from './util.js';
import * as count from './views/count.js';
import * as headcount from './views/headcount.js';
import * as herd from './views/herd.js';
import * as vax from './views/vaccines.js';
import * as reports from './views/reports.js';
import * as settingsView from './views/settings.js';

const routes = [
  [/^#\/count$/, count.home, 'count'],
  [/^#\/start\/(count|vaccinate)$/, count.start, 'count'],
  [/^#\/visit\/([\w-]+)$/, count.visit, 'count'],
  [/^#\/headcount$/, headcount.home, 'headcount'],
  [/^#\/headcount\/([\w-]+)$/, headcount.edit, 'headcount'],
  [/^#\/herd$/, herd.list, 'herd'],
  [/^#\/check$/, herd.check, 'herd'],
  [/^#\/animal\/new$/, herd.edit, 'herd'],
  [/^#\/animal\/([\w-]+)\/edit$/, herd.edit, 'herd'],
  [/^#\/animal\/([\w-]+)$/, herd.detail, 'herd'],
  [/^#\/vaccines$/, vax.home, 'vaccines'],
  [/^#\/vaccines\/calendar$/, vax.calendar, 'vaccines'],
  [/^#\/vaccine\/([\w-]+)$/, vax.one, 'vaccines'],
  [/^#\/reports$/, reports.home, 'reports'],
  [/^#\/report\/([\w-]+)(?:\/([\w-]+))?$/, reports.show, 'reports'],
  [/^#\/settings$/, settingsView.home, 'settings'],
];

let current = null; // { cleanup, onChange }
let renderQueued = false;

export function go(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

function parseQuery() {
  const i = location.hash.indexOf('?');
  return new URLSearchParams(i >= 0 ? location.hash.slice(i + 1) : '');
}

function route() {
  const hash = (location.hash || '#/count').split('?')[0];
  const found = routes.find(([re]) => re.test(hash));
  if (!found) { location.replace('#/count'); return; }
  const [re, view, tab] = found;
  const params = hash.match(re).slice(1);
  if (current?.cleanup) { try { current.cleanup(); } catch (e) { console.error(e); } }
  // Fresh element each time so listeners from the previous screen are dropped.
  const old = $('#view');
  const el = old.cloneNode(false);
  old.replaceWith(el);
  window.scrollTo(0, 0);
  document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('active', a.dataset.tab === tab));
  document.body.dataset.tab = tab;
  try {
    current = view(el, params, parseQuery()) || {};
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="card bad"><h2>Something went wrong</h2><p>${esc(e.message)}</p><a class="btn" href="#/count">Home</a></div>`;
    current = {};
  }
}

function onStoreChange() {
  updateChrome();
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    if (current?.onChange) current.onChange();
    else if (current && !current.static) {
      const y = window.scrollY;
      route();
      window.scrollTo(0, y);
    }
  });
}

function updateChrome() {
  const s = store.settings();
  $('#farm-name').textContent = s.farmName || '';
  const chip = $('#sync-chip');
  const n = store.dirtyCount();
  const st = sync.status;
  let label, cls;
  if (!navigator.onLine) { label = n ? `Offline · ${n} to upload` : 'Offline'; cls = 'off'; }
  else if (st.state === 'syncing') { label = 'Syncing…'; cls = 'busy'; }
  else if (st.state === 'error') { label = n ? `Sync failed · ${n} waiting` : 'Sync failed'; cls = 'bad'; }
  else if (!sync.isSignedIn()) { label = n ? `${n} not backed up` : 'Cloud off'; cls = 'off'; }
  else if (n) { label = `${n} to upload`; cls = 'warn'; }
  else { label = 'Synced ✓'; cls = 'ok'; }
  chip.textContent = label;
  chip.className = `sync-chip ${cls}`;
  chip.title = st.error || st.message || '';
}

async function boot() {
  try {
    await store.init();
    await sync.load();
  } catch (e) {
    $('#view').innerHTML = `<div class="card bad"><h2>Storage problem</h2><p>${esc(e.message)}</p><p>Private browsing blocks storage — open HerdBook in a normal window.</p></div>`;
    return;
  }
  store.onChange(onStoreChange);
  sync.onStatus(() => updateChrome());
  window.addEventListener('online', updateChrome);
  window.addEventListener('offline', updateChrome);
  window.addEventListener('hashchange', route);
  $('#sync-chip').addEventListener('click', async () => {
    if (!sync.isSignedIn()) { go('#/settings'); return; }
    try {
      const r = await sync.syncNow();
      if (r) toast(`Synced — ${r.sent} uploaded, ${r.received} updated`, 'good');
    } catch (e) { toast(e.message, 'bad'); }
  });
  updateChrome();
  route();
  sync.startAuto();
  persist();
  registerSW();
}

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').then(reg => {
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          const bar = $('#update-bar');
          bar.hidden = false;
          bar.querySelector('button').onclick = () => { nw.postMessage('skipWaiting'); };
        }
      });
    });
  }).catch(e => console.warn('SW registration failed', e));
  // Reload only when an update replaces a running version (not on the very first install).
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || !hadController) return;
    reloaded = true;
    location.reload();
  });
}

boot();
