import { createIdbBackend, createMemoryBackend } from './db.js';
import { createMemoryStorage } from './storage-backup.js';
import { SaveManager } from './save-manager.js';
import { buildExport, parseImport } from './export-import.js';
import { createRouter } from './router.js';
import { confirmDialog, infoDialog, toast, downloadFile, formatDate, mascotSVG, esc } from './ui.js';

const APP_VERSION = '0.1.0';
const root = document.getElementById('app');

let manager;
let persisted = null;
let route = 'home';
let backendName = 'indexeddb';
let lsAvailable = true;

function pickLocalStorage() {
  try {
    const t = '__t';
    window.localStorage.setItem(t, '1');
    window.localStorage.removeItem(t);
    return window.localStorage;
  } catch {
    lsAvailable = false;
    return createMemoryStorage();
  }
}

function pickBackend() {
  try {
    return createIdbBackend();
  } catch {
    backendName = 'memory';
    return createMemoryBackend();
  }
}

const level = (xp) => Math.floor(xp / 100) + 1;

function applyTheme() {
  const t = manager.state.settings.theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}

function shell(content) {
  const s = manager.state;
  return `
    <div class="shell">
      <header class="topbar">
        <span class="chip" aria-label="Level ${level(s.profile.xp)}">⭐ Lvl ${level(s.profile.xp)}</span>
        <span class="chip" aria-label="${s.profile.xp} Erfahrungspunkte">✨ ${s.profile.xp} XP</span>
        <span class="chip" aria-label="${s.profile.coins} Lei">🪙 ${s.profile.coins}</span>
      </header>
      <main id="main" tabindex="-1">${content}</main>
      <nav class="tabbar" aria-label="Hauptmenü">
        <a href="#/home" ${route === 'home' ? 'aria-current="page"' : ''}><span class="ico" aria-hidden="true">🏠</span>Start</a>
        <a href="#/settings" ${route === 'settings' ? 'aria-current="page"' : ''}><span class="ico" aria-hidden="true">⚙️</span>Einstellungen</a>
      </nav>
    </div>`;
}

function backupBanner() {
  if (!manager.isBackupDue()) return '';
  return `<section class="card warn" role="alert">
    <h2>💾 Zeit für ein Backup</h2>
    <p>Dein letztes Backup ist über eine Woche her. Sichere deinen Spielstand als Datei.</p>
    <button class="btn" data-action="export">Spielstand sichern</button>
  </section>`;
}

function homeView() {
  const s = manager.state;
  const src = { primary: 'IndexedDB', snapshot: 'Backup (localStorage)', new: 'neu angelegt' }[manager.loadSource];
  return `
    ${backupBanner()}
    <section class="card hero">
      ${mascotSVG()}
      <h1>Salut! Ich bin Brădut.</h1>
      <p>Bald lernen wir zusammen Rumänisch. Die Lektionen kommen in Phase 2 – heute testen wir das Speichersystem.</p>
    </section>
    <section class="card">
      <h2>Speichertest (Phase 1)</h2>
      <p>Jeder Klick wird sofort gespeichert. Lade die Seite neu – der Stand bleibt.</p>
      <button class="btn success" data-action="demo-correct">✅ Richtig beantwortet (+10 XP, +1 🪙)</button>
      <dl class="kv">
        <dt>Geladen aus</dt><dd>${esc(src)}</dd>
        <dt>Speichervorgänge</dt><dd>${s.meta.writeCount}</dd>
        <dt>Zuletzt gespeichert</dt><dd>${formatDate(s.meta.lastWriteAt)}</dd>
        <dt>Dauerhafter Speicher</dt><dd class="${persisted ? 'ok' : ''}">${persisted === null ? 'unbekannt' : persisted ? 'aktiv' : 'nicht gewährt'}</dd>
      </dl>
    </section>`;
}

function settingsView() {
  const s = manager.state;
  const h = manager.health;
  return `
    <section class="card">
      <h2>Darstellung</h2>
      <label class="field">Farbschema
        <select data-action="theme">
          <option value="auto" ${s.settings.theme === 'auto' ? 'selected' : ''}>Automatisch (System)</option>
          <option value="light" ${s.settings.theme === 'light' ? 'selected' : ''}>Hell</option>
          <option value="dark" ${s.settings.theme === 'dark' ? 'selected' : ''}>Dunkel</option>
        </select>
      </label>
    </section>
    <section class="card">
      <h2>💾 Spielstand</h2>
      <p>Letztes Backup: <strong>${formatDate(s.meta.lastBackupAt)}</strong></p>
      <button class="btn" data-action="export">Spielstand sichern (Datei)</button>
      <input id="import-file" type="file" accept="application/json,.json" class="visually-hidden" tabindex="-1">
      <button class="btn secondary" data-action="import">Spielstand laden (Datei)</button>
    </section>
    <section class="card">
      <h2>Speicher-Status</h2>
      <dl class="kv">
        <dt>IndexedDB</dt><dd class="${h.backend && backendName === 'indexeddb' ? 'ok' : 'bad'}">${h.backend && backendName === 'indexeddb' ? 'ok' : 'Problem'}</dd>
        <dt>localStorage-Backup</dt><dd class="${h.snapshot && lsAvailable ? 'ok' : 'bad'}">${h.snapshot && lsAvailable ? 'ok' : 'Problem'}</dd>
        <dt>Dauerhafter Speicher</dt><dd>${persisted === null ? 'unbekannt' : persisted ? 'aktiv' : 'nicht gewährt'}</dd>
        <dt>Schema-Version</dt><dd>${s.schemaVersion}</dd>
        <dt>App-Version</dt><dd>${APP_VERSION}</dd>
      </dl>
    </section>
    <section class="card danger">
      <h2>Gefahrenzone</h2>
      <p>Setzt den gesamten Fortschritt zurück. Vorher wird automatisch ein Backup heruntergeladen.</p>
      <button class="btn danger" data-action="reset">Fortschritt zurücksetzen</button>
    </section>`;
}

function render() {
  root.innerHTML = shell(route === 'settings' ? settingsView() : homeView());
  applyTheme();
}

async function doExport() {
  const { filename, text } = buildExport(manager.state);
  downloadFile(filename, text);
  await manager.markBackupDone();
  toast('Spielstand gesichert ✔');
}

async function doImport(file) {
  const text = await file.text();
  const res = parseImport(text);
  if (!res.ok) {
    await infoDialog({ title: 'Import nicht möglich', text: `<p>${esc(res.error)}</p><p>Dein aktueller Spielstand bleibt unverändert.</p>` });
    return;
  }
  const i = res.info;
  const ok = await confirmDialog({
    title: 'Spielstand ersetzen?',
    text: `<p>Die Datei vom <strong>${esc(formatDate(i.exportedAt))}</strong> enthält ${i.xp} XP, ${i.coins} 🪙, ${i.lessons} Lektionen, ${i.words} Wörter.</p>
           <p>Dein <strong>aktueller Spielstand wird ersetzt</strong> (eine Sicherheitskopie bleibt intern erhalten).</p>`,
    okLabel: 'Ersetzen',
    danger: true,
  });
  if (!ok) return;
  await manager.importSave(res.save);
  toast('Spielstand geladen ✔');
}

async function doReset() {
  const first = await confirmDialog({
    title: 'Wirklich alles zurücksetzen?',
    text: '<p>Dein gesamter Fortschritt, deine Münzen und Items werden gelöscht.</p>',
    okLabel: 'Weiter',
    danger: true,
  });
  if (!first) return;
  const second = await confirmDialog({
    title: 'Letzte Warnung',
    text: '<p>Es wird zuerst ein Backup heruntergeladen. Danach beginnt alles von vorn. <strong>Fortfahren?</strong></p>',
    okLabel: 'Ja, zurücksetzen',
    danger: true,
  });
  if (!second) return;
  const { filename, text } = buildExport(manager.state);
  downloadFile(filename, text); // automatischer Export VOR dem Reset
  await manager.reset({ confirmations: 2, exported: true });
  toast('Zurückgesetzt. Das Backup liegt in deinen Downloads.');
}

root.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  try {
    switch (el.dataset.action) {
      case 'demo-correct':
        await manager.update((s) => {
          s.profile.xp += 10;
          s.profile.coins += 1;
        });
        break;
      case 'export':
        await doExport();
        break;
      case 'import':
        document.getElementById('import-file').click();
        break;
      case 'reset':
        await doReset();
        break;
    }
  } catch (err) {
    console.error(err);
    toast('Fehler: ' + err.message);
  }
});

root.addEventListener('change', async (e) => {
  try {
    if (e.target.matches('[data-action="theme"]')) {
      await manager.update((s) => void (s.settings.theme = e.target.value));
    } else if (e.target.id === 'import-file' && e.target.files[0]) {
      const file = e.target.files[0];
      e.target.value = '';
      await doImport(file);
    }
  } catch (err) {
    console.error(err);
    toast('Fehler: ' + err.message);
  }
});

async function start() {
  const backend = pickBackend();
  manager = new SaveManager({ backend, ls: pickLocalStorage(), storageApi: navigator.storage });
  try {
    await manager.load();
  } catch (err) {
    root.innerHTML = `<div class="shell"><main class="card danger" style="margin:1rem">
      <h1>Spielstand kann nicht geladen werden</h1>
      <p>${esc(err.message)}</p>
      <p>Deine Daten wurden <strong>nicht verändert</strong>. Bitte aktualisiere die App (Seite neu laden).</p></main></div>`;
    return;
  }
  persisted = await manager.requestPersistence();
  manager.onChange(render);
  const router = createRouter(['home', 'settings'], (name) => {
    route = name;
    render();
    document.getElementById('main')?.focus({ preventScroll: true });
  });
  router.start();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker:', e.message));
  }
}

start();
