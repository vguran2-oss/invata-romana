// Spielmechanik auf dem Spielstand: verbindet Herzen, XP, Münzen, Streak, Quests und Erfolge.
import { completeLesson, completeReview } from '../learning.js';
import { levelFromXp } from './levels.js';
import { addCoins, COIN_RULES } from './coins.js';
import { addHearts, currentHearts, loseHeart } from './hearts.js';
import { recordActivity } from './streak.js';
import { ensureQuests, questEvent } from './quests.js';
import { checkAchievements } from './achievements.js';

export const PRACTICE_HEART_SCORE = 0.6; // Übungsrunde ab 60 % schenkt ein Herz

/**
 * Eine beantwortete Aufgabe. In normalen Lektionen kostet jede falsche Antwort ein Herz,
 * in Wiederholungen (Übungsrunden) nicht.
 */
export function onAnswer(draft, { ok, isReview, now }, game) {
  ensureQuests(draft, now, game.quests);
  let lostHeart = false;
  if (!ok && !isReview) {
    loseHeart(draft.profile, now);
    draft.counters.heartsLost += 1;
    lostHeart = true;
  }
  const q = questEvent(draft, { type: 'answer', ok }, game.quests, now);
  return { lostHeart, hearts: currentHearts(draft.profile, now), questsCompleted: q.completed, allQuestsDone: q.allDone };
}

/** Lektion/Wiederholung abgeschlossen: XP, Münzen, Streak, Level, Quests, Erfolge. */
export function finishLesson(draft, { lesson, isReview, score, seconds, bestCombo, now }, game) {
  const coinsBefore = draft.profile.coins;
  const levelBefore = levelFromXp(draft.profile.xp);
  ensureQuests(draft, now, game.quests);

  const base = isReview ? completeReview(draft, { score, seconds, now }) : completeLesson(draft, lesson, { score, seconds, now });
  let coins = 0;
  let heartGained = false;
  if (isReview) {
    coins += COIN_RULES.review;
    draft.counters.reviewsDone += 1;
    if (score >= PRACTICE_HEART_SCORE && currentHearts(draft.profile, now) < 5) {
      addHearts(draft.profile, now, 1);
      heartGained = true;
    }
  } else if (base.passed) {
    coins += COIN_RULES.lesson;
    if (score === 1) {
      coins += COIN_RULES.perfect;
      draft.counters.perfectLessons += 1;
    }
    if (lesson.test) coins += COIN_RULES.test;
  }
  addCoins(draft, coins);

  const streak = recordActivity(draft.profile, now);
  addCoins(draft, streak.milestoneCoins);
  draft.counters.freezesUsed += streak.freezesUsed;
  draft.counters.bestCombo = Math.max(draft.counters.bestCombo, bestCombo);

  const levelAfter = levelFromXp(draft.profile.xp);
  const levelUp = levelAfter > levelBefore ? { from: levelBefore, to: levelAfter } : null;
  if (levelUp) addCoins(draft, COIN_RULES.levelUp * (levelAfter - levelBefore));

  const quests = [];
  let allQuestsDone = false;
  for (const ev of [
    { type: 'lesson', score, xp: base.xp, isReview, passed: base.passed },
    { type: 'combo', value: bestCombo },
  ]) {
    const r = questEvent(draft, ev, game.quests, now);
    quests.push(...r.completed);
    allQuestsDone ||= r.allDone;
  }

  const achievements = checkAchievements(draft, game.achievements, now);
  return {
    xp: base.xp,
    passed: base.passed,
    coins: draft.profile.coins - coinsBefore,
    levelUp,
    streak: { current: draft.profile.streak.current, ...streak },
    heartGained,
    quests,
    allQuestsDone,
    achievements,
  };
}

/** Nach einem Kauf o. Ä.: neue Erfolge prüfen. */
export const settle = (draft, game, now) => checkAchievements(draft, game.achievements, now);
