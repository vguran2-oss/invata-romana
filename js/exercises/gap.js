// Lückentext (Artikelendungen, Konjugation …): Auswahl oder Tippen. Sonderzeichen zählen hier als Grammatik.
import { checkAnswer } from '../answer-check.js';
import { h, textInput, specialChars } from './dom.js';

export function mount(el, ex, api) {
  const [before, after] = ex.ro.split('___');
  let selected = null;
  const blank = h('span', { class: 'blank', lang: 'ro' }, '     ');
  const sentence = h('p', { class: 'gap-sentence', lang: 'ro' }, before, blank, after);
  el.append(h('div', { class: 'prompt' }, h('p', { class: 'instruction' }, 'Ergänze die Lücke'), sentence, h('p', { class: 'hint-small', lang: 'de' }, ex.de)));

  let input = null;
  let buttons = [];
  if (ex.options) {
    buttons = ex.options.map((opt, i) =>
      h('button', {
        type: 'button',
        class: 'option',
        role: 'radio',
        'aria-checked': 'false',
        lang: 'ro',
        onClick: () => {
          if (el.dataset.locked) return;
          selected = opt;
          blank.textContent = opt;
          buttons.forEach((b, j) => {
            b.classList.toggle('selected', j === i);
            b.setAttribute('aria-checked', j === i ? 'true' : 'false');
          });
          api.ready(true);
        },
      }, h('span', { class: 'key', 'aria-hidden': 'true' }, String(i + 1)), h('span', { class: 'label' }, opt)),
    );
    el.append(h('div', { class: 'options', role: 'radiogroup', 'aria-label': 'Antworten' }, buttons));
  } else {
    input = textInput(api, { lang: 'ro', placeholder: 'Fehlendes Wort …' });
    input.addEventListener('input', () => (blank.textContent = input.value || '     '));
    el.append(input, specialChars(input));
    setTimeout(() => input.focus(), 50);
  }

  return {
    check() {
      el.dataset.locked = '1';
      buttons.forEach((b) => (b.disabled = true));
      if (input) input.disabled = true;
      const value = input ? input.value : selected;
      const res = checkAnswer(value, ex.answer, { lang: 'ro', strict: ex.strict });
      buttons.forEach((b, i) => {
        if (ex.answer.includes(ex.options[i])) b.classList.add('correct');
        else if (ex.options[i] === selected) b.classList.add('wrong');
      });
      if (input) input.classList.add(res.result === 'wrong' ? 'wrong' : 'correct');
      blank.classList.add(res.result === 'wrong' ? 'wrong' : 'correct');
      return res;
    },
  };
}
