import { test, assert } from './harness.js';
import { loadContent } from '../js/content.js';
import { buildExercises, seededRng } from '../js/exercise-builder.js';
import { LessonSession, MAX_TRIES } from '../js/session.js';
import { checkAnswer, checkTiles } from '../js/answer-check.js';
import { defaultSave } from '../js/migrations.js';
import { applyAnswer, completeLesson, isUnlocked, nextLesson, reviewCandidates, dueCount, PASS_SCORE, xpForLesson, dayKey } from '../js/learning.js';
import { MIN, DAY } from '../js/srs.js';

const isNode = typeof process !== 'undefined' && !!process.versions?.node;
async function fetcher(path) {
  if (isNode) {
    const { readFile } = await import('node:fs/promises');
    const { fileURLToPath } = await import('node:url');
    return JSON.parse(await readFile(fileURLToPath(new URL('../' + path, import.meta.url)), 'utf8'));
  }
  return (await fetch('../' + path)).json();
}
let contentPromise;
const getContent = () => (contentPromise ??= loadContent(fetcher));

const specOf = (entry) =>
  entry.lesson.test ? { test: true, unitId: entry.unit.id } : entry.lesson;

// ---------- Builder ----------
test('Builder: jede Lektion (und jeder Test) erzeugt gültige, lösbare Übungen', async () => {
  const content = await getContent();
  for (const entry of content.lessons) {
    for (const audio of [true, false]) {
      const ex = buildExercises(content, specOf(entry), { rng: seededRng(entry.order + 1), audio });
      assert.ok(ex.length >= 8 && ex.length <= 24, `${entry.lesson.id}: ${ex.length} Übungen`);
      const ids = new Set(ex.map((e) => e.id));
      assert.equal(ids.size, ex.length, `${entry.lesson.id}: doppelte Übungs-IDs`);
      for (const e of ex) {
        const where = `${entry.lesson.id}/${e.type}`;
        if (e.type === 'choice') {
          assert.ok(e.options.includes(e.answer), `${where}: Antwort fehlt in Optionen`);
          assert.equal(new Set(e.options.map((o) => o.toLowerCase())).size, e.options.length, `${where}: doppelte Optionen`);
          assert.ok(e.options.length >= 2, `${where}: zu wenige Optionen`);
        } else if (e.type === 'translate') {
          const r = checkAnswer(e.accepted[0], e.accepted, { lang: e.answerLang });
          assert.equal(r.result, 'correct', `${where}: eigene Lösung wird nicht akzeptiert`);
        } else if (e.type === 'tiles') {
          const sol = e.accepted[0].replace(/[.,!?;:]+(\s|$)/g, '$1').trim().split(/\s+/);
          const pool = [...e.tiles];
          for (const t of sol) {
            const i = pool.indexOf(t);
            assert.ok(i >= 0, `${where}: Baustein „${t}“ fehlt`);
            pool.splice(i, 1);
          }
          assert.equal(checkTiles(sol, e.accepted).result, 'correct');
        } else if (e.type === 'gap') {
          if (e.options) assert.ok(e.answer.every((a) => e.options.includes(a)), `${where}: Lücken-Antwort fehlt`);
        } else if (e.type === 'listen') {
          assert.ok(audio, 'Hörübung obwohl kein Audio verfügbar');
        } else if (e.type === 'match') {
          assert.ok(e.pairs.length >= 3);
        }
        for (const id of e.wordIds) assert.ok(content.words.has(id), `${where}: unbekanntes Wort ${id}`);
      }
    }
  }
});

test('Builder: Reihenfolge ist leicht -> schwer, Quiz zuerst, Lückentexte am Ende', async () => {
  const content = await getContent();
  const entry = content.lessonById.get('u02-l3');
  const ex = buildExercises(content, entry.lesson, { rng: seededRng(7), audio: true });
  const types = ex.map((e) => e.type);
  assert.ok(types.indexOf('choice') < types.indexOf('translate'));
  assert.ok(types.indexOf('translate') < types.indexOf('tiles'));
  assert.equal(types.at(-1), 'gap');
  const q = buildExercises(content, content.lessonById.get('u01-l1').lesson, { rng: seededRng(7) });
  assert.equal(q[0].dir, 'quiz');
});

test('Builder: deterministisch mit festem Seed, verschieden mit anderem Seed', async () => {
  const content = await getContent();
  const lesson = content.lessonById.get('u03-l3').lesson;
  const strip = (l) => JSON.stringify(l.map(({ id, ...r }) => r));
  const a = buildExercises(content, lesson, { rng: seededRng(5), audio: true });
  const b = buildExercises(content, lesson, { rng: seededRng(5), audio: true });
  const c = buildExercises(content, lesson, { rng: seededRng(6), audio: true });
  assert.equal(strip(a), strip(b));
  assert.ok(strip(a) !== strip(c));
});

test('Builder: Ablenker kommen zuerst aus derselben Unit (kein „April“ bei „școală“)', async () => {
  const content = await getContent();
  for (let seed = 1; seed <= 20; seed++) {
    const ex = buildExercises(content, content.lessonById.get('u01-l2').lesson, { rng: seededRng(seed) });
    for (const e of ex.filter((x) => x.type === 'choice' && x.dir !== 'quiz')) {
      const unitTexts = new Set(content.units[0].words.flatMap((w) => [w.ro, w.de[0]]));
      assert.ok(e.options.every((o) => unitTexts.has(o)), `Ablenker außerhalb der Unit: ${e.options.join(', ')}`);
    }
  }
});

test('Builder: Abschlusstest mischt Typen und nutzt Wörter der ganzen Unit', async () => {
  const content = await getContent();
  const ex = buildExercises(content, { test: true, unitId: 'u03' }, { rng: seededRng(3), audio: true });
  const types = new Set(ex.map((e) => e.type));
  assert.ok(types.has('choice') && types.has('translate') && types.has('listen'));
  const used = new Set(ex.flatMap((e) => e.wordIds));
  assert.ok(used.size >= 8);
  assert.ok([...used].every((id) => id.startsWith('u03-')));
});

test('Builder: Wiederholungs-Lektion aus Wörtern verschiedener Units', async () => {
  const content = await getContent();
  const ex = buildExercises(content, { words: ['u01-w01', 'u02-w02', 'u03-w07'] }, { rng: seededRng(2) });
  assert.ok(ex.some((e) => e.type === 'match'));
  assert.ok(ex.filter((e) => e.type === 'choice').every((e) => e.options.length === 4));
});

// ---------- Session ----------
const fakeEx = (n) => Array.from({ length: n }, (_, i) => ({ id: 'e' + i, type: 'choice', wordIds: [] }));

test('Session: falsche Aufgabe kommt nach ein paar Aufgaben wieder, bis sie sitzt', () => {
  const s = new LessonSession(fakeEx(6));
  assert.equal(s.current().id, 'e0');
  assert.equal(s.answer('wrong').retry, true);
  assert.equal(s.current().id, 'e1');
  s.answer('correct');
  s.answer('correct');
  s.answer('correct');
  assert.equal(s.current().id, 'e0', 'e0 muss nach 3 weiteren Aufgaben wiederkommen');
  assert.equal(s.answer('correct').retry, false);
  while (!s.done) s.answer('correct');
  assert.equal(s.progress, 1);
  assert.equal(s.score, 5 / 6, 'nur Treffer beim ersten Versuch zählen');
  assert.equal(s.wrongAnswers, 1);
});

test('Session: "fast richtig" zählt als richtig, Combo wird gezählt und bricht bei Fehlern ab', () => {
  const s = new LessonSession(fakeEx(5));
  s.answer('correct');
  s.answer('almost');
  s.answer('correct');
  assert.equal(s.bestCombo, 3);
  s.answer('wrong');
  assert.equal(s.combo, 0);
  assert.equal(s.bestCombo, 3);
});

test('Session: nach MAX_TRIES wird eine Aufgabe aufgegeben (keine Endlosschleife)', () => {
  const s = new LessonSession(fakeEx(1));
  for (let i = 0; i < MAX_TRIES; i++) s.answer('wrong');
  assert.ok(s.done);
  assert.equal(s.score, 0);
  assert.equal(s.summary().weakExercises.length, 1);
});

test('Session: Fortschrittsbalken wächst nur bei erledigten Aufgaben', () => {
  const s = new LessonSession(fakeEx(4));
  s.answer('correct');
  assert.equal(s.progress, 0.25);
  s.answer('wrong');
  assert.equal(s.progress, 0.25);
  assert.throws(() => new LessonSession([]).answer('correct'));
});

// ---------- Lernlogik / Spaced Repetition ----------
const ctxFor = (now, content) => ({
  now,
  sessionWords: new Map(),
  topicOf: (id) => content.words.get(id)?.topic,
});

test('Lernen: erste Antwort pro Wort und Sitzung zählt als SRS-Wiederholung', async () => {
  const content = await getContent();
  const save = defaultSave(1);
  const now = 1_800_000_000_000;
  const ctx = ctxFor(now, content);
  const ex = { wordIds: ['u01-w01'] };
  applyAnswer(save, ex, { result: 'correct' }, ctx);
  applyAnswer(save, ex, { result: 'correct' }, ctx);
  applyAnswer(save, ex, { result: 'correct' }, ctx);
  assert.equal(save.words['u01-w01'].reps, 1, 'mehrfache Treffer in einer Sitzung dürfen das Intervall nicht aufblähen');
  assert.equal(save.words['u01-w01'].due, now + DAY);
  const d = save.stats.days[dayKey(now)];
  assert.equal(d.correct, 3);
  assert.deepEqual(d.byTopic.aussprache, { c: 3, w: 0 });
});

test('Lernen: Fehler nach richtiger Antwort zählt zusätzlich als Vergessen (einmal)', async () => {
  const content = await getContent();
  const save = defaultSave(1);
  const now = 1_800_000_000_000;
  const ctx = ctxFor(now, content);
  const ex = { wordIds: ['u01-w02'] };
  applyAnswer(save, ex, { result: 'correct' }, ctx);
  applyAnswer(save, ex, { result: 'wrong' }, ctx);
  applyAnswer(save, ex, { result: 'wrong' }, ctx);
  assert.equal(save.words['u01-w02'].lapses, 1);
  assert.equal(save.words['u01-w02'].due, now + 10 * MIN);
});

test('Lernen: Match-Übung verbucht Ergebnisse pro Wort', async () => {
  const content = await getContent();
  const save = defaultSave(1);
  const ctx = ctxFor(1_800_000_000_000, content);
  applyAnswer(save, { wordIds: ['u01-w01', 'u01-w02'] }, { result: 'wrong', wordResults: { 'u01-w01': 'correct', 'u01-w02': 'wrong' } }, ctx);
  assert.equal(save.words['u01-w01'].lapses, 0);
  assert.equal(save.words['u01-w02'].lapses, 1);
});

test('Spaced Repetition holt falsche Wörter nachweislich zurück (Ende-zu-Ende)', async () => {
  const content = await getContent();
  const save = defaultSave(1);
  const t0 = 1_800_000_000_000;
  // Lektion: Wort A richtig, Wort B falsch.
  const ctx = ctxFor(t0, content);
  applyAnswer(save, { wordIds: ['u01-w01'] }, { result: 'correct' }, ctx);
  applyAnswer(save, { wordIds: ['u01-w02'] }, { result: 'wrong' }, ctx);
  // 5 Minuten später: noch nichts fällig.
  assert.equal(dueCount(content, save.words, t0 + 5 * MIN), 0);
  // 11 Minuten später: genau das falsche Wort B ist dran.
  assert.equal(dueCount(content, save.words, t0 + 11 * MIN), 1);
  const picks = reviewCandidates(content, save.words, t0 + 11 * MIN, 8);
  assert.equal(picks[0], 'u01-w02', 'falsches Wort muss zuerst kommen');
  const ex = buildExercises(content, { words: picks }, { rng: seededRng(1) });
  assert.ok(ex.some((e) => e.wordIds.includes('u01-w02')), 'Wiederholungs-Lektion enthält das falsche Wort');
  // Richtig wiederholt -> verschwindet aus "fällig".
  const ctx2 = ctxFor(t0 + 11 * MIN, content);
  applyAnswer(save, { wordIds: ['u01-w02'] }, { result: 'correct' }, ctx2);
  assert.equal(dueCount(content, save.words, t0 + 12 * MIN), 0);
  assert.equal(dueCount(content, save.words, t0 + 2 * DAY), 2, 'nach 2 Tagen sind beide wieder fällig');
});

test('Wiederholung: füllt mit schwächsten Wörtern auf, ignoriert unbekannte IDs', async () => {
  const content = await getContent();
  const save = defaultSave(1);
  const t0 = 1_800_000_000_000;
  const ctx = ctxFor(t0, content);
  applyAnswer(save, { wordIds: ['u01-w03'] }, { result: 'wrong' }, ctx);
  applyAnswer(save, { wordIds: ['u01-w04'] }, { result: 'correct' }, ctx);
  save.words['gibt-es-nicht'] = { ...save.words['u01-w03'], due: 0 };
  const picks = reviewCandidates(content, save.words, t0 + 5 * MIN, 5);
  assert.ok(!picks.includes('gibt-es-nicht'));
  assert.ok(picks.includes('u01-w03') && picks.includes('u01-w04'));
});

test('Fortschritt: Lektion abschließen vergibt XP und schaltet die nächste frei', async () => {
  const content = await getContent();
  const save = defaultSave(1);
  const now = 1_800_000_000_000;
  assert.ok(isUnlocked(content, save.progress, 'u01-l1'));
  assert.ok(!isUnlocked(content, save.progress, 'u01-l2'));
  assert.equal(nextLesson(content, save.progress).lesson.id, 'u01-l1');
  const r = completeLesson(save, content.lessonById.get('u01-l1').lesson, { score: 0.9, seconds: 120, now });
  assert.equal(r.xp, xpForLesson(0.9));
  assert.equal(save.profile.xp, r.xp);
  assert.ok(isUnlocked(content, save.progress, 'u01-l2'));
  assert.equal(save.progress['u01-l1'].status, 'done');
  assert.equal(save.stats.days[dayKey(now)].seconds, 120);
  assert.equal(nextLesson(content, save.progress).lesson.id, 'u01-l2');
});

test('Fortschritt: Abschlusstest zählt erst ab 70 %, beste Punktzahl bleibt erhalten', async () => {
  const content = await getContent();
  const save = defaultSave(1);
  const test = content.lessonById.get('u01-test').lesson;
  const now = 1_800_000_000_000;
  let r = completeLesson(save, test, { score: PASS_SCORE - 0.1, seconds: 60, now });
  assert.equal(r.passed, false);
  assert.equal(save.progress['u01-test'].status, 'open');
  r = completeLesson(save, test, { score: 0.95, seconds: 60, now: now + 1000 });
  assert.equal(r.passed, true);
  assert.equal(save.progress['u01-test'].status, 'done');
  completeLesson(save, test, { score: 0.5, seconds: 60, now: now + 2000 });
  assert.equal(save.progress['u01-test'].status, 'done', 'einmal bestanden bleibt bestanden');
  assert.equal(save.progress['u01-test'].bestScore, 0.95);
  assert.equal(save.progress['u01-test'].attempts, 3);
});
