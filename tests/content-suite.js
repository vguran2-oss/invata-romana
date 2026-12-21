// Inhaltstests: lesen die echten Dateien in /data/units/ (Node: fs, Browser: fetch).
import { test, assert } from './harness.js';
import { loadContent, validateContent, buildContent } from '../js/content.js';

const isNode = typeof process !== 'undefined' && !!process.versions?.node;

async function fetcher(path) {
  if (isNode) {
    const { readFile } = await import('node:fs/promises');
    const { fileURLToPath } = await import('node:url');
    return JSON.parse(await readFile(fileURLToPath(new URL('../' + path, import.meta.url)), 'utf8'));
  }
  const res = await fetch('../' + path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

test('Inhalt: alle Units laden und bestehen die Validierung', async () => {
  const content = await loadContent(fetcher);
  assert.ok(content.units.length >= 3, 'weniger als 3 Units');
  const problems = validateContent(content.units);
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('Inhalt: keine Cedillen-Zeichen (ş ţ) in den Rohdaten', async () => {
  const content = await loadContent(fetcher);
  const all = JSON.stringify(content.units);
  assert.ok(!/[şţŞŢ]/.test(all), 'Cedille gefunden – ș/ț mit Komma verwenden');
  assert.ok(/ș/.test(all) && /ț/.test(all), 'ș/ț mit Komma müssen vorkommen');
});

test('Inhalt: Lernpfad ist linear und jede Unit endet mit einem Test', async () => {
  const content = await loadContent(fetcher);
  for (const unit of content.units) assert.ok(unit.lessons.at(-1).test, `${unit.id} endet nicht mit Test`);
  assert.equal(content.lessons.length, content.units.reduce((n, u) => n + u.lessons.length, 0));
});

test('Validierung findet Fehler (Negativtest)', () => {
  const broken = [
    {
      id: 'ux',
      title: 'x',
      goal: 'x',
      tip: { html: 'x' },
      words: [{ id: 'ux-w1', ro: 'şcoală', de: [] }],
      lessons: [{ id: 'ux-l1', title: 't', words: ['ux-w9'], tip: { html: 'x' }, gaps: [{ ro: 'a ___ ___', answer: ['q'], options: ['z'], de: 'x' }] }],
    },
  ];
  const problems = validateContent(broken);
  const text = problems.join('\n');
  assert.ok(/Cedille/.test(text), 'Cedille nicht erkannt');
  assert.ok(/unbekanntes Wort/.test(text));
  assert.ok(/nicht in options/.test(text));
  assert.ok(/genau ein ___/.test(text));
  assert.ok(/4–6/.test(text));
  assert.ok(/Test nötig/.test(text));
});

test('Inhalt: buildContent liefert Tabellen für Wörter, Sätze und Lektionen', async () => {
  const c = buildContent((await loadContent(fetcher)).units);
  assert.equal(c.words.get('u01-w01').ro, 'mamă');
  assert.equal(c.words.get('u03-w07').ro, 'șase');
  assert.ok(c.sentences.has('u02-s01'));
  assert.equal(c.lessonById.get('u02-l3').unit.id, 'u02');
}
);
