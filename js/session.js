// Ablauf einer Lektion (rein logisch, ohne UI). Falsche Aufgaben kommen gezielt wieder.
export const MAX_TRIES = 3; // eine Aufgabe wird höchstens 3-mal gestellt
export const RETRY_GAP = 3; // ... und kommt nach etwa 3 weiteren Aufgaben wieder dran

export class LessonSession {
  constructor(exercises, { startedAt = Date.now() } = {}) {
    this.items = exercises.map((ex) => ({ ex, tries: 0, firstTry: null, passed: false }));
    this.queue = [...this.items];
    this.completed = 0;
    this.startedAt = startedAt;
    this.answers = 0;
    this.wrongAnswers = 0;
    this.combo = 0;
    this.bestCombo = 0;
  }

  get total() {
    return this.items.length;
  }

  get done() {
    return this.queue.length === 0;
  }

  current() {
    return this.queue[0]?.ex ?? null;
  }

  /** result: 'correct' | 'almost' | 'wrong'. Gibt zurück, ob die Aufgabe später erneut kommt. */
  answer(result) {
    const item = this.queue.shift();
    if (!item) throw new Error('Keine Aufgabe offen');
    const ok = result === 'correct' || result === 'almost';
    item.tries += 1;
    this.answers += 1;
    if (item.firstTry === null) item.firstTry = ok;
    if (ok) {
      item.passed = true;
      this.completed += 1;
      this.combo += 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      return { retry: false, ok };
    }
    this.wrongAnswers += 1;
    this.combo = 0;
    if (item.tries >= MAX_TRIES) {
      this.completed += 1; // aufgegeben, damit die Lektion nicht endlos läuft
      return { retry: false, ok };
    }
    this.queue.splice(Math.min(RETRY_GAP, this.queue.length), 0, item);
    return { retry: true, ok };
  }

  /** Anteil der Aufgaben, die beim ersten Versuch richtig waren (0–1). */
  get score() {
    if (!this.items.length) return 1;
    return this.items.filter((i) => i.firstTry === true).length / this.items.length;
  }

  get progress() {
    return this.total ? this.completed / this.total : 1;
  }

  summary(now = Date.now()) {
    return {
      total: this.total,
      score: this.score,
      firstTryCorrect: this.items.filter((i) => i.firstTry === true).length,
      wrongAnswers: this.wrongAnswers,
      bestCombo: this.bestCombo,
      seconds: Math.max(0, Math.round((now - this.startedAt) / 1000)),
      weakExercises: this.items.filter((i) => i.firstTry === false).map((i) => i.ex),
    };
  }
}
