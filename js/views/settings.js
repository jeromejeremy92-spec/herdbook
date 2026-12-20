// Farm details, cloud sync, backups, install help.

import * as store from '../store.js';
import * as sync from '../sync.js';
import { wipe } from '../db.js';
import { esc, todayISO, fmtDateTime } from '../util.js';
import { $, toast, confirmBox, download, isInstalled, installSteps } from '../ui.js';

export function home(el) {
  const render = () => {
    const s = store.settings();
    const c = sync.config();
    const signed = sync.isSignedIn();
    el.innerHTML = `
      <h1>Settings</h1>
      <form class="card form" id="farm">
        <h2>Farm details <small class="muted">(printed on certificates)</small></h2>
        <label>Owner name <input name="ownerName" value="${esc(s.ownerName || '')}"></label>
        <label>Farm name <input name="farmName" value="${esc(s.farmName || '')}"></label>
        <label>Farm no. / NamLITS establishment no. <input name="farmNumber" value="${esc(s.farmNumber || '')}"></label>
        <label>Stock brand no. <input name="brandNumber" value="${esc(s.brandNumber || '')}"></label>
        <div class="two"><label>Region <input name="region" value="${esc(s.region || '')}" list="regions"></label>
          <label>District / constituency <input name="district" value="${esc(s.district || '')}"></label></div>
        <datalist id="regions">${['Erongo', 'Hardap', '//Karas', 'Kavango East', 'Kavango West', 'Khomas', 'Kunene', 'Ohangwena', 'Omaheke', 'Omusati', 'Oshana', 'Oshikoto', 'Otjozondjupa', 'Zambezi'].map(r => `<option value="${r}">`).join('')}</datalist>
        <label>State veterinary office <input name="stateVet" value="${esc(s.stateVet || '')}"></label>
        <label>Phone <input name="phone" value="${esc(s.phone || '')}" inputmode="tel"></label>
        <button class="btn primary" type="submit">Save farm details</button>
      </form>

      <div class="card form" id="cloud">
        <h2>☁️ Cloud sync</h2>
        <p class="muted small">Everything is always saved on this device first, so it works without signal. When you have internet, HerdBook uploads automatically and pulls in what your other devices recorded. Sign in with the <b>same farm account</b> on your iPhone, iPad and Mac.</p>
        ${!sync.isConfigured() ? `
          <p>Not set up yet. Create a free Supabase project (see the setup guide), then paste its details here:</p>
          <label>Project URL <input id="sb-url" placeholder="https://xxxx.supabase.co" value="${esc(c.url || '')}"></label>
          <label>Publishable (anon) key <input id="sb-key" placeholder="sb_publishable_… or eyJ…" value="${esc(c.key || '')}"></label>
          <button class="btn primary" id="save-server">Save</button>` : signed ? `
          <p>Signed in as <b>${esc(c.email || '')}</b></p>
          <p class="muted small">Last sync: ${sync.status.lastSyncAt ? fmtDateTime(sync.status.lastSyncAt) : 'never'} · ${store.dirtyCount()} change(s) waiting · ${esc(sync.status.message || '')}</p>
          ${sync.status.state === 'error' ? `<p class="txt-bad small">${esc(sync.status.error || '')}</p>` : ''}
          <div class="row-btns"><button class="btn primary" id="sync-now">Sync now</button><button class="btn ghost" id="sign-out">Sign out</button></div>` : `
          <form id="signin" class="form">
            <label>Farm account email <input type="email" name="email" autocomplete="username" value="${esc(c.email || '')}" required></label>
            <label>Password <input type="password" name="password" autocomplete="current-password" required minlength="6"></label>
            <div class="row-btns"><button class="btn primary" type="submit" name="mode" value="in">Sign in</button>
              <button class="btn ghost" type="submit" name="mode" value="up">Create farm account</button></div>
          </form>`}
        ${sync.isConfigured() ? `<details class="more"><summary class="small">Server: ${esc(c.url)}</summary><button class="btn small ghost" id="change-server">Change server</button></details>` : ''}
      </div>

      <div class="card">
        <h2>💾 Backup</h2>
        <p class="muted small">A backup file holds every animal, count and vaccination. Keep one on your Mac or in iCloud Drive — especially before cloud sync is set up.</p>
        <div class="row-btns"><button class="btn" id="backup">Download backup</button>
          <label class="btn ghost file-btn">Restore / merge a backup<input type="file" id="restore" accept=".json,application/json" hidden></label></div>
      </div>

      <div class="card">
        <h2>📱 Install on iPhone / iPad / Mac</h2>
        <p class="small">${isInstalled() ? '✅ You are using the installed app.' : '⚠️ You are using HerdBook in a browser tab.'} ${navigator.serviceWorker?.controller ? '✅ Ready to work with no signal.' : 'Open it once with internet to make it ready for no signal.'}</p>
        ${installSteps()}
        <p class="muted small">iPhone widgets (the boxes on the Home Screen) are only possible for App Store apps. The Home Screen icon is the offline way to have HerdBook on your phone.</p>
        ${localStorage.getItem('hb-install-hint') === 'off' && !isInstalled() ? '<button class="btn small ghost" type="button" id="show-install">Show the install tip on the Count screen again</button>' : ''}
        <p class="small">Storage: ${navigator.storage ? '<span id="persist-status">checking…</span>' : 'unknown'}</p>
      </div>

      <div class="card">
        <h2>About</h2>
        <p class="small">HerdBook · records on this device: ${store.rawAll().length} · device id ${esc(String(store.deviceId).slice(0, 8))}</p>
        <button class="btn danger ghost small" id="wipe">Erase everything on this device</button>
      </div>`;

    if (navigator.storage?.persisted) navigator.storage.persisted().then(p => { const x = $('#persist-status', el); if (x) x.textContent = p ? 'protected (will not be cleared automatically)' : 'normal — keep backups or use cloud sync'; });
  };
  render();

  el.addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    if (e.target.id === 'farm') {
      await store.saveSettings(Object.fromEntries([...f.entries()].map(([k, v]) => [k, String(v).trim()])));
      toast('Farm details saved', 'good');
    } else if (e.target.id === 'signin') {
      const mode = e.submitter?.value || 'in';
      try {
        if (mode === 'up') {
          const r = await sync.signUp(f.get('email'), f.get('password'));
          if (!r.confirmed) { toast('Account created — confirm the email Supabase sent you, then sign in.', 'good'); render(); return; }
        } else await sync.signIn(f.get('email'), f.get('password'));
        toast('Signed in — syncing…', 'good');
        render();
        const r = await sync.syncNow();
        if (r) toast(`Synced — ${r.sent} uploaded, ${r.received} downloaded`, 'good');
      } catch (err) { toast(err.message, 'bad'); }
      render();
    }
  });
  el.addEventListener('click', async e => {
    if (e.target.id === 'show-install') { localStorage.removeItem('hb-install-hint'); toast('The tip is back on the Count screen'); e.target.remove(); return; }
    const id = e.target.id;
    if (id === 'save-server') {
      try { await sync.setServer($('#sb-url', el).value, $('#sb-key', el).value); toast('Saved'); render(); } catch (err) { toast(err.message, 'bad'); }
    } else if (id === 'change-server') {
      if (await confirmBox('Change server?', 'You will be signed out. Data on this device stays.', 'Change')) {
        await sync.signOut(); await sync.setServer('', ''); render();
      }
    } else if (id === 'sync-now') {
      try { const r = await sync.syncNow(); if (r) toast(`Synced — ${r.sent} uploaded, ${r.received} downloaded`, 'good'); } catch (err) { toast(err.message, 'bad'); }
      render();
    } else if (id === 'sign-out') {
      const n = store.dirtyCount();
      if (await confirmBox('Sign out?', n ? `<b>${n} changes have not been uploaded yet.</b> They stay on this device.` : 'Your data stays on this device.', 'Sign out')) { await sync.signOut(); render(); }
    } else if (id === 'backup') {
      const data = { app: 'herdbook', version: 1, exportedAt: new Date().toISOString(), records: store.rawAll().map(r => { const c = { ...r }; delete c._dirty; return c; }) };
      download(`herdbook-backup-${todayISO()}.json`, JSON.stringify(data), 'application/json');
    } else if (id === 'wipe') {
      const n = store.dirtyCount();
      if (!(await confirmBox('Erase this device?', `This deletes every record on <b>this device</b>.${n ? ` <b>${n} changes were never uploaded and will be lost.</b>` : ''} Records already in the cloud come back when you sign in again.`, 'Erase', true))) return;
      if (!(await confirmBox('Are you sure?', 'This cannot be undone.', 'Yes, erase', true))) return;
      await wipe();
      location.reload();
    }
  });
  el.addEventListener('change', async e => {
    if (e.target.id !== 'restore') return;
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.app !== 'herdbook' || !Array.isArray(data.records)) throw new Error('This is not a HerdBook backup file.');
      const n = await store.importRecords(data.records);
      // flag restored records so they also get uploaded to the cloud
      await store.markDirty(data.records.map(r => r.id));
      toast(`Backup merged: ${n} records added or updated`, 'good');
    } catch (err) { toast(err.message, 'bad'); }
    e.target.value = '';
  });
  // Do not redraw while the farmer is typing in a field.
  return { onChange: () => { const f = document.activeElement; if (!f || !el.contains(f) || !/INPUT|TEXTAREA|SELECT/.test(f.tagName)) render(); } };
}
