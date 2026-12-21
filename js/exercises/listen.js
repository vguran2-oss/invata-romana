// Hören und schreiben: Audio abspielen, das Gehörte auf Rumänisch tippen.
import { checkAnswer } from '../answer-check.js';
import { h, speakerButton, textInput, specialChars } from './dom.js';

export function mount(el, ex, api) {
  const input = textInput(api, { lang: 'ro', placeholder: 'Was hörst du?' });
  el.append(
    h(
      'div',
      { class: 'prompt' },
      h('p', { class: 'instruction' }, 'Höre zu und schreibe auf Rumänisch'),
      h('div', { class: 'listen-row' }, speakerButton(ex.speak, api, { label: 'Wort anhören' }), speakerButton(ex.speak, api, { slow: true })),
    ),
    input,
    specialChars(input),
  );
  api.speak(ex.speak, { auto: true });
  setTimeout(() => input.focus(), 50);

  return {
    check() {
      input.disabled = true;
      const res = checkAnswer(input.value, ex.accepted, { lang: 'ro' });
      input.classList.add(res.result === 'wrong' ? 'wrong' : 'correct');
      return { ...res, detail: `Bedeutung: ${ex.hint}` };
    },
  };
}
