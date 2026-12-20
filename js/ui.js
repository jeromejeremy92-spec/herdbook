// Small UI toolkit: modals, toasts, chips, badges, beeps.

import { esc } from './util.js';
import { SPECIES, classLabel, STATUSES } from './model.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function toast(msg, kind = '') {
  const t = $('#toast');
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  t.appendChild(el);
  setTimeout(() => el.classList.add('out'), 2600);
  setTimeout(() => el.remove(), 3100);
}

/** Show a modal. `body` is HTML; returns { el, close }. onSubmit gets FormData when a <form> is submitted. */
export function modal({ title, body, actions = '', onSubmit, onOpen, wide = false }) {
  const root = $('#modal-root');
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `
    <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>
      <div class="modal-body">${body}</div>
      ${actions ? `<div class="modal-actions">${actions}</div>` : ''}
    </div>`;
  root.appendChild(wrap);
  document.body.classList.add('modal-open');
  const close = () => { wrap.remove(); if (!root.children.length) document.body.classList.remove('modal-open'); };
  wrap.addEventListener('click', e => {
    if (e.target === wrap || e.target.closest('[data-close]')) close();
  });
  const form = $('form', wrap);
  if (form && onSubmit) {
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = $('button[type=submit]', form) || $('button[type=submit]', wrap);
      if (btn) btn.disabled = true;
      try {
        const r = await onSubmit(new FormData(form), form);
        if (r !== false) close();
      } catch (err) {
        console.error(err);
        toast(err.message || String(err), 'bad');
      } finally { if (btn) btn.disabled = false; }
    });
  }
  if (onOpen) onOpen(wrap, close);
  return { el: wrap, close };
}

export function confirmBox(title, message, okLabel = 'OK', danger = false) {
  return new Promise(resolve => {
    let done = false;
    const m = modal({
      title,
      body: `<p>${message}</p>`,
      actions: `<button class="btn ghost" data-no>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(okLabel)}</button>`,
      onOpen: (el, close) => {
        el.querySelector('[data-yes]').onclick = () => { done = true; close(); resolve(true); };
        el.querySelector('[data-no]').onclick = () => { done = true; close(); resolve(false); };
        const obs = new MutationObserver(() => { if (!el.isConnected) { obs.disconnect(); if (!done) resolve(false); } });
        obs.observe(document.getElementById('modal-root'), { childList: true });
      },
    });
    return m;
  });
}

export const speciesIcon = s => SPECIES[s]?.icon || '';

export function classBadge(a) {
  return `<span class="badge cls">${esc(classLabel(a.species, a.cls))}</span>`;
}
export function statusBadge(a) {
  if (!a.status || a.status === 'active') return '';
  const cls = a.status === 'missing' ? 'warn' : 'muted';
  return `<span class="badge ${cls}">${esc(STATUSES[a.status]?.label || a.status)}</span>`;
}

export const VAX_STATE = {
  overdue: { label: 'Overdue', cls: 'bad' },
  due: { label: 'Due now', cls: 'warn' },
  missed: { label: 'Missed — ask vet', cls: 'bad' },
  soon: { label: 'Due soon', cls: 'warn-soft' },
  ok: { label: 'Up to date', cls: 'good' },
  done: { label: 'Done', cls: 'good' },
  'too-young': { label: 'Too young', cls: 'muted' },
  na: { label: '—', cls: 'muted' },
};
export const vaxBadge = st => `<span class="badge ${VAX_STATE[st]?.cls || ''}">${VAX_STATE[st]?.label || st}</span>`;

/** Radio-chip group. options: [{value,label}] */
export function chips(name, options, selected, { multi = false, required = false } = {}) {
  const sel = new Set(Array.isArray(selected) ? selected : [selected]);
  return `<div class="chips" role="${multi ? 'group' : 'radiogroup'}">${options.map((o, i) => `
    <label class="chip-opt"><input type="${multi ? 'checkbox' : 'radio'}" name="${esc(name)}" value="${esc(o.value)}" ${sel.has(o.value) ? 'checked' : ''} ${required && !multi && i === 0 ? 'required' : ''}><span>${o.label}</span></label>`).join('')}
  </div>`;
}

export const speciesOptions = () => Object.entries(SPECIES).map(([k, s]) => ({ value: k, label: `${s.icon} ${s.label}` }));
export const classOptions = species => (SPECIES[species]?.classes || []).map(c => ({ value: c.key, label: esc(c.short || c.label) }));

// Short confirmation beep (works offline; iPhone has no vibration API for web apps).
let actx = null;
export function beep(ok = true) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = ok ? 880 : 220;
    o.type = 'sine';
    g.gain.setValueAtTime(0.0001, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, actx.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + (ok ? 0.12 : 0.3));
    o.connect(g).connect(actx.destination);
    o.start();
    o.stop(actx.currentTime + 0.32);
    if (navigator.vibrate) navigator.vibrate(ok ? 30 : [60, 40, 60]);
  } catch { /* sound not available */ }
}

/** Running from the Home Screen / Dock icon rather than a browser tab? */
export const isInstalled = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isMacSafari = () => !isIOS() && /Macintosh/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//.test(navigator.userAgent);

/** How to put HerdBook on this device, in one short list. */
export function installSteps() {
  if (isIOS()) return `<ol class="small">
      <li>In <b>Safari</b>, tap the <b>Share</b> button <span aria-hidden="true">(□ with an arrow up)</span>.</li>
      <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
      <li>From now on open HerdBook from the new <b>icon</b>, not from Safari. It works with no signal.</li>
      <li>The icon keeps its own copy: open it once with signal, go to <b>Settings → Cloud sync</b> and sign in with your farm login so your records come across.</li>
    </ol>`;
  if (isMacSafari()) return `<ol class="small"><li>In Safari choose <b>File → Add to Dock</b>.</li><li>Open HerdBook from the Dock and sign in to Cloud sync once.</li></ol>`;
  return `<ol class="small"><li>In Chrome or Edge, click the <b>install</b> icon at the right of the address bar (or menu → <b>Install HerdBook</b>).</li><li>Open it from the new icon and sign in to Cloud sync once.</li></ol>`;
}

export function emptyState(title, text, action = '') {
  return `<div class="empty"><h3>${esc(title)}</h3><p>${text}</p>${action}</div>`;
}

export function download(filename, content, type = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

/** Navigate to a route (re-renders even when already there). */
export function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
