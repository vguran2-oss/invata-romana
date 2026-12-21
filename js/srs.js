// Spaced Repetition nach SM-2. Zeiten in Millisekunden, Intervalle in Tagen.
export const MIN = 60 * 1000;
export const DAY = 24 * 60 * MIN;
export const RETRY_DELAY = 10 * MIN; // falsche Wörter kommen schon nach 10 Minuten wieder dran

export function newCard(now = Date.now()) {
  return { ease: 2.5, interval: 0, reps: 0, lapses: 0, due: now, seen: 0, history: [] };
}

/**
 * quality: 0–5 (≥3 = erinnert). Unsere Zuordnung: richtig=4, fast richtig=3, falsch=1.
 * Gibt eine NEUE Karte zurück.
 */
export function review(card, quality, now = Date.now()) {
  const c = { ...newCard(now), ...card, history: [...(card?.history ?? [])] };
  c.seen += 1;
  c.history = [...c.history, quality >= 3 ? 1 : 0].slice(-10);
  if (quality < 3) {
    c.reps = 0;
    c.lapses += 1;
    c.interval = 0;
    c.due = now + RETRY_DELAY;
    c.ease = Math.max(1.3, c.ease - 0.2);
  } else {
    c.reps += 1;
    if (c.reps === 1) c.interval = 1;
    else if (c.reps === 2) c.interval = 6;
    else c.interval = Math.max(1, Math.round(c.interval * c.ease));
    c.ease = Math.max(1.3, c.ease + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
    c.due = now + c.interval * DAY;
  }
  return c;
}

export const QUALITY = { correct: 4, almost: 3, wrong: 1 };

export function accuracy(card) {
  const h = card?.history ?? [];
  return h.length ? h.reduce((a, b) => a + b, 0) / h.length : 1;
}

/** Fällige Wörter, die am längsten überfälligen zuerst. */
export function dueWordIds(words, now = Date.now()) {
  return Object.entries(words)
    .filter(([, c]) => c.due <= now)
    .sort((a, b) => a[1].due - b[1].due)
    .map(([id]) => id);
}

/** Schwächste Wörter: niedrige Trefferquote, viele Fehler, niedriger Ease. */
export function weakestWordIds(words, limit = 10) {
  return Object.entries(words)
    .filter(([, c]) => c.seen > 0)
    .map(([id, c]) => ({ id, score: accuracy(c) * 10 + c.ease - c.lapses * 0.5 }))
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((x) => x.id);
}
