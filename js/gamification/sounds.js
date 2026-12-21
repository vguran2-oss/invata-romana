// Kleine Sound-Effekte, direkt per Web Audio erzeugt (keine Dateien nötig). Abschaltbar in den Einstellungen.
let ctx = null;

function audioCtx() {
  if (ctx) return ctx;
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

function tone(c, freq, start, dur, { type = 'sine', gain = 0.12, slideTo = null } = {}) {
  const t0 = c.currentTime + start;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(c.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

const SOUNDS = {
  correct: (c) => {
    tone(c, 660, 0, 0.12);
    tone(c, 880, 0.1, 0.18);
  },
  almost: (c) => tone(c, 600, 0, 0.2, { type: 'triangle' }),
  wrong: (c) => tone(c, 220, 0, 0.28, { type: 'sawtooth', gain: 0.08, slideTo: 140 }),
  heart: (c) => tone(c, 330, 0, 0.35, { type: 'square', gain: 0.06, slideTo: 110 }),
  coin: (c) => {
    tone(c, 988, 0, 0.08, { type: 'square', gain: 0.06 });
    tone(c, 1319, 0.08, 0.18, { type: 'square', gain: 0.06 });
  },
  complete: (c) => [523, 659, 784, 1047].forEach((f, i) => tone(c, f, i * 0.11, 0.25, { type: 'triangle' })),
  levelup: (c) => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(c, f, i * 0.12, 0.3, { type: 'triangle', gain: 0.14 })),
  badge: (c) => [784, 988, 1175].forEach((f, i) => tone(c, f, i * 0.1, 0.22)),
};

/** Spielt einen Sound. Tut nichts, wenn deaktiviert oder nicht möglich. Wirft nie. */
export function playSound(name, enabled = true) {
  if (!enabled) return;
  try {
    const c = audioCtx();
    if (!c || !SOUNDS[name]) return;
    if (c.state === 'suspended') c.resume();
    SOUNDS[name](c);
  } catch {
    /* Sound ist nie wichtig genug, um abzustürzen */
  }
}
