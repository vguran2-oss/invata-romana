// Multiple Choice (mit Emoji/Bild), auch für Quizfragen. Tasten 1–4 wählen eine Option.
import { h, promptBlock } from './dom.js';

export function mount(el, ex, api) {
  let selected = null;
  const isQuiz = ex.dir === 'quiz';
  const buttons = ex.options.map((opt, i) =>
    h(
      'button',
      {
        type: 'button',
        class: 'option',
        role: 'radio',
        'aria-checked': 'false',
        lang: ex.dir === 'de-ro' ? 'ro' : undefined,
        onClick: () => select(i),
      },
      h('span', { class: 'key', 'aria-hidden': 'true' }, String(i + 1)),
      h('span', { class: 'label' }, opt),
    ),
  );

  function select(i) {
    if (el.dataset.locked) return;
    selected = i;
    buttons.forEach((b, j) => {
      b.classList.toggle('selected', j === i);
      b.setAttribute('aria-checked', j === i ? 'true' : 'false');
    });
    api.ready(true);
    if (ex.dir === 'de-ro') api.speak(ex.options[i], { auto: true });
  }

  const instruction = isQuiz ? 'Wähle die richtige Antwort' : ex.dir === 'ro-de' ? 'Was bedeutet das?' : 'Wie heißt das auf Rumänisch?';
  el.append(
    isQuiz ? h('div', { class: 'prompt' }, h('p', { class: 'instruction' }, 'Kurze Frage'), h('p', { class: 'prompt-text quiz' }, ex.prompt)) : promptBlock(ex, api, { instruction }),
    h('div', { class: 'options', role: 'radiogroup', 'aria-label': 'Antworten' }, buttons),
  );
  if (ex.speak) api.speak(ex.speak, { auto: true });

  const onKey = (e) => {
    const n = Number(e.key);
    if (n >= 1 && n <= buttons.length && !(e.target instanceof HTMLInputElement)) select(n - 1);
  };
  document.addEventListener('keydown', onKey);

  return {
    check() {
      el.dataset.locked = '1';
      const answer = ex.answer;
      const ok = selected !== null && ex.options[selected] === answer;
      buttons.forEach((b, i) => {
        b.disabled = true;
        if (ex.options[i] === answer) b.classList.add('correct');
        else if (i === selected) b.classList.add('wrong');
      });
      return { result: ok ? 'correct' : 'wrong', expected: answer, detail: ex.explain || '' };
    },
    destroy() {
      document.removeEventListener('keydown', onKey);
    },
  };
}
