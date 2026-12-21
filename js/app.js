import { createIdbBackend, createMemoryBackend } from './db.js';
import { createMemoryStorage } from './storage-backup.js';
import { SaveManager } from './save-manager.js';
import { buildExport, parseImport } from './export-import.js';
import { createRouter } from './router.js';
import { loadContent } from './content.js';
import { loadGameData } from './gamification/data.js';
import { detectAudio, speak } from './audio.js';
import { dayKey, dueCount, isUnlocked, learnedWordCount, reviewCandidates } from './learning.js';
import { levelInfo } from './gamification/levels.js';
import { MAX_HEARTS, currentHearts, msToNextHeart, refreshHearts } from './gamification/hearts.js';
import { effectiveStreak, streakState } from './gamification/streak.js';
import { ensureQuests, questDef } from './gamification/quests.js';
import { metrics, metricValue } from './gamification/achievements.js';
import { buyConsumable } from './gamification/shop.js';
import { settle } from './gamification/engine.js';
import { playSound } from './gamification/sounds.js';
import { pathHTML } from './views/path.js';
import { runLesson } from './views/lesson.js';
import { avatarEditorHTML } from './views/avatar.js';
import { buyAndEquip, equipItem, lookOf, owns, unequipSlot } from './avatar/inventory.js';
import { confirmDialog, infoDialog, toast, downloadFile, formatDate, mascotSVG, setLook, esc } from './ui.js';

const APP_VERSION = '0.4.0';
const root = document.getElementById('app');

let manager;
let content = null;
let game = null;
let audioInfo = { tts: false, roVoice: false, stt: false };
let persisted = null;
let route = 'home';
let backendName = 'indexeddb';
let lsAvailable = true;
let activeLesson = null;
let scrollToCurrent = false;
let renderedHearts = null;
const editor = { slot: 'outfit', previewId: null }; // Zustand des Avatar-Editors (nicht gespeichert)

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

const sound = (name) => playSound(name, manager.state.settings.sound);
const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function applyTheme() {
  const t = manager.state.settings.theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}

// ---------- Hilfen für Herzen und Tagesquests ----------
/** Schreibt nachgewachsene Herzen und die Tagesquests in den Spielstand (nur wenn nötig). */
async function syncDaily() {
  const now = Date.now();
  const s = manager.state;
  const needsHearts = currentHearts(s.profile, now) !== s.profile.hearts;
  const needsQuests = s.quests.day !== dayKey(now);
  if (!needsHearts && !needsQuests) return;
  await manager.update((d) => {
    refreshHearts(d.profile, now);
    ensureQuests(d, now, game.quests);
  });
}

// ---------- Ansichten ----------
function topbar() {
  const s = manager.state;
  const now = Date.now();
  const lv = levelInfo(s.profile.xp);
  const hearts = currentHearts(s.profile, now);
  renderedHearts = hearts;
  const streak = effectiveStreak(s.profile, now);
  const next = msToNextHeart(s.profile, now);
  return `<header class="topbar">
    <span class="chip" aria-label="Level ${lv.level}">⭐ ${lv.level}</span>
    <span class="chip ${hearts === 0 ? 'bad' : ''}" aria-label="${hearts} von ${MAX_HEARTS} Herzen">❤️ ${hearts}${next ? ` <small data-heart-timer>${mmss(next)}</small>` : ''}</span>
    <span class="chip" aria-label="Streak ${streak} Tage"><span class="${streak ? 'flame' : ''}">🔥</span> ${streak}</span>
    <span class="chip" aria-label="${s.profile.coins} Lei">🪙 ${s.profile.coins}</span>
  </header>`;
}

function shell(content_) {
  const tab = (name, icon, label) => {
    const current = route === name || (name === 'shop' && route === 'avatar');
    return `<a href="#/${name}" ${current ? 'aria-current="page"' : ''}><span class="ico" aria-hidden="true">${icon}</span>${label}</a>`;
  };
  return `
    <div class="shell">
      ${topbar()}
      <main id="main" tabindex="-1">${content_}</main>
      <nav class="tabbar" aria-label="Hauptmenü">
        ${tab('home', '🏠', 'Lernen')}${tab('review', '🔁', 'Üben')}${tab('rewards', '🏆', 'Erfolge')}${tab('shop', '🛒', 'Shop')}${tab('settings', '⚙️', 'Mehr')}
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

function questRows() {
  const s = manager.state;
  return s.quests.list
    .map((e) => {
      const def = questDef(game.quests, e.id);
      if (!def) return '';
      const pct = Math.round((e.progress / def.goal) * 100);
      return `<li class="quest ${e.done ? 'done' : ''}">
        <span class="quest-icon" aria-hidden="true">${e.done ? '✅' : def.icon}</span>
        <div class="quest-body">
          <div class="quest-text">${esc(def.text)}</div>
          <div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="${def.goal}" aria-valuenow="${e.progress}" aria-label="${esc(def.text)}"><div style="width:${pct}%"></div></div>
        </div>
        <span class="quest-reward">${e.progress}/${def.goal}<br>+${def.reward} 🪙</span>
      </li>`;
    })
    .join('');
}

const STREAK_TEXT = {
  done: (n) => `${n} ${n === 1 ? 'Tag' : 'Tage'} in Folge – heute schon geschafft! 🎉`,
  risk: (n) => `${n} ${n === 1 ? 'Tag' : 'Tage'} in Folge – lerne heute, damit er nicht endet!`,
  frozen: (n) => `${n} Tage – dein Streak-Freeze schützt ihn, sobald du wieder lernst. 🧊`,
  lost: () => 'Dein Streak ist leider gerissen. Starte heute einen neuen!',
  none: () => 'Starte heute deinen Streak: jeden Tag eine Lektion!',
};

function homeView() {
  const s = manager.state;
  const now = Date.now();
  const due = dueCount(content, s.words, now);
  const learned = learnedWordCount(s.words);
  const lv = levelInfo(s.profile.xp);
  const state = streakState(s.profile, now);
  const n = effectiveStreak(s.profile, now);
  const mood = state === 'lost' ? 'sad' : state === 'done' ? 'cheer' : 'happy';
  const greeting = learned === 0 && Object.keys(s.progress).length === 0 ? 'Salut! Ich bin Brădut. Starte unten deine erste Lektion.' : state === 'risk' ? 'Hai! Eine Lektion rettet deinen Streak!' : 'Bun venit înapoi! Schön, dass du wieder da bist.';
  return `
    ${backupBanner()}
    <section class="card hero compact">
      <a class="hero-mascot" href="#/avatar" aria-label="Brădut anpassen: Outfits und Avatar-Editor">${mascotSVG(mood)}</a>
      <div class="hero-text">
        <p class="speech">${esc(greeting)}</p>
        <div class="xp-meter" role="progressbar" aria-valuemin="0" aria-valuemax="${lv.need}" aria-valuenow="${lv.into}" aria-label="Fortschritt zu Level ${lv.level + 1}"><div style="width:${Math.round(lv.pct * 100)}%"></div></div>
        <p class="hint-small">⭐ Level ${lv.level} · ${lv.into}/${lv.need} XP · 📚 ${learned} Wörter${due ? ` · 🔁 ${due} fällig` : ''}</p>
        ${due ? '<a class="btn small" href="#/review">Jetzt wiederholen</a>' : ''}
      </div>
    </section>
    <section class="card streak-card ${state}">
      <div class="streak-flame" aria-hidden="true">${n ? '<span class="flame big">🔥</span>' : '<span class="flame-off">🔥</span>'}</div>
      <div><strong>${n} ${n === 1 ? 'Tag' : 'Tage'} Streak</strong><p class="hint-small">${STREAK_TEXT[state](n)}</p>
      <p class="hint-small">🧊 Freezes: ${s.profile.freezes}</p></div>
    </section>
    <section class="card">
      <h2>🎯 Tagesquests</h2>
      <ul class="quests">${questRows()}</ul>
      <a href="#/rewards" class="link-more">Alle Quests und Erfolge →</a>
    </section>
    ${audioNote()}
    <div class="path">${pathHTML(content, s.progress)}</div>`;
}

function rewardsView() {
  const s = manager.state;
  const m = metrics(s);
  const defs = game.achievements;
  const unlocked = defs.filter((a) => s.achievements[a.id]);
  const sorted = [...defs].sort((a, b) => !!s.achievements[b.id] - !!s.achievements[a.id]);
  const cards = sorted
    .map((a) => {
      const got = s.achievements[a.id];
      const value = Math.min(a.target, metricValue(m, a.metric));
      return `<li class="badge ${got ? 'got' : 'locked'}">
        <div class="badge-icon" aria-hidden="true">${a.icon}</div>
        <div class="badge-title">${esc(a.title)}</div>
        <div class="badge-desc">${esc(a.desc)}</div>
        ${got ? `<div class="badge-state">✔ ${formatDate(got.unlockedAt).split(',')[0]}</div>` : `<div class="meter small" aria-hidden="true"><div style="width:${Math.round((value / a.target) * 100)}%"></div></div><div class="badge-state">${value}/${a.target} · +${a.reward} 🪙</div>`}
      </li>`;
    })
    .join('');
  return `
    <section class="card">
      <h2>🎯 Tagesquests</h2>
      <ul class="quests">${questRows()}</ul>
      <p class="hint-small">Alle 3 geschafft: +${game.quests.allDoneBonus} 🪙 Bonus. Morgen gibt es neue Quests.</p>
    </section>
    <section>
      <h2 class="section-title">🏆 Erfolge <small>${unlocked.length}/${defs.length}</small></h2>
      <ul class="badges">${cards}</ul>
    </section>`;
}

function shopView() {
  const s = manager.state;
  const now = Date.now();
  const hearts = currentHearts(s.profile, now);
  const items = game.shop.consumables
    .map((it) => {
      let owned = '';
      let disabled = s.profile.coins < it.price;
      if (it.id === 'streak-freeze') {
        owned = `Du hast: ${s.profile.freezes}/${it.max}`;
        disabled ||= s.profile.freezes >= it.max;
      } else {
        owned = `Herzen: ${hearts}/${MAX_HEARTS}`;
        disabled ||= hearts >= MAX_HEARTS;
      }
      return `<li class="shop-item">
        <div class="shop-icon" aria-hidden="true">${it.icon}</div>
        <div class="shop-body"><strong>${esc(it.title)}</strong><p class="hint-small">${esc(it.desc)}</p><p class="hint-small">${owned}</p></div>
        <button class="btn small" data-action="buy" data-id="${esc(it.id)}" ${disabled ? 'disabled' : ''} aria-label="${esc(it.title)} kaufen für ${it.price} Lei">${it.price} 🪙</button>
      </li>`;
    })
    .join('');
  return `
    <section class="card hero compact">
      <div class="hero-mascot">${mascotSVG('happy')}</div>
      <div><p class="speech">Du hast <strong>${s.profile.coins} 🪙 Lei</strong>.</p><p class="hint-small">Lei verdienst du mit Lektionen, perfekten Runden, Streaks, Quests und Erfolgen.</p></div>
    </section>
    <section class="card avatar-teaser">
      <a class="avatar-mini" href="#/avatar" aria-label="Avatar-Editor öffnen">${mascotSVG('happy')}</a>
      <div>
        <h2>👒 Outfits &amp; Avatar</h2>
        <p>Ia-Bluse, Căciulă, Mărțișor, Karpaten-Hintergrund und mehr: ${game.shop.items.length} Items für Brădut.</p>
        <p class="hint-small">Du besitzt ${s.inventory.owned.length - 1} von ${game.shop.items.length - 1}.</p>
        <a class="btn small" href="#/avatar">Avatar-Editor öffnen</a>
      </div>
    </section>
    <section class="card"><h2>🛒 Verbrauchsartikel</h2><ul class="shop-list">${items}</ul></section>`;
}

function avatarView() {
  const s = manager.state;
  return avatarEditorHTML({ game, inventory: s.inventory, coins: s.profile.coins, state: editor });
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
      <h2>Darstellung und Ton</h2>
      <label class="field">Farbschema
        <select data-action="theme">
          <option value="auto" ${s.settings.theme === 'auto' ? 'selected' : ''}>Automatisch (System)</option>
          <option value="light" ${s.settings.theme === 'light' ? 'selected' : ''}>Hell</option>
          <option value="dark" ${s.settings.theme === 'dark' ? 'selected' : ''}>Dunkel</option>
        </select>
      </label>
      <label class="check"><input type="checkbox" data-action="sound" ${s.settings.sound ? 'checked' : ''}> Soundeffekte</label>
    </section>
    <section class="card">
      <h2>🔊 Aussprache</h2>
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
  const views = { settings: settingsView, review: reviewEmptyView, rewards: rewardsView, shop: shopView, avatar: avatarView, home: homeView };
  setLook(lookOf(manager.state.inventory));
  root.innerHTML = shell((views[route] ?? homeView)());
  applyTheme();
  if (scrollToCurrent && route === 'home') {
    scrollToCurrent = false;
    root.querySelector('.station.current')?.scrollIntoView({ block: 'center' });
  }
}

// ---------- Lektionen ----------
function go(hash) {
  activeLesson?.destroy();
  activeLesson = null;
  if (location.hash === hash) {
    route = hash.replace(/^#\/?/, '').split('/')[0] || 'home';
    render();
  } else location.hash = hash;
}

async function startLesson(id) {
  const entry = content.lessonById.get(id);
  if (!entry || !isUnlocked(content, manager.state.progress, id)) {
    toast('Diese Lektion ist noch gesperrt.');
    return go('#/home');
  }
  await syncDaily();
  const now = Date.now();
  if (currentHearts(manager.state.profile, now) === 0) {
    const wait = Math.ceil(msToNextHeart(manager.state.profile, now) / 60000);
    go('#/home');
    const practice = await confirmDialog({
      title: 'Keine Herzen mehr 💔',
      text: `<p>Mit einer <strong>Übungsrunde</strong> (ab 60 %) verdienst du ein Herz zurück. Oder du kaufst Herzen im Shop, oder wartest ca. ${wait} Min.</p>`,
      okLabel: 'Übungsrunde',
      cancelLabel: 'Später',
    });
    if (practice) location.hash = '#/review';
    return;
  }
  const { lesson, unit } = entry;
  activeLesson?.destroy();
  activeLesson = runLesson({
    root,
    content,
    game,
    manager,
    audioInfo,
    lesson,
    title: lesson.test ? lesson.title : `${unit.title}: ${lesson.title}`,
    tip: lesson.test ? unit.tip : lesson.tip,
    spec: lesson.test ? { test: true, unitId: unit.id } : lesson,
    go,
    onRestart: () => {
      activeLesson = null;
      startLesson(id);
    },
  });
}

async function startReview() {
  await syncDaily();
  const ids = reviewCandidates(content, manager.state.words, Date.now(), 8);
  if (!ids.length) {
    render();
    return;
  }
  activeLesson?.destroy();
  activeLesson = runLesson({
    root,
    content,
    game,
    manager,
    audioInfo,
    isReview: true,
    title: 'Übungsrunde',
    spec: { words: ids },
    go,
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
  await syncDaily();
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
  await syncDaily();
  toast('Zurückgesetzt. Das Backup liegt in deinen Downloads.');
}

async function doBuy(id) {
  const item = game.shop.consumables.find((i) => i.id === id);
  if (!item) return;
  let result = { ok: false };
  let badges = [];
  await manager.update((d) => {
    const now = Date.now();
    result = buyConsumable(d, item, now);
    if (result.ok) badges = settle(d, game, now);
  });
  if (!result.ok) return toast(result.error);
  sound('coin');
  toast(`${item.icon} ${item.title} gekauft!`);
  for (const a of badges) {
    toast(`${a.icon} Erfolg: ${a.title} (+${a.reward} 🪙)`);
    sound('badge');
  }
}

/** Avatar-Aktionen: Item anprobieren/anziehen, kaufen, ausziehen. */
async function doAvatar(action, id) {
  const item = game.shop.items.find((i) => i.id === id);
  const s = manager.state;
  switch (action) {
    case 'avatar-slot':
      editor.slot = id;
      editor.previewId = null;
      return render();
    case 'avatar-cancel':
      editor.previewId = null;
      return render();
    case 'avatar-item': {
      if (!item) return;
      if (!owns(s.inventory, item.id)) {
        editor.previewId = item.id; // erst anprobieren, dann kaufen
        return render();
      }
      editor.previewId = null;
      const worn = lookOf(s.inventory)[item.slot] === item.id;
      let badges = [];
      await manager.update((d) => {
        if (worn && item.slot !== 'fur') unequipSlot(d, item.slot);
        else equipItem(d, item);
        badges = settle(d, game, Date.now());
      });
      announceBadges(badges);
      return;
    }
    case 'avatar-none':
      editor.previewId = null;
      await manager.update((d) => void unequipSlot(d, id));
      return;
    case 'avatar-buy': {
      if (!item) return;
      let result = { ok: false };
      let badges = [];
      await manager.update((d) => {
        const now = Date.now();
        result = buyAndEquip(d, item);
        if (result.ok) badges = settle(d, game, now);
      });
      if (!result.ok) return toast(result.error);
      editor.previewId = null;
      sound('coin');
      toast(`${item.icon} ${item.title} gekauft und angezogen!`);
      announceBadges(badges);
      render();
    }
  }
}

function announceBadges(badges) {
  for (const a of badges) {
    toast(`${a.icon} Erfolg: ${a.title} (+${a.reward} 🪙)`);
    sound('badge');
  }
}

root.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.tagName === 'INPUT' || el.tagName === 'SELECT') return;
  try {
    if (el.dataset.action.startsWith('avatar-')) return await doAvatar(el.dataset.action, el.dataset.id);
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
      case 'buy':
        await doBuy(el.dataset.id);
        break;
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
    else if (t.matches('[data-action="sound"]')) {
      await manager.update((s) => void (s.settings.sound = t.checked));
      sound('correct');
    } else if (t.matches('[data-action="autoAudio"]')) await manager.update((s) => void (s.settings.autoAudio = t.checked));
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

/** Zählt die Herz-Uhr herunter; schreibt nachgewachsene Herzen in den Spielstand. */
function startTicker() {
  setInterval(() => {
    if (activeLesson || !manager?.state) return;
    const now = Date.now();
    const hearts = currentHearts(manager.state.profile, now);
    if (hearts !== renderedHearts) {
      syncDaily();
      return;
    }
    const el = document.querySelector('[data-heart-timer]');
    if (el) el.textContent = mmss(msToNextHeart(manager.state.profile, now));
  }, 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !activeLesson) syncDaily();
  });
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
    [content, game] = await Promise.all([loadContent(), loadGameData()]);
  } catch (err) {
    console.error(err);
    showFatal('Lerninhalte konnten nicht geladen werden', 'Bist du offline? Beim ersten Start wird eine Internetverbindung benötigt. Dein Fortschritt ist sicher.');
    return;
  }
  [audioInfo, persisted] = await Promise.all([detectAudio().catch(() => audioInfo), manager.requestPersistence()]);
  await syncDaily();
  setLook(lookOf(manager.state.inventory));
  manager.onChange(() => {
    setLook(lookOf(manager.state.inventory)); // auch während einer Lektion aktuell halten
    render();
  });

  const router = createRouter(['home', 'review', 'rewards', 'shop', 'avatar', 'settings', 'lesson'], (name, param) => {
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
  startTicker();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Service Worker:', e.message));
  }
}

start();
