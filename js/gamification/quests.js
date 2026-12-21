// Tägliche Quests: 3 pro Tag, pro Tag deterministisch gewählt, Belohnung sofort beim Erfüllen.
import { dayKey } from '../learning.js';
import { dayNumber } from './streak.js';
import { seededRng, shuffle } from '../exercise-builder.js';
import { addCoins } from './coins.js';

/** Stellt sicher, dass draft.quests für den heutigen Tag existiert. Gibt true zurück, wenn neu erzeugt. */
export function ensureQuests(draft, now, data) {
  const key = dayKey(now);
  if (draft.quests.day === key && Array.isArray(draft.quests.list)) return false;
  const rng = seededRng(dayNumber(key) * 7919);
  const picked = [];
  const metrics = new Set();
  for (const q of shuffle(data.pool, rng)) {
    if (metrics.has(q.metric)) continue; // verschiedene Arten von Quests
    metrics.add(q.metric);
    picked.push(q);
    if (picked.length === data.perDay) break;
  }
  draft.quests = { day: key, list: picked.map((q) => ({ id: q.id, progress: 0, done: false })), bonusDone: false };
  return true;
}

export const questDef = (data, id) => data.pool.find((q) => q.id === id);

/**
 * events: {type:'answer', ok} | {type:'lesson', score, xp, isReview, passed} | {type:'combo', value}
 * Gibt { completed:[Quest-Definitionen], allDone:boolean } zurück und zahlt Belohnungen aus.
 */
export function questEvent(draft, ev, data, now) {
  ensureQuests(draft, now, data);
  const completed = [];
  for (const entry of draft.quests.list) {
    if (entry.done) continue;
    const def = questDef(data, entry.id);
    if (!def) continue;
    switch (def.metric) {
      case 'correct':
        if (ev.type === 'answer' && ev.ok) entry.progress += 1;
        break;
      case 'lessons':
        if (ev.type === 'lesson' && !ev.isReview && ev.passed) entry.progress += 1;
        break;
      case 'xp':
        if (ev.type === 'lesson') entry.progress += ev.xp;
        break;
      case 'perfect':
        if (ev.type === 'lesson' && !ev.isReview && ev.passed && ev.score === 1) entry.progress += 1;
        break;
      case 'review':
        if (ev.type === 'lesson' && ev.isReview) entry.progress += 1;
        break;
      case 'combo':
        if (ev.type === 'combo') entry.progress = Math.max(entry.progress, ev.value);
        break;
    }
    if (entry.progress >= def.goal) {
      entry.progress = def.goal;
      entry.done = true;
      addCoins(draft, def.reward);
      draft.counters.questsDone += 1;
      completed.push(def);
    }
  }
  let allDone = false;
  if (!draft.quests.bonusDone && draft.quests.list.length && draft.quests.list.every((e) => e.done)) {
    draft.quests.bonusDone = true;
    draft.counters.allQuestDays += 1;
    addCoins(draft, data.allDoneBonus);
    allDone = true;
  }
  return { completed, allDone };
}
