// Lernfortschritt auf dem Spielstand: SRS-Karten, Statistik, Lektionen, Freischaltung, Wiederholung.
import { newCard, review, QUALITY, dueWordIds, weakestWordIds } from './srs.js';

export const PASS_SCORE = 0.7; // Abschlusstest bestanden ab 70 % beim ersten Versuch

export function dayKey(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function dayStats(draft, now) {
  const days = draft.stats.days;
  const k = dayKey(now);
  days[k] ??= { xp: 0, correct: 0, wrong: 0, seconds: 0, byTopic: {} };
  return days[k];
}

/**
 * Verbucht EINE beantwortete Aufgabe: SRS-Karten der beteiligten Wörter + Tagesstatistik.
 * @param outcome  { result:'correct'|'almost'|'wrong', wordResults?: {wordId: 'correct'|'almost'|'wrong'} }
 * @param ctx      { now, sessionWords: Map, topicOf(wordId) }
 * Pro Wort und Sitzung zählt nur die ERSTE Antwort als Wiederholung; ein späterer Fehler
 * nach einer richtigen Antwort zählt zusätzlich als Vergessen.
 */
export function applyAnswer(draft, exercise, outcome, ctx) {
  const { now, sessionWords } = ctx;
  const ok = outcome.result !== 'wrong';
  const day = dayStats(draft, now);
  if (ok) day.correct += 1;
  else day.wrong += 1;

  const topics = new Set();
  for (const id of exercise.wordIds ?? []) {
    const res = outcome.wordResults?.[id] ?? outcome.result;
    const state = sessionWords.get(id);
    const wordOk = res !== 'wrong';
    if (!state || (!wordOk && !state.lapsed)) {
      draft.words[id] = review(draft.words[id] ?? newCard(now), QUALITY[res], now);
      sessionWords.set(id, { lapsed: !wordOk });
    }
    const topic = ctx.topicOf?.(id);
    if (topic) {
      topics.add(topic);
      day.byTopic[topic] ??= { c: 0, w: 0 };
      day.byTopic[topic][wordOk ? 'c' : 'w'] += 1;
    }
  }
  return draft;
}

export function xpForLesson(score) {
  return Math.round(10 + 10 * score);
}

/** Schließt eine Lektion ab. Abschlusstests gelten nur ab PASS_SCORE als bestanden. */
export function completeLesson(draft, lesson, { score, seconds, now }) {
  const xp = xpForLesson(score);
  const passed = !lesson.test || score >= PASS_SCORE;
  const prev = draft.progress[lesson.id] ?? { status: 'open', bestScore: 0, attempts: 0 };
  draft.progress[lesson.id] = {
    status: passed || prev.status === 'done' ? 'done' : 'open',
    bestScore: Math.max(prev.bestScore, score),
    attempts: prev.attempts + 1,
    completedAt: passed ? now : (prev.completedAt ?? null),
  };
  draft.profile.xp += xp;
  const day = dayStats(draft, now);
  day.xp += xp;
  day.seconds += seconds;
  return { xp, passed };
}

/** Wiederholungs-Lektion: etwas weniger XP, keine Freischaltung. */
export function completeReview(draft, { score, seconds, now }) {
  const xp = Math.round(5 + 5 * score);
  draft.profile.xp += xp;
  const day = dayStats(draft, now);
  day.xp += xp;
  day.seconds += seconds;
  return { xp, passed: true };
}

export const isDone = (progress, lessonId) => progress[lessonId]?.status === 'done';

/** Lernpfad ist linear: eine Lektion ist frei, wenn die vorherige abgeschlossen ist. */
export function isUnlocked(content, progress, lessonId) {
  const entry = content.lessonById.get(lessonId);
  if (!entry) return false;
  if (entry.order === 0) return true;
  return isDone(progress, content.lessons[entry.order - 1].lesson.id);
}

export function nextLesson(content, progress) {
  return content.lessons.find((e) => !isDone(progress, e.lesson.id)) ?? null;
}

/** Fällige Wörter zuerst, dann schwächste Wörter zum Auffüllen (nur Wörter, die es in den Inhalten gibt). */
export function reviewCandidates(content, words, now, limit = 8) {
  const known = (id) => content.words.has(id);
  const due = dueWordIds(words, now).filter(known);
  const picked = due.slice(0, limit);
  if (picked.length < limit) {
    for (const id of weakestWordIds(words, limit * 2)) {
      if (picked.length >= limit) break;
      if (known(id) && !picked.includes(id)) picked.push(id);
    }
  }
  return picked;
}

export const dueCount = (content, words, now) => dueWordIds(words, now).filter((id) => content.words.has(id)).length;

export function learnedWordCount(words) {
  return Object.values(words).filter((c) => c.reps >= 1).length;
}
