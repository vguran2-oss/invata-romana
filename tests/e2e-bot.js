// Ende-zu-Ende-Helfer für den Browser: spielt Lektionen über die echte Oberfläche durch.
// Nutzung in der Browser-Konsole der laufenden App:
//   const { playLesson } = await import('/tests/e2e-bot.js');
//   location.hash = '#/lesson/u01-l1';  await playLesson({ wrongFirst: true, typo: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const optText = (b) => b.innerText.replace(/^\d\s*/, '').trim();

let data;
async function loadData() {
  if (data) return data;
  const idx = await (await fetch('data/units/index.json')).json();
  const units = await Promise.all(idx.units.map((f) => fetch('data/units/' + f).then((r) => r.json())));
  data = {
    W: units.flatMap((u) => u.words),
    S: units.flatMap((u) => u.sentences ?? []),
    G: units.flatMap((u) => u.lessons.flatMap((l) => l.gaps ?? [])),
    Q: units.flatMap((u) => u.lessons.flatMap((l) => l.quiz ?? [])),
  };
  return data;
}

/** opts: wrongFirst (erste Auswahl falsch), typo (eine Eingabe ohne Diakritika), maxSteps */
export async function playLesson(opts = {}) {
  const { W, S, G, Q } = await loadData();
  const log = [];
  let wrongDone = false;
  let typoDone = false;
  for (let steps = 0; steps < (opts.maxSteps ?? 120); steps++) {
    await sleep(120);
    if ($('.result')) {
      log.push('RESULT');
      break;
    }
    const primary = $('.lesson-foot > .btn:last-child');
    const fb = $('.feedback.fb-correct,.feedback.fb-almost,.feedback.fb-wrong');
    if (fb) {
      log.push('fb:' + fb.className.split(' ')[1] + ' ' + fb.innerText.replace(/\n/g, ' | ').slice(0, 90));
      primary.click();
      await sleep(150);
      continue;
    }
    if ($('.tip-card')) {
      log.push('INTRO');
      primary.click();
      continue;
    }
    const instr = $('.instruction')?.innerText ?? '';
    const pt = $('.prompt-text')?.innerText ?? '';
    let kind = '?';
    if ($('.match-grid')) {
      kind = 'match';
      const L = $$('.match-col')[0].querySelectorAll('button');
      const R = [...$$('.match-col')[1].querySelectorAll('button')];
      for (const l of L) {
        const w = W.find((x) => x.ro === l.innerText);
        l.click();
        R.find((b) => b.innerText === w.de[0]).click();
        await sleep(30);
      }
    } else if ($('.tile-answer')) {
      kind = 'tiles';
      const toRo = instr.includes('Rumänische');
      const s = toRo ? S.find((x) => x.de[0] === pt) : S.find((x) => x.ro === pt);
      const target = toRo ? s.ro : s.de[0];
      for (const t of target.split(/\s+/).map((x) => x.replace(/[.,!?;:]+$/, ''))) {
        $$('.tile-bank .tile').find((b) => !b.disabled && b.innerText === t).click();
        await sleep(20);
      }
    } else if ($('.gap-sentence')) {
      kind = 'gap';
      const txt = $('.gap-sentence').innerText.replace(/ /g, '');
      const hint = $('.gap-sentence ~ .hint-small')?.innerText;
      const g = G.find((x) => x.ro.replace('___', '') === txt && x.de === hint);
      if ($('.options')) $$('.option').find((b) => optText(b) === g.answer[0]).click();
      else {
        const i = $('.answer-input');
        i.value = g.answer[0];
        i.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } else if ($('.answer-input')) {
      kind = 'typed';
      const toRo = instr.includes('Rumänische');
      let v;
      if (toRo) v = (W.find((x) => x.de[0] === pt) ?? S.find((x) => x.de[0] === pt)).ro;
      else v = (W.find((x) => x.ro === pt) ?? S.find((x) => x.ro === pt)).de[0];
      if (opts.typo && !typoDone && toRo) {
        v = v.replace(/[ăâîșț]/g, (c) => ({ ă: 'a', â: 'a', î: 'i', ș: 's', ț: 't' })[c]);
        typoDone = true;
        kind = 'typed-ohne-diakritika';
      }
      const i = $('.answer-input');
      i.value = v;
      i.dispatchEvent(new Event('input', { bubbles: true }));
    } else if ($('.options')) {
      kind = 'choice';
      const correct = instr.startsWith('Kurze Frage')
        ? Q.find((q) => q.q === pt).answer
        : instr.startsWith('Was bedeutet')
          ? W.find((w) => w.ro === pt).de[0]
          : W.find((w) => w.de[0] === pt).ro;
      const btns = $$('.option');
      let pick = btns.find((b) => optText(b) === correct);
      if (opts.wrongFirst && !wrongDone) {
        pick = btns.find((b) => b !== pick);
        wrongDone = true;
        kind = 'choice-ABSICHTLICH-FALSCH';
      }
      pick.click();
    }
    log.push(kind);
    await sleep(60);
    primary.click();
    await sleep(200);
  }
  return log;
}
