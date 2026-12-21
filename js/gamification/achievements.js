// Erfolge (Badges): Definitionen stehen in data/achievements.json. Belohnung in Münzen beim Freischalten.
import { levelFromXp } from './levels.js';
import { learnedWordCount } from '../learning.js';
import { addCoins } from './coins.js';

/** Alle Messwerte, aus denen Erfolge berechnet werden. */
export function metrics(save) {
  const progress = save.progress;
  const done = Object.entries(progress).filter(([, p]) => p.status === 'done').map(([id]) => id);
  return {
    lessonsDone: done.filter((id) => !id.endsWith('-test')).length,
    perfectLessons: save.counters.perfectLessons,
    streakBest: save.profile.streak.best,
    level: levelFromXp(save.profile.xp),
    xp: save.profile.xp,
    wordsLearned: learnedWordCount(save.words),
    bestCombo: save.counters.bestCombo,
    reviewsDone: save.counters.reviewsDone,
    itemsBought: save.counters.itemsBought,
    coinsEarned: save.counters.coinsEarned,
    questsDone: save.counters.questsDone,
    allQuestDays: save.counters.allQuestDays,
    heartsLost: save.counters.heartsLost,
    itemsOwned: Math.max(0, save.inventory.owned.length - 1), // ohne das Standard-Fell
    tracht:
      save.inventory.equipped.outfit === 'outfit-ia' &&
      save.inventory.equipped.hat === 'hat-caciula' &&
      save.inventory.equipped.extra === 'extra-martisor'
        ? 1
        : 0,
    testsDone: done.filter((id) => id.endsWith('-test')),
  };
}

export function metricValue(m, metric) {
  if (metric.startsWith('test:')) return m.testsDone.includes(`${metric.slice(5)}-test`) ? 1 : 0;
  return m[metric] ?? 0;
}

/** Schaltet erreichte Erfolge frei (einmalig), zahlt Münzen aus und gibt die neuen Erfolge zurück. */
export function checkAchievements(draft, defs, now) {
  const unlocked = [];
  for (let pass = 0; pass < 3; pass++) {
    // Münzen aus Erfolgen können weitere Erfolge (z. B. „100 Lei“) auslösen
    const m = metrics(draft);
    let any = false;
    for (const a of defs) {
      if (draft.achievements[a.id]) continue;
      if (metricValue(m, a.metric) >= a.target) {
        draft.achievements[a.id] = { unlockedAt: now };
        addCoins(draft, a.reward);
        unlocked.push(a);
        any = true;
      }
    }
    if (!any) break;
  }
  return unlocked;
}
