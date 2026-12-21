// Übersetzen (Freitext) DE → RO oder RO → DE.
import { checkAnswer } from '../answer-check.js';
import { h, promptBlock, textInput, specialChars } from './dom.js';

export function mount(el, ex, api) {
  const toRo = ex.answerLang === 'ro';
  const input = textInput(api, { lang: toRo ? 'ro' : 'de', placeholder: toRo ? 'Auf Rumänisch schreiben …' : 'Auf Deutsch schreiben …' });
  el.append(promptBlock(ex, api, { instruction: toRo ? 'Übersetze ins Rumänische' : 'Übersetze ins Deutsche' }), input);
  if (toRo) el.append(specialChars(input));
  if (ex.speak) api.speak(ex.speak, { auto: true });
  setTimeout(() => input.focus(), 50);

  return {
    check() {
      input.disabled = true;
      const res = checkAnswer(input.value, ex.accepted, { lang: ex.answerLang, strict: ex.strict });
      input.classList.add(res.result === 'wrong' ? 'wrong' : 'correct');
      return res;
    },
  };
}
