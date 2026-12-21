// Sprechen (optional, nur mit Web Speech Recognition und eingeschalteter Einstellung).
import { checkAnswer } from '../answer-check.js';
import { recognize } from '../audio.js';
import { h, speakerButton } from './dom.js';

export function mount(el, ex, api) {
  let transcripts = null;
  let skipped = false;
  const status = h('p', { class: 'hint-small', role: 'status' }, 'Tippe auf das Mikrofon und sprich das Wort.');
  const mic = h('button', {
    type: 'button',
    class: 'btn mic',
    onClick: () => {
      mic.disabled = true;
      status.textContent = 'Ich höre zu …';
      recognize({
        onResult: (list) => {
          transcripts = list;
          status.textContent = `Verstanden: „${list[0]}“`;
          api.ready(true);
        },
        onError: (msg) => (status.textContent = msg),
        onEnd: () => (mic.disabled = false),
      });
    },
  }, '🎤 Sprechen');
  const skip = h('button', {
    type: 'button',
    class: 'btn secondary',
    onClick: () => {
      skipped = true;
      transcripts = [''];
      api.ready(true);
      api.submit();
    },
  }, 'Überspringen (ohne Mikrofon)');

  el.append(
    h('div', { class: 'prompt' },
      h('p', { class: 'instruction' }, 'Sprich nach'),
      h('div', { class: 'prompt-row' }, speakerButton(ex.ro, api), h('span', { class: 'prompt-text', lang: 'ro' }, ex.ro)),
      h('p', { class: 'hint-small' }, ex.hint)),
    mic, status, skip,
  );

  return {
    check() {
      if (skipped) return { result: 'correct', skipped: true, detail: 'Übersprungen – zählt nicht für deinen Lernstand.' };
      const best = (transcripts ?? []).map((t) => checkAnswer(t, ex.accepted, { lang: 'ro' }));
      const hit = best.find((r) => r.result === 'correct') ?? best.find((r) => r.result === 'almost') ?? best[0] ?? { result: 'wrong', expected: ex.ro, hint: '' };
      return hit;
    },
  };
}
