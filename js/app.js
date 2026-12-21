import { createIdbBackend, createMemoryBackend } from './db.js';
import { createMemoryStorage } from './storage-backup.js';
import { SaveManager } from './save-manager.js';
import { buildExport, parseImport } from './export-import.js';
import { createRouter } from './router.js';
import { loadContent } from './content.js';
import { detectAudio, speak } from './audio.js';
import { dueCount, isUnlocked, learnedWordCount, reviewCandidates } from './learning.js';
import { pathHTML } from './views/path.js';
import { runLesson } from './views/lesson.js';
import { confirmDialog, infoDialog, toast, downloadFile, formatDate, mascotSVG, esc } from './ui.js';

const APP_VERSION = '0.2.0';
const root = document.getElementById('app');

let manager;
let content = null;
let audioInfo = { tts: false, roVoice: false, stt: false };
let persisted = null;
let route = 'home';
let backendName = 'indexeddb';
let lsAvailable = true;
let activeLesson = null;
let scrollToCurrent = false;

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

function shell(content_) {
  const s = manager.state;
  return `
    <div class="shell">
      <header class="topbar">
        <span class="chip" aria-label="Level ${level(s.profile.xp)}">⭐ Lvl ${level(s.profile.xp)}</span>
        <span class="chip" aria-label="${s.profile.xp} Erfahrungspunkte">✨ ${s.profile.xp} XP</span>
        <span class="chip" aria-label="${s.profile.coins} Lei">🪙 ${s.profile.coins}</span>
      </header>
      <main id="main" tabindex="-1">${content_}</main>
      <nav class="tabbar" aria-label="Hauptmenü">
        <a href="#/home" ${route === 'home' ? 'aria-current="page"' : ''}><span class="ico" aria-hidden="true">🏠</span>Lernen</a>
        <a href="#/review" ${route === 'review' ? 'aria-current="page"' : ''}><span class="ico" aria-hidden="true">🔁</span>Wiederholen</a>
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

function audioNote() {
  if (!audioInfo.tts) {
    return `<section class="card warn"><p><strong>🔇 Keine Sprachausgabe.</strong> Dieser Browser kann keine Wörter vorlesen. Die App funktioniert trotzdem, Hörübungen werden ausgelassen.</p></section>`;
  }
  if (!audioInfo.roVoice) {
    return `<section class="card warn"><p><strong>🔇 Keine rumänische Stimme gefunden.</strong> Hörübungen werden ausgelassen. Du kannst in den Geräte-Einstellungen eine rumänische Stimme installieren (Sprachausgabe → Rumänisch).</p></section>`;
  }
  return '';
}

function homeView() {
  const s = manager.state;
  const due = dueCount(content, s.words, Date.now());
  const learned = learnedWordCount(s.words);
  const greeting = learned === 0 && Object.keys(s.progress).length === 0 ? 'Salut! Ich bin Brădut. Starte unten deine erste Lektion.' : 'Bun venit înapoi! Schön, dass du wieder da bist.';
  return `
    ${backupBanner()}
    <section class="card hero compact">
      <div class="hero-mascot">${mascotSVG()}</div>
      <div>
        <p class="speech">${esc(greeting)}</p>
        <p class="hint-small">📚 ${learned} Wörter gelernt${due ? ` · 🔁 ${due} zum Wiederholen` : ''}</p>
        ${due ? '<a class="btn small" href="#/review">Jetzt wiederholen</a>' : ''}
      </div>
    </section>
    ${audioNote()}
    <div class="path">${pathHTML(content, s.progress)}</div>`;
}

function reviewEmptyView() {
  return `<section class="card hero">
    ${mascotSVG()}
    <h1>Noch nichts zu wiederholen</h1>
    <p>Schließe zuerst eine Lektion ab. Danach sammeln sich hier die Wörter, die du üben solltest, besonders die, bei denen du Fehler gemacht hast.</p>
    <a class="btn" href="#/home">Zum Lernpfad</a>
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
      <h2>🔊 Audio</h2>
      <label class="check"><input type="checkbox" data-action="autoAudio" ${s.settings.autoAudio ? 'checked' : ''} ${audioInfo.tts ? '' : 'disabled'}> Wörter automatisch vorlesen</label>
      <label class="check"><input type="checkbox" data-action="speaking" ${s.settings.speaking ? 'checked' : ''} ${audioInfo.stt ? '' : 'disabled'}> Sprechübungen (Mikrofon) ${audioInfo.stt ? '' : '<small>(nicht verfügbar)</small>'}</label>
      <label class="field">Sprechtempo
        <select data-action="ttsRate" ${audioInfo.tts ? '' : 'disabled'}>
          <option value="0.7" ${s.settings.ttsRate === 0.7 ? 'selected' : ''}>Langsam</option>
          <option value="0.9" ${s.settings.ttsRate === 0.9 ? 'selected' : ''}>Normal</option>
          <option value="1" ${s.settings.ttsRate === 1 ? 'selected' : ''}>Schnell</option>
        </select>
      </label>
      <button class="btn secondary" data-action="test-voice" ${audioInfo.tts ? '' : 'disabled'}>🔊 Stimme testen („Bună ziua!“)</button>
      <p class="hint-small">Rumänische Stimme: ${audioInfo.roVoice ? '<span class="ok">gefunden</span>' : '<span class="bad">nicht gefunden</span>'}</p>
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
        <dt>Zuletzt gespeichert</dt><dd>${formatDate(s.meta.lastWriteAt)}</dd>
        <dt>Geladen aus</dt><dd>${{ primary: 'IndexedDB', snapshot: 'Backup', new: 'neu angelegt' }[manager.loadSource]}</dd>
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
  if (activeLesson) return; // während einer Lektion nicht neu zeichnen
  const view = route === 'settings' ? settingsView() : route === 'review' ? reviewEmptyView() : homeView();
  root.innerHTML = shell(view);
  applyTheme();
  if (scrollToCurrent && route === 'home') {
    scrollToCurrent = false;
    root.querySelector('.station.current')?.scrollIntoView({ block: 'center' });
  }
}

// ---------- Lektionen ----------
function leaveLesson() {
  activeLesson = null;
  location.hash = '#/home';
  render();
}

function startLesson(id) {
  const entry = content.lessonById.get(id);
  if (!entry || !isUnlocked(content, manager.state.progress, id)) {
    toast('Diese Lektion ist noch gesperrt.');
    location.hash = '#/home';
    return;
  }
  const { lesson, unit } = entry;
  activeLesson?.destroy();
  activeLesson = runLesson({
    root,
    content,
    manager,
    audioInfo,
    lesson,
    title: lesson.test ? lesson.title : `${unit.title}: ${lesson.title}`,
    tip: lesson.test ? unit.tip : lesson.tip,
    spec: lesson.test ? { test: true, unitId: unit.id } : lesson,
    onExit: leaveLesson,
    onRestart: () => {
      activeLesson = null;
      startLesson(id);
    },
  });
}

function startReview() {
  const ids = reviewCandidates(content, manager.state.words, Date.now(), 8);
  if (!ids.length) {
    render();
    return;
  }
  activeLesson?.destroy();
  activeLesson = runLesson({
    root,
    content,
    manager,
    audioInfo,
    isReview: true,
    title: 'Wiederholen',
    spec: { words: ids },
    onExit: leaveLesson,
    onRestart: () => {
      activeLesson = null;
      startReview();
    },
  });
}

// ---------- Aktionen ----------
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
  if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT') return;
  try {
    switch (el.dataset.action) {
      case 'open-lesson':
        if (el.dataset.state === 'locked') toast('Schließe zuerst die vorherige Lektion ab. 🔒');
        else location.hash = '#/lesson/' + el.dataset.id;
        break;
      case 'unit-tip': {
        const unit = content.units.find((u) => u.id === el.dataset.id);
        await infoDialog({ title: unit.tip.title, text: `${unit.tip.html}<p class="hint-small"><strong>Ziel:</strong> ${esc(unit.goal)}</p>` });
        break;
      }
      case 'test-voice':
        if (!(await speak('Bună ziua!', { rate: manager.state.settings.ttsRate }))) toast('Keine Sprachausgabe möglich.');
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
  const t = e.target;
  try {
    if (t.matches('[data-action="theme"]')) await manager.update((s) => void (s.settings.theme = t.value));
    else if (t.matches('[data-action="autoAudio"]')) await manager.update((s) => void (s.settings.autoAudio = t.checked));
    else if (t.matches('[data-action="speaking"]')) await manager.update((s) => void (s.settings.speaking = t.checked));
    else if (t.matches('[data-action="ttsRate"]')) await manager.update((s) => void (s.settings.ttsRate = Number(t.value)));
    else if (t.id === 'import-file' && t.files[0]) {
      const file = t.files[0];
      t.value = '';
      await doImport(file);
    }
  } catch (err) {
    console.error(err);
    toast('Fehler: ' + err.message);
  }
});

function showFatal(title, message, retry = true) {
  root.innerHTML = `<div class="shell"><main class="card danger" style="margin:1rem">
    <h1>${esc(title)}</h1><p>${esc(message)}</p>
    ${retry ? '<button class="btn" onclick="location.reload()">Erneut versuchen</button>' : ''}</main></div>`;
}

async function start() {
  const backend = pickBackend();
  manager = new SaveManager({ backend, ls: pickLocalStorage(), storageApi: navigator.storage });
  try {
    await manager.load();
  } catch (err) {
    showFatal('Spielstand kann nicht geladen werden', `${err.message} Deine Daten wurden nicht verändert. Bitte aktualisiere die App.`);
    return;
  }
  try {
    content = await loadContent();
  } catch (err) {
    console.error(err);
    showFatal('Lerninhalte konnten nicht geladen werden', 'Bist du offline? Beim ersten Start wird eine Internetverbindung benötigt. Dein Fortschritt ist sicher.');
    return;
  }
  [audioInfo, persisted] = await Promise.all([detectAudio().catch(() => audioInfo), manager.requestPersistence()]);
  manager.onChange(render);

  const router = createRouter(['home', 'review', 'settings', 'lesson'], (name, param) => {
    if (name !== 'lesson' && name !== 'review') {
      activeLesson?.destroy();
      activeLesson = null;
    }
    route = name;
    if (name === 'lesson') return startLesson(param);
    if (name === 'review') {
      if (activeLesson) return;
      return startReview();
    }
    scrollToCurrent = name === 'home';
    render();
    document.getElementById('main')?.focus({ preventScroll: true });
  });
  router.start();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker:', e.message));
  }
}

start();
