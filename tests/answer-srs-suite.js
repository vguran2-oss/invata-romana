import { test, assert } from './harness.js';
import { normalize, fold, levenshtein, checkAnswer, checkTiles, countsAsCorrect } from '../js/answer-check.js';
import { newCard, review, QUALITY, DAY, MIN, RETRY_DELAY, dueWordIds, weakestWordIds, accuracy } from '../js/srs.js';

// ---------- Antwortprüfung ----------
test('normalize: Groß-/Kleinschreibung und Satzzeichen werden ignoriert', () => {
  assert.equal(normalize('  Bună   ZIUA!  '), 'bună ziua');
  assert.equal(normalize('Mă numesc Ana.'), 'mă numesc ana');
  assert.equal(normalize('„Ce mai faci?“'), 'ce mai faci');
});

test('normalize: Cedille wird zu Komma-Variante, Bindestrich im Wort bleibt', () => {
  assert.equal(normalize('mulţumesc'), 'mulțumesc');
  assert.equal(normalize('ŞCOALĂ'), 'școală');
  assert.equal(normalize('scuzați-mă!'), 'scuzați-mă');
  assert.equal(normalize('- hallo -'), 'hallo');
});

test('checkAnswer: richtig trotz Satzzeichen/Groß-Kleinschreibung', () => {
  assert.equal(checkAnswer('bună ziua!', ['Bună ziua']).result, 'correct');
  assert.equal(checkAnswer('MĂ NUMESC ANA', 'Mă numesc Ana.').result, 'correct');
  assert.equal(checkAnswer('mulţumesc', 'mulțumesc').result, 'correct'); // Cedille tolerant
});

test('checkAnswer: mehrere richtige Antworten', () => {
  const acc = ['Mă numesc Ana', 'Mă cheamă Ana'];
  assert.equal(checkAnswer('mă cheamă ana', acc).result, 'correct');
  assert.equal(checkAnswer('Mă numesc Ana', acc).result, 'correct');
  assert.equal(checkAnswer('Ich heiße Ana', acc).result, 'wrong');
});

test('checkAnswer: fehlende Diakritika = "fast richtig" mit Hinweis', () => {
  const r = checkAnswer('sa', ['să']);
  assert.equal(r.result, 'almost');
  assert.equal(r.expected, 'să');
  assert.ok(/Sonderzeichen/.test(r.hint));
  assert.equal(checkAnswer('multumesc', 'mulțumesc').result, 'almost');
  assert.equal(checkAnswer('bună dimineata', 'bună dimineața').result, 'almost');
  assert.ok(countsAsCorrect('almost') && countsAsCorrect('correct') && !countsAsCorrect('wrong'));
});

test('checkAnswer: strict -> fehlende Diakritika sind ein Fehler (casa ≠ casă)', () => {
  const r = checkAnswer('casa', ['casă'], { strict: true });
  assert.equal(r.result, 'wrong');
  assert.equal(checkAnswer('casă', ['casă'], { strict: true }).result, 'correct');
  assert.equal(checkAnswer('casaa', ['casă'], { strict: true }).result, 'wrong');
});

test('checkAnswer: kleine Tippfehler per Levenshtein, kurze Wörter streng', () => {
  assert.equal(checkAnswer('multumsc', 'mulțumesc').result, 'almost'); // 1 Buchstabe fehlt + Diakritika
  assert.equal(checkAnswer('dimineata bunaa', 'bună dimineața').result, 'wrong'); // Reihenfolge falsch
  assert.equal(checkAnswer('romanesc', 'românește').result, 'almost');
  assert.equal(checkAnswer('eu', 'tu').result, 'wrong');
  assert.equal(checkAnswer('el', 'ea').result, 'wrong');
  assert.equal(checkAnswer('sunt', 'suntem').result, 'wrong'); // 2 Fehler bei Länge 6 -> zu viel
  assert.equal(checkAnswer('', ['x']).result, 'wrong');
});

test('checkAnswer: Deutsche Antworten – Umlaute und ß tolerant', () => {
  assert.equal(checkAnswer('Fruehstueck', 'Frühstück', { lang: 'de' }).result, 'almost');
  assert.equal(checkAnswer('Fruhstuck', 'Frühstück', { lang: 'de' }).result, 'almost');
  assert.equal(checkAnswer('strasse', 'Straße', { lang: 'de' }).result, 'almost');
  assert.equal(checkAnswer('danke', 'Danke', { lang: 'de' }).result, 'correct');
  assert.equal(checkAnswer('ar', 'aer').result, 'wrong'); // ae-Faltung gilt nur für Deutsch
});

test('checkAnswer: deutscher Artikel weggelassen = fast richtig, falscher Artikel = falsch', () => {
  const acc = ['der Junge'];
  assert.equal(checkAnswer('der Junge', acc, { lang: 'de' }).result, 'correct');
  const r = checkAnswer('Junge', acc, { lang: 'de' });
  assert.equal(r.result, 'almost');
  assert.ok(/Artikel/.test(r.hint));
  assert.equal(checkAnswer('ein Junge', acc, { lang: 'de' }).result, 'wrong', 'falscher Artikel ist ein echter Fehler');
  assert.equal(checkAnswer('die Junge', acc, { lang: 'de' }).result, 'wrong');
  assert.equal(checkAnswer('Junge', acc, { lang: 'de', strict: true }).result, 'wrong');
  assert.equal(checkAnswer('Junge', ['Junge'], { lang: 'de' }).result, 'correct');
});

test('checkTiles: exakte Reihenfolge, mehrere Lösungen', () => {
  assert.equal(checkTiles(['Mă', 'numesc', 'Ana'], ['Mă numesc Ana']).result, 'correct');
  assert.equal(checkTiles(['Ana', 'Mă', 'numesc'], ['Mă numesc Ana']).result, 'wrong');
  assert.equal(checkTiles(['Mă', 'cheamă', 'Ana'], ['Mă numesc Ana', 'Mă cheamă Ana']).result, 'correct');
});

test('levenshtein', () => {
  assert.equal(levenshtein('kitten', 'sitting'), 3);
  assert.equal(levenshtein('', 'abc'), 3);
  assert.equal(levenshtein('abc', 'abc'), 0);
  assert.equal(fold('Șțăâî'), 'staai');
});

// ---------- SRS ----------
test('SRS: richtige Antworten -> Intervalle 1, 6, dann × Ease', () => {
  const t0 = 1_000_000_000_000;
  let c = newCard(t0);
  c = review(c, QUALITY.correct, t0);
  assert.equal(c.interval, 1);
  assert.equal(c.due, t0 + DAY);
  c = review(c, QUALITY.correct, t0 + DAY);
  assert.equal(c.interval, 6);
  const easeBefore = c.ease;
  c = review(c, QUALITY.correct, t0 + 7 * DAY);
  assert.equal(c.interval, Math.round(6 * easeBefore));
  assert.equal(c.reps, 3);
  assert.equal(c.lapses, 0);
});

test('SRS: falsche Antwort -> kommt nach 10 Minuten wieder, Ease sinkt, Serie startet neu', () => {
  const t0 = 1_000_000_000_000;
  let c = review(review(newCard(t0), 4, t0), 4, t0 + DAY); // reps 2, interval 6
  const e = c.ease;
  c = review(c, QUALITY.wrong, t0 + 2 * DAY);
  assert.equal(c.reps, 0);
  assert.equal(c.interval, 0);
  assert.equal(c.lapses, 1);
  assert.equal(c.due, t0 + 2 * DAY + RETRY_DELAY);
  assert.ok(c.ease < e);
  c = review(c, 4, t0 + 2 * DAY + RETRY_DELAY);
  assert.equal(c.interval, 1, 'nach Fehler wieder bei 1 Tag');
});

test('SRS: Ease sinkt nie unter 1.3, Historie wird auf 10 begrenzt, Eingabe bleibt unverändert', () => {
  let c = newCard(0);
  const orig = JSON.stringify(c);
  for (let i = 0; i < 20; i++) c = review(c, 1, i * MIN);
  assert.ok(c.ease >= 1.3 && c.ease < 1.31);
  assert.equal(c.history.length, 10);
  assert.equal(JSON.stringify(newCard(0)), orig);
  const before = structuredClone(c);
  review(c, 4, 0);
  assert.deepEqual(c, before);
});

test('SRS: Falsche Wörter werden nachweislich zurückgeholt, sichere nicht', () => {
  const now = 2_000_000_000_000;
  const words = {
    'u01-w1': review(newCard(now), QUALITY.correct, now), // fällig in 1 Tag
    'u01-w2': review(newCard(now), QUALITY.wrong, now), // fällig in 10 Minuten
    'u01-w3': review(review(newCard(now), 4, now), 4, now + DAY), // fällig in 6 Tagen
  };
  assert.deepEqual(dueWordIds(words, now + 5 * MIN), []);
  assert.deepEqual(dueWordIds(words, now + 11 * MIN), ['u01-w2']);
  assert.deepEqual(dueWordIds(words, now + DAY + 11 * MIN), ['u01-w2', 'u01-w1']);
  assert.ok(!dueWordIds(words, now + DAY + 11 * MIN).includes('u01-w3'));
});

test('SRS: schwächste Wörter zuerst', () => {
  const now = 1;
  let weak = newCard(now);
  weak = review(review(review(weak, 1, now), 4, now), 1, now);
  let strong = newCard(now);
  strong = review(review(review(strong, 4, now), 4, now), 4, now);
  const words = { strong, weak, unseen: newCard(now) };
  assert.deepEqual(weakestWordIds(words, 5), ['weak', 'strong']); // unseen nicht dabei
  assert.ok(accuracy(weak) < accuracy(strong));
});
