// Lektions-Ansicht: Tipp-Karte → Aufgaben → Ergebnis. Nach JEDER Antwort wird sofort gespeichert.
import { h } from '../exercises/dom.js';
import { exerciseTypes } from '../exercises/index.js';
import { buildExercises } from '../exercise-builder.js';
import { LessonSession } from '../session.js';
import { applyAnswer, PASS_SCORE } from '../learning.js';
import { onAnswer, finishLesson } from '../gamification/engine.js';
import { currentHearts, msToNextHeart } from '../gamification/hearts.js';
import { playSound } from '../gamification/sounds.js';
import { confetti } from '../gamification/confetti.js';
import { speak as ttsSpeak, stopSpeaking } from '../audio.js';
import { confirmDialog, celebrateDialog, mascotSVG, toast } from '../ui.js';

const PRAISE = ['Richtig! 🎉', 'Super! ⭐', 'Perfekt! 💪', 'Stark! 🔥', 'Genau! ✅'];
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function mascotEl(mood, cls = 'tip-mascot') {
  const el = h('div', { class: cls });
  el.innerHTML = mascotSVG(mood); // eigenes, statisches SVG
  return el;
}

/**
 * @param o.spec    { words, sentences, gaps, quiz } | { test:true, unitId }
 * @param o.lesson  Lektions-Objekt (null bei Wiederholung/Übungsrunde)
 * @param o.game    Spieldaten (Erfolge, Quests, Shop)
 * @param o.go      go(hash) verlässt die Lektion und navigiert
 */
export function runLesson({ root, content, game, spec, lesson = null, title, tip = null, manager, audioInfo, isReview = false, go, onRestart }) {
  const settings = () => manager.state.settings;
  const sound = (name) => playSound(name, settings().sound);
  const exercises = buildExercises(content, spec, {
    audio: audioInfo.roVoice,
    speech: audioInfo.stt && settings().speaking,
    max: 22,
  });
  const session = new LessonSession(exercises);
  const sessionWords = new Map();
  let controller = null;
  let phase = 'intro'; // intro | answering | feedback | result
  let busy = false;
  let destroyed = false;
  let heartsOut = false;

  const api = {
    audio: audioInfo,
    ready: (v) => {
      if (phase === 'answering') primary.disabled = !v;
    },
    speak: (text, { auto = false, slow = false } = {}) => {
      if (!audioInfo.tts) return;
      if (auto && !settings().autoAudio) return;
      ttsSpeak(text, { rate: slow ? 0.55 : settings().ttsRate });
    },
    submit: () => primary.click(),
  };

  // ---------- Grundgerüst ----------
  const bar = h('div', { class: 'bar' });
  const closeBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Lektion beenden', onClick: quit }, '✕');
  const comboEl = h('div', { class: 'combo-badge', 'aria-live': 'polite' });
  const heartsEl = h('div', { class: 'hearts' });
  const body = h('main', { class: 'lesson-body', id: 'main', tabindex: '-1' });
  const feedback = h('div', { class: 'feedback', 'aria-live': 'assertive' });
  const primary = h('button', { type: 'button', class: 'btn', onClick: onPrimary }, 'Los geht’s');
  const foot = h('footer', { class: 'lesson-foot' }, feedback, primary);
  const shell = h(
    'div',
    { class: 'lesson' },
    h('header', { class: 'lesson-top' },
      closeBtn,
      h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Fortschritt in der Lektion' }, bar),
      comboEl,
      heartsEl),
    body,
    foot,
  );
  root.replaceChildren(shell);

  function drawHearts(lost = false) {
    if (isReview) {
      heartsEl.textContent = '❤️ ∞';
      heartsEl.setAttribute('aria-label', 'Übungsrunde: Fehler kosten keine Herzen');
      return;
    }
    const n = currentHearts(manager.state.profile, Date.now());
    heartsEl.textContent = `❤️ ${n}`;
    heartsEl.setAttribute('aria-label', `${n} Herzen übrig`);
    if (lost) {
      heartsEl.classList.remove('shake');
      void heartsEl.offsetWidth;
      heartsEl.classList.add('shake');
    }
  }
  function drawCombo() {
    if (session.combo >= 2) {
      comboEl.textContent = `🔥 ${session.combo}`;
      comboEl.classList.remove('pop');
      void comboEl.offsetWidth;
      comboEl.classList.add('pop', 'on');
    } else comboEl.classList.remove('on');
  }
  drawHearts();

  const onEnter = (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    const t = e.target;
    if (t === document.body || t instanceof HTMLInputElement) {
      e.preventDefault();
      if (!primary.disabled) primary.click();
    }
  };
  document.addEventListener('keydown', onEnter);

  function setProgress() {
    const pct = Math.round(session.progress * 100);
    bar.style.width = pct + '%';
    bar.parentElement.setAttribute('aria-valuenow', pct);
  }

  function clearBody() {
    controller?.destroy?.();
    controller = null;
    body.replaceChildren();
    delete body.dataset.locked;
  }

  // ---------- Phasen ----------
  function showIntro() {
    phase = 'intro';
    clearBody();
    setProgress();
    const tipEl = h('div', { class: 'tip-html' });
    if (tip) tipEl.innerHTML = tip.html; // Inhalte stammen aus unseren eigenen JSON-Dateien
    body.append(
      h('div', { class: 'tip-card' },
        mascotEl('happy'),
        h('h1', {}, title),
        tip ? h('h2', {}, tip.title) : null,
        tip ? tipEl : h('p', {}, isReview ? 'Übungsrunde: Hier kosten Fehler keine Herzen. Schaffst du mindestens 60 %, bekommst du sogar ein Herz zurück. 💗' : ''),
      ),
    );
    primary.textContent = 'Los geht’s';
    primary.disabled = false;
    feedback.className = 'feedback';
    feedback.replaceChildren();
    primary.focus();
  }

  function showExercise() {
    const ex = session.current();
    phase = 'answering';
    clearBody();
    setProgress();
    feedback.className = 'feedback';
    feedback.replaceChildren();
    primary.textContent = 'Prüfen';
    primary.disabled = true;
    primary.className = 'btn';
    controller = exerciseTypes[ex.type].mount(body, ex, api);
    body.focus({ preventScroll: true });
  }

  async function check() {
    if (busy) return;
    busy = true;
    try {
      const ex = session.current();
      const out = controller.check();
      phase = 'feedback';
      const ok = out.result !== 'wrong';
      const { retry } = session.answer(out.skipped ? 'correct' : out.result);
      showFeedback(out, ok, retry);
      setProgress();
      drawCombo();
      sound(out.result === 'correct' ? 'correct' : out.result === 'almost' ? 'almost' : 'wrong');
      if (out.skipped) return;
      let g = null;
      await manager.update((d) => {
        const now = Date.now();
        applyAnswer(d, ex, out, { now, sessionWords, topicOf: (id) => content.words.get(id)?.topic });
        g = onAnswer(d, { ok, isReview, now }, game);
      });
      if (g.lostHeart) {
        drawHearts(true);
        setTimeout(() => sound('heart'), 250);
        if (g.hearts === 0 && !session.done) heartsOut = true;
      }
      for (const q of g.questsCompleted) {
        toast(`🎯 Quest geschafft: ${q.text} (+${q.reward} 🪙)`);
        sound('coin');
      }
      if (g.allQuestsDone) toast(`🏆 Alle Tagesquests geschafft! +${game.quests.allDoneBonus} 🪙`);
      if (heartsOut) primary.textContent = 'Weiter';
    } catch (err) {
      console.error(err);
      toast('Speichern fehlgeschlagen: ' + err.message);
    } finally {
      busy = false;
    }
  }

  function showFeedback(out, ok, retry) {
    const kind = out.result === 'correct' ? 'fb-correct' : out.result === 'almost' ? 'fb-almost' : 'fb-wrong';
    feedback.className = 'feedback ' + kind;
    const text = [];
    if (out.result === 'correct') text.push(h('strong', {}, PRAISE[Math.floor(Math.random() * PRAISE.length)]));
    else if (out.result === 'almost') text.push(h('strong', {}, 'Fast richtig! 👍'), out.hint ? h('span', {}, out.hint) : null);
    else {
      text.push(h('strong', {}, 'Nicht ganz.'));
      if (out.expected) text.push(h('span', {}, 'Richtig: ', h('b', { lang: 'ro' }, out.expected)));
      if (out.hint) text.push(h('span', {}, out.hint));
      if (retry) text.push(h('span', { class: 'retry-note' }, 'Die Aufgabe kommt gleich noch einmal.'));
    }
    if (out.detail) text.push(h('span', { class: 'detail' }, out.detail));
    if (session.combo >= 3 && ok) text.push(h('span', { class: 'combo' }, `🔥 ${session.combo} in Folge`));
    const mood = out.result === 'wrong' ? 'sad' : out.result === 'correct' && session.combo >= 3 ? 'cheer' : 'happy';
    feedback.replaceChildren(mascotEl(mood, 'fb-mascot'), h('div', { class: 'fb-text' }, text.filter(Boolean)));
    primary.textContent = session.done ? 'Fertig' : 'Weiter';
    primary.className = 'btn ' + (ok ? 'success' : 'danger');
    primary.disabled = false;
    primary.focus();
  }

  const stat = (icon, value, label) =>
    h('div', { class: 'stat' }, h('div', { class: 'stat-icon', 'aria-hidden': 'true' }, icon), h('div', { class: 'stat-value' }, value), h('div', { class: 'stat-label' }, label));

  function resetFoot() {
    feedback.className = 'feedback';
    feedback.replaceChildren();
    foot.querySelectorAll('.extra-btn').forEach((b) => b.remove());
  }

  function addFootButton(label, cls, onClick) {
    const b = h('button', { type: 'button', class: `btn ${cls} extra-btn`, onClick }, label);
    foot.insertBefore(b, primary);
    return b;
  }

  async function finish() {
    phase = 'result';
    clearBody();
    const summary = session.summary();
    let res = { xp: 0, coins: 0, passed: true, levelUp: null, streak: { current: 0, increased: false }, quests: [], achievements: [], heartGained: false, allQuestsDone: false };
    try {
      await manager.update((d) => {
        res = finishLesson(d, { lesson, isReview, score: summary.score, seconds: summary.seconds, bestCombo: session.bestCombo, now: Date.now() }, game);
      });
    } catch (err) {
      console.error(err);
      toast('Speichern fehlgeschlagen: ' + err.message);
    }
    setProgress();
    drawHearts();
    const pct = Math.round(summary.score * 100);
    const failedTest = !res.passed;
    const weakWords = [...new Set(summary.weakExercises.flatMap((e) => e.wordIds))].map((id) => content.words.get(id)).filter(Boolean);
    const extras = [];
    if (res.streak.increased) extras.push(h('li', {}, `🔥 Streak: ${res.streak.current} ${res.streak.current === 1 ? 'Tag' : 'Tage'} in Folge`));
    if (res.streak.freezesUsed) extras.push(h('li', {}, `🧊 Ein Streak-Freeze hat deinen Streak gerettet (${res.streak.freezesUsed}×).`));
    if (res.streak.milestoneCoins) extras.push(h('li', {}, `🎉 Streak-Bonus: +${res.streak.milestoneCoins} 🪙`));
    if (res.heartGained) extras.push(h('li', {}, '💗 Übungsrunde geschafft: +1 Herz'));
    for (const q of res.quests) extras.push(h('li', {}, `🎯 Quest: ${q.text} (+${q.reward} 🪙)`));
    if (res.allQuestsDone) extras.push(h('li', {}, `🏆 Alle Tagesquests geschafft! +${game.quests.allDoneBonus} 🪙`));
    for (const a of res.achievements) extras.push(h('li', {}, `${a.icon} Erfolg: ${a.title} (+${a.reward} 🪙)`));

    body.append(
      h('div', { class: 'result' },
        mascotEl(failedTest ? 'sad' : pct >= 90 ? 'cheer' : 'happy'),
        h('h1', {}, failedTest ? 'Fast geschafft!' : isReview ? 'Übungsrunde geschafft!' : 'Lektion geschafft! 🎉'),
        failedTest ? h('p', {}, `Für den Test brauchst du mindestens ${Math.round(PASS_SCORE * 100)} %. Übe die Lektionen noch einmal und versuche es erneut.`) : null,
        h('div', { class: 'stats-grid' },
          stat('🎯', `${pct} %`, 'Treffer beim 1. Versuch'),
          stat('✨', `+${res.xp}`, 'XP'),
          stat('🪙', `+${res.coins}`, 'Lei'),
          stat('🔥', String(summary.bestCombo), 'Beste Serie'),
        ),
        h('p', { class: 'hint-small' }, `⏱️ ${fmtTime(summary.seconds)}`),
        extras.length ? h('ul', { class: 'rewards-list' }, extras) : null,
        weakWords.length
          ? h('div', { class: 'card weak' }, h('h2', {}, 'Das üben wir bald nochmal'), h('ul', {}, weakWords.map((w) => h('li', {}, h('b', { lang: 'ro' }, w.ro), ' – ', w.de[0]))))
          : h('p', { class: 'ok' }, 'Keine Fehler bei den Wörtern. Stark!'),
      ),
    );
    resetFoot();
    primary.textContent = 'Weiter';
    primary.className = 'btn';
    primary.disabled = false;
    if (failedTest || summary.score < 0.5) addFootButton('Nochmal versuchen', 'secondary', () => { destroy(); onRestart(); });
    primary.focus();

    if (res.passed) {
      sound('complete');
      confetti({ count: summary.score === 1 ? 240 : 130 });
    }
    if (res.coins) setTimeout(() => sound('coin'), 500);
    if (res.achievements.length) setTimeout(() => sound('badge'), 900);
    if (res.levelUp) {
      setTimeout(() => {
        sound('levelup');
        confetti({ count: 260, duration: 3000 });
        celebrateDialog({
          title: `Level ${res.levelUp.to}! 🎉`,
          html: `<p class="levelup-num" aria-hidden="true">${res.levelUp.to}</p><p>Du bist ein Level aufgestiegen und bekommst <strong>+${10 * (res.levelUp.to - res.levelUp.from)} 🪙</strong>. Weiter so!</p>`,
        });
      }, 900);
    }
  }

  function outOfHearts() {
    phase = 'result';
    clearBody();
    resetFoot();
    const wait = Math.ceil(msToNextHeart(manager.state.profile, Date.now()) / 60000);
    body.append(
      h('div', { class: 'result' },
        mascotEl('sad'),
        h('h1', {}, 'Keine Herzen mehr 💔'),
        h('p', {}, 'Das passiert jedem Lernenden! Deine Antworten sind trotzdem gespeichert und helfen dir beim Wiederholen.'),
        h('div', { class: 'card' },
          h('p', {}, h('strong', {}, 'So kommst du weiter:')),
          h('ul', { class: 'rewards-list' },
            h('li', {}, '🔁 Übungsrunde machen: ab 60 % bekommst du ein Herz zurück'),
            h('li', {}, '🛒 Herzen im Shop kaufen'),
            h('li', {}, `⏳ Warten: in ca. ${wait} Min. kommt ein Herz zurück`),
          ),
        ),
      ),
    );
    sound('heart');
    primary.textContent = 'Übungsrunde starten';
    primary.className = 'btn';
    primary.disabled = false;
    addFootButton('Zum Shop 🛒', 'secondary', () => { destroy(); go('#/shop'); });
    addFootButton('Später', 'secondary', () => { destroy(); go('#/home'); });
    primary.focus();
  }

  function onPrimary() {
    if (phase === 'intro') return showExercise();
    if (phase === 'answering') return check();
    if (phase === 'feedback') {
      if (heartsOut) return outOfHearts();
      return session.done ? finish() : showExercise();
    }
    if (phase === 'result') {
      destroy();
      go(heartsOut ? '#/review' : '#/home');
    }
  }

  async function quit() {
    if (phase === 'result') {
      destroy();
      return go('#/home');
    }
    const ok = await confirmDialog({
      title: 'Lektion beenden?',
      text: '<p>Deine bisherigen Antworten sind schon gespeichert. Den Abschluss der Lektion bekommst du aber nur, wenn du sie fertig machst.</p>',
      okLabel: 'Beenden',
      cancelLabel: 'Weiter lernen',
      danger: true,
    });
    if (ok) {
      destroy();
      go('#/home');
    }
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    controller?.destroy?.();
    document.removeEventListener('keydown', onEnter);
    stopSpeaking();
  }

  if (tip || isReview) showIntro();
  else showExercise();

  return { destroy };
}
