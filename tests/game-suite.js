import { test, assert } from './harness.js';
import { defaultSave, migrate, SCHEMA_VERSION } from '../js/migrations.js';
import { levelFromXp, levelInfo, xpToReach } from '../js/gamification/levels.js';
import { MAX_HEARTS, HEART_REGEN_MS, currentHearts, msToNextHeart, refreshHearts, loseHeart, addHearts } from '../js/gamification/hearts.js';
import { recordActivity, effectiveStreak, streakState, dayNumber } from '../js/gamification/streak.js';
import { ensureQuests, questEvent } from '../js/gamification/quests.js';
import { metrics, checkAchievements } from '../js/gamification/achievements.js';
import { buyConsumable } from '../js/gamification/shop.js';
import { onAnswer, finishLesson } from '../js/gamification/engine.js';
import { loadGameData, validateGameData } from '../js/gamification/data.js';
import { loadContent } from '../js/content.js';
import { dayKey } from '../js/learning.js';

const isNode = typeof process !== 'undefined' && !!process.versions?.node;
async function fetcher(path) {
  if (isNode) {
    const { readFile } = await import('node:fs/promises');
    const { fileURLToPath } = await import('node:url');
    return JSON.parse(await readFile(fileURLToPath(new URL('../' + path, import.meta.url)), 'utf8'));
  }
  return (await fetch('../' + path)).json();
}
let gp, cp;
const getGame = () => (gp ??= loadGameData(fetcher));
const getContent = () => (cp ??= loadContent(fetcher));

const DAY = 86_400_000;
const T0 = new Date(2026, 5, 10, 12, 0, 0).getTime(); // 10.06.2026, Mittag (lokal)
const fresh = (now = T0) => defaultSave(now);

// ---------- Daten ----------
test('Spieldaten: mindestens 20 Erfolge, gültige Quests und Shop', async () => {
  const game = await getGame();
  assert.ok(game.achievements.length >= 20, `${game.achievements.length} Erfolge`);
  assert.deepEqual(validateGameData(game), []);
  assert.equal(game.quests.perDay, 3);
  assert.ok(game.shop.consumables.some((i) => i.id === 'streak-freeze'));
});

test('Spieldaten: Validierung findet Fehler', () => {
  const bad = {
    achievements: [{ id: 'a', title: 't', desc: 'd', icon: 'i', metric: 'gibtEsNicht', target: 1, reward: 1 }],
    quests: { perDay: 3, pool: [{ id: 'q', metric: 'x', goal: 0, reward: 1 }] },
    shop: { consumables: [{ id: 's', price: 0 }] },
  };
  const text = validateGameData(bad).join('\n');
  assert.ok(/mindestens 20/.test(text) && /unbekannte Metrik/.test(text) && /Quest-Metrik/.test(text) && /Zu wenige/.test(text) && /Shop-Artikel/.test(text));
});

// ---------- Level ----------
test('Level: Schwellen 0/100/300/600/1000 und Fortschritt im Level', () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(xpToReach), [0, 100, 300, 600, 1000]);
  assert.equal(levelFromXp(0), 1);
  assert.equal(levelFromXp(99), 1);
  assert.equal(levelFromXp(100), 2);
  assert.equal(levelFromXp(299), 2);
  assert.equal(levelFromXp(300), 3);
  assert.equal(levelFromXp(1000), 5);
  const i = levelInfo(200);
  assert.equal(i.level, 2);
  assert.equal(i.into, 100);
  assert.equal(i.need, 200);
  assert.equal(i.pct, 0.5);
});

// ---------- Herzen ----------
test('Herzen: Fehler kosten eins, alle 30 Minuten kommt eins zurück, maximal 5', () => {
  const p = fresh().profile;
  assert.equal(p.hearts, MAX_HEARTS);
  loseHeart(p, T0);
  loseHeart(p, T0);
  assert.equal(p.hearts, 3);
  assert.equal(currentHearts(p, T0 + HEART_REGEN_MS - 1), 3);
  assert.equal(currentHearts(p, T0 + HEART_REGEN_MS), 4);
  assert.equal(currentHearts(p, T0 + 10 * HEART_REGEN_MS), MAX_HEARTS);
  assert.equal(msToNextHeart(p, T0 + 10 * 60000), HEART_REGEN_MS - 10 * 60000);
  assert.equal(msToNextHeart({ ...p, hearts: 5 }, T0), 0);
});

test('Herzen: refreshHearts schreibt nur ganze Herzen und behält den Rest der Uhr', () => {
  const p = fresh().profile;
  p.hearts = 1;
  p.heartsUpdatedAt = T0;
  const now = T0 + 2 * HEART_REGEN_MS + 5 * 60000;
  assert.equal(refreshHearts(p, now), true);
  assert.equal(p.hearts, 3);
  assert.equal(p.heartsUpdatedAt, T0 + 2 * HEART_REGEN_MS);
  assert.equal(msToNextHeart(p, now), HEART_REGEN_MS - 5 * 60000);
  assert.equal(refreshHearts(p, now), false);
});

test('Herzen: bei 0 Herzen bleibt es bei 0, Auffüllen per Übungsrunde/Shop', () => {
  const p = fresh().profile;
  for (let i = 0; i < 8; i++) loseHeart(p, T0);
  assert.equal(p.hearts, 0);
  addHearts(p, T0, 1);
  assert.equal(p.hearts, 1);
  addHearts(p, T0, 99);
  assert.equal(p.hearts, MAX_HEARTS);
});

// ---------- Streak ----------
test('Streak: aufeinanderfolgende Tage zählen hoch, derselbe Tag nur einmal', () => {
  const p = fresh().profile;
  assert.equal(recordActivity(p, T0).increased, true);
  assert.equal(p.streak.current, 1);
  assert.equal(recordActivity(p, T0 + 3600_000).increased, false);
  recordActivity(p, T0 + DAY);
  recordActivity(p, T0 + 2 * DAY);
  assert.equal(p.streak.current, 3);
  assert.equal(p.streak.best, 3);
  assert.equal(p.streak.lastDay, dayKey(T0 + 2 * DAY));
});

test('Streak: verpasster Tag ohne Freeze bricht den Streak, best bleibt', () => {
  const p = fresh().profile;
  recordActivity(p, T0);
  recordActivity(p, T0 + DAY);
  assert.equal(streakState(p, T0 + 3 * DAY), 'lost');
  assert.equal(effectiveStreak(p, T0 + 3 * DAY), 0);
  const r = recordActivity(p, T0 + 3 * DAY);
  assert.equal(r.broken, true);
  assert.equal(p.streak.current, 1);
  assert.equal(p.streak.best, 2);
});

test('Streak: Streak-Freeze rettet verpasste Tage automatisch (einer pro Tag)', () => {
  const p = fresh().profile;
  recordActivity(p, T0);
  recordActivity(p, T0 + DAY);
  p.freezes = 2;
  assert.equal(streakState(p, T0 + 3 * DAY), 'frozen');
  assert.equal(effectiveStreak(p, T0 + 3 * DAY), 2);
  const r = recordActivity(p, T0 + 3 * DAY); // 1 Tag verpasst
  assert.equal(r.freezesUsed, 1);
  assert.equal(p.freezes, 1);
  assert.equal(p.streak.current, 3);
  // 3 Tage verpasst, nur 1 Freeze -> verloren
  const q = fresh().profile;
  recordActivity(q, T0);
  q.freezes = 1;
  assert.equal(recordActivity(q, T0 + 4 * DAY).broken, true);
  assert.equal(q.freezes, 1, 'Freeze darf nicht verbraucht werden, wenn er nicht reicht');
});

test('Streak: Zustand heute/gestern, Meilenstein-Münzen, Uhr-Rückstellung, Tageszählung', () => {
  const p = fresh().profile;
  assert.equal(streakState(p, T0), 'none');
  recordActivity(p, T0);
  assert.equal(streakState(p, T0 + 1000), 'done');
  assert.equal(streakState(p, T0 + DAY), 'risk');
  let last;
  for (let i = 1; i < 7; i++) last = recordActivity(p, T0 + i * DAY);
  assert.equal(p.streak.current, 7);
  assert.equal(last.milestoneCoins, 20);
  const before = structuredClone(p.streak);
  recordActivity(p, T0 - 5 * DAY); // Uhr zurückgestellt
  assert.deepEqual(p.streak, before);
  assert.equal(dayNumber('2026-03-02') - dayNumber('2026-02-28'), 2);
});

// ---------- Quests ----------
test('Quests: 3 pro Tag, verschiedene Arten, am selben Tag stabil, am nächsten neu', async () => {
  const game = await getGame();
  const s = fresh();
  assert.equal(ensureQuests(s, T0, game.quests), true);
  assert.equal(s.quests.list.length, 3);
  assert.equal(new Set(s.quests.list.map((q) => game.quests.pool.find((d) => d.id === q.id).metric)).size, 3);
  const ids = s.quests.list.map((q) => q.id).join();
  assert.equal(ensureQuests(s, T0 + 3600_000, game.quests), false);
  assert.equal(s.quests.list.map((q) => q.id).join(), ids);
  const again = fresh();
  ensureQuests(again, T0, game.quests);
  assert.equal(again.quests.list.map((q) => q.id).join(), ids, 'pro Tag deterministisch');
  const seen = new Set();
  for (let d = 0; d < 20; d++) {
    const x = fresh();
    ensureQuests(x, T0 + d * DAY, game.quests);
    x.quests.list.forEach((q) => seen.add(q.id));
  }
  assert.ok(seen.size >= 6, 'über die Tage kommen verschiedene Quests');
  assert.equal(ensureQuests(s, T0 + DAY, game.quests), true);
  assert.equal(s.quests.day, dayKey(T0 + DAY));
});

test('Quests: Fortschritt, Belohnung bei Erfüllung (einmal) und Bonus für alle drei', async () => {
  const game = await getGame();
  const s = fresh();
  s.quests = {
    day: dayKey(T0),
    list: [
      { id: 'q-correct-20', progress: 0, done: false },
      { id: 'q-combo-8', progress: 0, done: false },
      { id: 'q-review', progress: 0, done: false },
    ],
    bonusDone: false,
  };
  let completed = 0;
  for (let i = 0; i < 25; i++) completed += questEvent(s, { type: 'answer', ok: true }, game.quests, T0).completed.length;
  assert.equal(completed, 1);
  assert.equal(s.profile.coins, 10);
  assert.equal(s.quests.list[0].progress, 20, 'Fortschritt wird bei goal gedeckelt');
  questEvent(s, { type: 'answer', ok: false }, game.quests, T0);
  assert.equal(s.quests.list[0].progress, 20);
  questEvent(s, { type: 'combo', value: 5 }, game.quests, T0);
  assert.equal(s.quests.list[1].done, false);
  questEvent(s, { type: 'combo', value: 9 }, game.quests, T0);
  assert.equal(s.quests.list[1].done, true);
  const r = questEvent(s, { type: 'lesson', isReview: true, passed: true, score: 1, xp: 8 }, game.quests, T0);
  assert.equal(r.allDone, true);
  assert.equal(s.profile.coins, 10 + 15 + 10 + game.quests.allDoneBonus);
  assert.equal(s.counters.questsDone, 3);
  assert.equal(s.counters.allQuestDays, 1);
  assert.equal(questEvent(s, { type: 'combo', value: 99 }, game.quests, T0).allDone, false, 'Bonus nur einmal');
});

// ---------- Erfolge ----------
test('Erfolge: einmal freischalten, Münzen auszahlen, Messwerte aus dem Spielstand', async () => {
  const game = await getGame();
  const s = fresh();
  assert.deepEqual(checkAchievements(s, game.achievements, T0), []);
  s.progress['u01-l1'] = { status: 'done', bestScore: 1 };
  s.progress['u01-test'] = { status: 'done', bestScore: 0.9 };
  s.counters.perfectLessons = 1;
  const m = metrics(s);
  assert.equal(m.lessonsDone, 1);
  assert.deepEqual(m.testsDone, ['u01-test']);
  const got = checkAchievements(s, game.achievements, T0).map((a) => a.id).sort();
  assert.deepEqual(got, ['first-lesson', 'perfect-1', 'unit-1']);
  assert.equal(s.profile.coins, 5 + 10 + 15);
  assert.ok(s.achievements['first-lesson'].unlockedAt === T0);
  assert.deepEqual(checkAchievements(s, game.achievements, T0 + 1), [], 'kein zweites Mal');
  assert.equal(s.profile.coins, 30);
});

test('Erfolge: Belohnungen können Folge-Erfolge auslösen („100 Lei verdient“)', async () => {
  const game = await getGame();
  const s = fresh();
  s.counters.coinsEarned = 99;
  s.progress['u01-l1'] = { status: 'done', bestScore: 0.5 };
  const got = checkAchievements(s, game.achievements, T0).map((a) => a.id);
  assert.ok(got.includes('first-lesson') && got.includes('coins-100'));
});

// ---------- Shop ----------
test('Shop: Streak-Freeze und Herzen kaufen, Grenzen und Fehlermeldungen', async () => {
  const game = await getGame();
  const item = (id) => game.shop.consumables.find((i) => i.id === id);
  const s = fresh();
  assert.equal(buyConsumable(s, item('streak-freeze'), T0).ok, false, 'zu wenig Lei');
  s.profile.coins = 200;
  assert.equal(buyConsumable(s, item('streak-freeze'), T0).ok, true);
  assert.equal(buyConsumable(s, item('streak-freeze'), T0).ok, true);
  const third = buyConsumable(s, item('streak-freeze'), T0);
  assert.equal(third.ok, false);
  assert.equal(s.profile.freezes, 2);
  assert.equal(s.profile.coins, 100);
  assert.equal(buyConsumable(s, item('heart-one'), T0).ok, false, 'Herzen schon voll – kein Kauf, keine Abbuchung');
  assert.equal(s.profile.coins, 100);
  loseHeart(s.profile, T0);
  loseHeart(s.profile, T0);
  assert.equal(buyConsumable(s, item('heart-one'), T0).ok, true);
  assert.equal(s.profile.hearts, 4);
  assert.equal(buyConsumable(s, item('heart-refill'), T0).ok, true);
  assert.equal(s.profile.hearts, MAX_HEARTS);
  assert.equal(s.profile.coins, 100 - 10 - 30);
  assert.equal(s.counters.itemsBought, 4);
});

// ---------- Engine ----------
test('Engine: falsche Antwort kostet ein Herz (außer in Übungsrunden)', async () => {
  const game = await getGame();
  const s = fresh();
  const a = onAnswer(s, { ok: false, isReview: false, now: T0 }, game);
  assert.equal(a.lostHeart, true);
  assert.equal(a.hearts, 4);
  assert.equal(s.counters.heartsLost, 1);
  const b = onAnswer(s, { ok: false, isReview: true, now: T0 }, game);
  assert.equal(b.lostHeart, false);
  assert.equal(b.hearts, 4);
  const c = onAnswer(s, { ok: true, isReview: false, now: T0 }, game);
  assert.equal(c.hearts, 4);
});

test('Engine: Lektion abschließen gibt XP, Münzen, Streak, Level-Up-Bonus und Erfolge', async () => {
  const game = await getGame();
  const content = await getContent();
  const s = fresh();
  s.profile.xp = 90; // fast Level 2
  const lesson = content.lessonById.get('u01-l1').lesson;
  const r = finishLesson(s, { lesson, isReview: false, score: 1, seconds: 60, bestCombo: 12, now: T0 }, game);
  assert.equal(r.xp, 20);
  assert.equal(s.profile.xp, 110);
  assert.deepEqual(r.levelUp, { from: 1, to: 2 });
  assert.equal(r.streak.current, 1);
  assert.equal(s.counters.perfectLessons, 1);
  assert.equal(s.counters.bestCombo, 12);
  const ids = r.achievements.map((a) => a.id);
  assert.ok(ids.includes('first-lesson') && ids.includes('perfect-1') && ids.includes('combo-10'));
  const expected = 5 + 5 + 10 + r.achievements.reduce((n, a) => n + a.reward, 0) + r.quests.reduce((n, q) => n + q.reward, 0) + (r.allQuestsDone ? game.quests.allDoneBonus : 0);
  assert.equal(r.coins, expected);
  assert.equal(s.profile.coins, r.coins);
  assert.equal(s.progress['u01-l1'].status, 'done');
  assert.ok(s.quests.list.length === 3);
});

test('Engine: Übungsrunde (Wiederholung) schenkt ab 60 % ein Herz, darunter nicht', async () => {
  const game = await getGame();
  const s = fresh();
  loseHeart(s.profile, T0);
  loseHeart(s.profile, T0);
  const bad = finishLesson(s, { lesson: null, isReview: true, score: 0.4, seconds: 30, bestCombo: 2, now: T0 }, game);
  assert.equal(bad.heartGained, false);
  assert.equal(s.profile.hearts, 3);
  const good = finishLesson(s, { lesson: null, isReview: true, score: 0.8, seconds: 30, bestCombo: 2, now: T0 + 1000 }, game);
  assert.equal(good.heartGained, true);
  assert.equal(s.profile.hearts, 4);
  assert.equal(s.counters.reviewsDone, 2);
});

test('Engine: Streak über mehrere Tage mit Lektionen, Freeze wird eingesetzt', async () => {
  const game = await getGame();
  const content = await getContent();
  const s = fresh();
  s.profile.freezes = 1;
  const l1 = content.lessonById.get('u01-l1').lesson;
  finishLesson(s, { lesson: l1, isReview: false, score: 0.8, seconds: 10, bestCombo: 3, now: T0 }, game);
  const r = finishLesson(s, { lesson: content.lessonById.get('u01-l2').lesson, isReview: false, score: 0.8, seconds: 10, bestCombo: 3, now: T0 + 2 * DAY }, game);
  assert.equal(r.streak.freezesUsed, 1);
  assert.equal(s.profile.streak.current, 2);
  assert.equal(s.profile.freezes, 0);
  assert.equal(s.counters.freezesUsed, 1);
});

// ---------- Migration v2 -> v3 ----------
test('Migration v2 -> v3: Zähler werden aus vorhandenen Daten abgeleitet, nichts geht verloren', () => {
  const v2 = defaultSave(1);
  v2.schemaVersion = 2;
  delete v2.counters;
  v2.profile.coins = 42;
  v2.profile.xp = 250;
  v2.progress = { 'u01-l1': { status: 'done', bestScore: 1 }, 'u01-l2': { status: 'done', bestScore: 0.8 } };
  const out = migrate(v2);
  assert.equal(out.schemaVersion, SCHEMA_VERSION);
  assert.equal(out.counters.coinsEarned, 42);
  assert.equal(out.counters.perfectLessons, 1);
  assert.equal(out.counters.heartsLost, 0);
  assert.equal(out.profile.xp, 250);
  assert.equal(Object.keys(out.progress).length, 2);
});
