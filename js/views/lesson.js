// Lektions-Ansicht: Tipp-Karte → Aufgaben → Ergebnis. Nach JEDER Antwort wird sofort gespeichert.
import { h } from '../exercises/dom.js';
import { exerciseTypes } from '../exercises/index.js';
import { buildExercises } from '../exercise-builder.js';
import { LessonSession } from '../session.js';
import { applyAnswer, completeLesson, completeReview, PASS_SCORE } from '../learning.js';
import { speak as ttsSpeak, stopSpeaking } from '../audio.js';
import { confirmDialog, mascotSVG, toast } from '../ui.js';

const PRAISE = ['Richtig! 🎉', 'Super! ⭐', 'Perfekt! 💪', 'Stark! 🔥', 'Genau! ✅'];
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function mascotEl(mood) {
  const el = h('div', { class: 'tip-mascot' });
  el.innerHTML = mascotSVG(mood); // eigenes, statisches SVG
  return el;
}

/**
 * @param o.spec    { words, sentences, gaps, quiz } | { test:true, unitId }
 * @param o.lesson  Lektions-Objekt (null bei Wiederholung)
 */
export function runLesson({ root, content, spec, lesson = null, title, tip = null, manager, audioInfo, isReview = false, onExit, onRestart }) {
  const settings = () => manager.state.settings;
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
  const body = h('main', { class: 'lesson-body', id: 'main', tabindex: '-1' });
  const feedback = h('div', { class: 'feedback', 'aria-live': 'assertive' });
  const primary = h('button', { type: 'button', class: 'btn', onClick: onPrimary }, 'Los geht’s');
  const foot = h('footer', { class: 'lesson-foot' }, feedback, primary);
  const shell = h(
    'div',
    { class: 'lesson' },
    h('header', { class: 'lesson-top' }, closeBtn, h('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Fortschritt in der Lektion' }, bar)),
    body,
    foot,
  );
  root.replaceChildren(shell);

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
    body.removeAttribute('data-locked');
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
        tip ? tipEl : h('p', {}, 'Wir wiederholen Wörter, die du bald vergessen würdest.'),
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
    const type = exerciseTypes[ex.type];
    controller = type.mount(body, ex, api);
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
      if (!out.skipped) {
        await manager.update((d) =>
          applyAnswer(d, ex, out, { now: Date.now(), sessionWords, topicOf: (id) => content.words.get(id)?.topic }),
        );
      }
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
    const lines = [];
    if (out.result === 'correct') lines.push(h('strong', {}, PRAISE[Math.floor(Math.random() * PRAISE.length)]));
    else if (out.result === 'almost') lines.push(h('strong', {}, 'Fast richtig! 👍'), out.hint ? h('span', {}, out.hint) : null);
    else {
      lines.push(h('strong', {}, 'Nicht ganz.'));
      if (out.expected) lines.push(h('span', {}, 'Richtig: ', h('b', { lang: 'ro' }, out.expected)));
      if (out.hint) lines.push(h('span', {}, out.hint));
      if (retry) lines.push(h('span', { class: 'retry-note' }, 'Die Aufgabe kommt gleich noch einmal.'));
    }
    if (out.detail) lines.push(h('span', { class: 'detail' }, out.detail));
    if (session.combo >= 3 && ok) lines.push(h('span', { class: 'combo' }, `🔥 ${session.combo} in Folge`));
    feedback.replaceChildren(...lines.filter(Boolean).flatMap((l) => [l]));
    primary.textContent = session.done ? 'Fertig' : 'Weiter';
    primary.className = 'btn ' + (ok ? 'success' : 'danger');
    primary.disabled = false;
    primary.focus();
  }

  async function finish() {
    phase = 'result';
    clearBody();
    const summary = session.summary();
    let res = { xp: 0, passed: true };
    try {
      await manager.update((d) => {
        const args = { score: summary.score, seconds: summary.seconds, now: Date.now() };
        res = isReview ? completeReview(d, args) : completeLesson(d, lesson, args);
      });
    } catch (err) {
      console.error(err);
      toast('Speichern fehlgeschlagen: ' + err.message);
    }
    setProgress();
    const pct = Math.round(summary.score * 100);
    const failedTest = !res.passed;
    const weakWords = [...new Set(summary.weakExercises.flatMap((e) => e.wordIds))]
      .map((id) => content.words.get(id))
      .filter(Boolean);
    body.append(
      h('div', { class: 'result' },
        mascotEl(failedTest ? 'sad' : 'happy'),
        h('h1', {}, failedTest ? 'Fast geschafft!' : isReview ? 'Wiederholung geschafft!' : 'Lektion geschafft! 🎉'),
        failedTest ? h('p', {}, `Für den Test brauchst du mindestens ${Math.round(PASS_SCORE * 100)} %. Übe die Lektionen noch einmal und versuche es erneut.`) : null,
        h('div', { class: 'stats-grid' },
          stat('🎯', `${pct} %`, 'Treffer beim 1. Versuch'),
          stat('✨', `+${res.xp}`, 'XP'),
          stat('⏱️', fmtTime(summary.seconds), 'Zeit'),
          stat('🔥', String(summary.bestCombo), 'Beste Serie'),
        ),
        weakWords.length
          ? h('div', { class: 'card weak' },
              h('h2', {}, 'Das üben wir bald nochmal'),
              h('ul', {}, weakWords.map((w) => h('li', {}, h('b', { lang: 'ro' }, w.ro), ' – ', w.de[0]))))
          : h('p', { class: 'ok' }, 'Keine Fehler bei den Wörtern. Stark!'),
      ),
    );
    feedback.className = 'feedback';
    feedback.replaceChildren();
    primary.textContent = 'Weiter';
    primary.className = 'btn';
    primary.disabled = false;
    if (failedTest || summary.score < 0.5) {
      const again = h('button', { type: 'button', class: 'btn secondary', onClick: () => { destroy(); onRestart(); } }, 'Nochmal versuchen');
      foot.insertBefore(again, primary);
    }
    primary.focus();
  }

  const stat = (icon, value, label) =>
    h('div', { class: 'stat' }, h('div', { class: 'stat-icon', 'aria-hidden': 'true' }, icon), h('div', { class: 'stat-value' }, value), h('div', { class: 'stat-label' }, label));

  function onPrimary() {
    if (phase === 'intro') return showExercise();
    if (phase === 'answering') return check();
    if (phase === 'feedback') return session.done ? finish() : showExercise();
    if (phase === 'result') {
      destroy();
      onExit();
    }
  }

  async function quit() {
    if (phase === 'result') {
      destroy();
      return onExit();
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
      onExit();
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
