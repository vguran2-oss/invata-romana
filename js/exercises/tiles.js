// Sätze aus Wort-Bausteinen in die richtige Reihenfolge bringen.
import { checkTiles } from '../answer-check.js';
import { h, promptBlock } from './dom.js';

export function mount(el, ex, api) {
  const chosen = []; // Indizes der gewählten Bausteine in Reihenfolge
  const answerRow = h('div', { class: 'tile-answer', role: 'list', 'aria-label': 'Dein Satz' });
  const bank = h('div', { class: 'tile-bank', role: 'list', 'aria-label': 'Verfügbare Wörter' });
  const lang = ex.answerLang === 'ro' ? 'ro' : 'de';

  const bankBtns = ex.tiles.map((t, i) =>
    h('button', { type: 'button', class: 'tile', lang, onClick: () => add(i) }, t),
  );
  bankBtns.forEach((b) => bank.append(b));

  function add(i) {
    if (el.dataset.locked || chosen.includes(i)) return;
    chosen.push(i);
    redraw();
  }
  function remove(i) {
    if (el.dataset.locked) return;
    chosen.splice(chosen.indexOf(i), 1);
    redraw();
  }
  function redraw() {
    answerRow.replaceChildren(
      ...chosen.map((i) => h('button', { type: 'button', class: 'tile in-answer', lang, onClick: () => remove(i), 'aria-label': `${ex.tiles[i]}, entfernen` }, ex.tiles[i])),
    );
    bankBtns.forEach((b, i) => {
      b.disabled = chosen.includes(i);
      b.classList.toggle('used', chosen.includes(i));
    });
    api.ready(chosen.length > 0);
  }

  el.append(
    promptBlock(ex, api, { instruction: ex.answerLang === 'ro' ? 'Übersetze ins Rumänische' : 'Übersetze ins Deutsche' }),
    answerRow,
    bank,
  );
  if (ex.speak) api.speak(ex.speak, { auto: true });

  return {
    check() {
      el.dataset.locked = '1';
      bankBtns.forEach((b) => (b.disabled = true));
      answerRow.querySelectorAll('button').forEach((b) => (b.disabled = true));
      const res = checkTiles(chosen.map((i) => ex.tiles[i]), ex.accepted);
      answerRow.classList.add(res.result === 'wrong' ? 'wrong' : 'correct');
      return res;
    },
  };
}
