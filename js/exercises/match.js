// Paare zuordnen: erst ein rumänisches Wort, dann die passende Übersetzung antippen.
import { h } from './dom.js';

export function mount(el, ex, api) {
  const wrongWords = new Set();
  const matched = new Set();
  let pickedRo = null;
  let mistakes = 0;

  const roBtn = new Map();
  const deBtn = new Map();

  const finishIfDone = () => {
    if (matched.size === ex.pairs.length) api.ready(true);
  };

  function onRo(pair, btn) {
    if (matched.has(pair.wordId)) return;
    if (pickedRo) roBtn.get(pickedRo)?.classList.remove('selected');
    pickedRo = pair.wordId;
    btn.classList.add('selected');
    api.speak(pair.ro, { auto: true });
  }

  function onDe(pair, btn) {
    if (matched.has(pair.wordId) || !pickedRo) return;
    if (pair.wordId === pickedRo) {
      matched.add(pickedRo);
      for (const b of [roBtn.get(pickedRo), btn]) {
        b.classList.remove('selected');
        b.classList.add('correct');
        b.disabled = true;
      }
      pickedRo = null;
      finishIfDone();
    } else {
      mistakes += 1;
      wrongWords.add(pickedRo);
      wrongWords.add(pair.wordId);
      const left = roBtn.get(pickedRo);
      left.classList.remove('selected');
      for (const b of [left, btn]) {
        b.classList.add('wrong');
        setTimeout(() => b.classList.remove('wrong'), 600);
      }
      pickedRo = null;
    }
  }

  const left = h('div', { class: 'match-col' });
  const right = h('div', { class: 'match-col' });
  for (const pair of ex.pairs) {
    const b = h('button', { type: 'button', class: 'option match-btn', lang: 'ro', onClick: () => onRo(pair, b) }, pair.ro);
    roBtn.set(pair.wordId, b);
    left.append(b);
  }
  for (const id of ex.order) {
    const pair = ex.pairs.find((p) => p.wordId === id);
    const b = h('button', { type: 'button', class: 'option match-btn', lang: 'de', onClick: () => onDe(pair, b) }, pair.de);
    deBtn.set(id, b);
    right.append(b);
  }

  el.append(
    h('div', { class: 'prompt' }, h('p', { class: 'instruction' }, 'Ordne die Paare zu'), h('p', { class: 'hint-small' }, 'Tippe erst das rumänische Wort, dann die Übersetzung.')),
    h('div', { class: 'match-grid' }, left, right),
  );

  return {
    check() {
      const wordResults = {};
      for (const p of ex.pairs) wordResults[p.wordId] = wrongWords.has(p.wordId) ? 'wrong' : 'correct';
      const result = mistakes === 0 ? 'correct' : mistakes <= 2 ? 'almost' : 'wrong';
      return {
        result,
        wordResults,
        detail: mistakes === 0 ? '' : `${mistakes} Fehlversuch${mistakes === 1 ? '' : 'e'}. Diese Wörter üben wir bald noch einmal.`,
      };
    },
  };
}
