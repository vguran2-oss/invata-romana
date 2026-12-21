// Aussprache (Web Speech API, ro-RO) mit sauberem Fallback. Nichts darf hier abstürzen.

const hasTTS = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';

let voicesPromise = null;

export function loadVoices(timeout = 1500) {
  if (!hasTTS()) return Promise.resolve([]);
  if (!voicesPromise) {
    voicesPromise = new Promise((resolve) => {
      const synth = window.speechSynthesis;
      const done = () => resolve(synth.getVoices());
      const now = synth.getVoices();
      if (now.length) return resolve(now);
      const timer = setTimeout(done, timeout);
      synth.addEventListener?.('voiceschanged', () => {
        clearTimeout(timer);
        done();
      }, { once: true });
    });
  }
  return voicesPromise;
}

export function findRomanianVoice(voices) {
  return voices.find((v) => /^ro([-_]|$)/i.test(v.lang)) ?? null;
}

/** Was kann dieses Gerät? { tts, roVoice, stt } */
export async function detectAudio() {
  const voices = await loadVoices();
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  return { tts: hasTTS(), roVoice: !!findRomanianVoice(voices), stt: !!SR };
}

/** Spricht Text. Gibt immer ein Promise zurück, das auch bei Fehlern/ohne Stimme sauber endet. */
export function speak(text, { rate = 0.9 } = {}) {
  return new Promise(async (resolve) => {
    try {
      if (!hasTTS() || !text) return resolve(false);
      const synth = window.speechSynthesis;
      synth.cancel();
      const voice = findRomanianVoice(await loadVoices());
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ro-RO';
      if (voice) u.voice = voice;
      u.rate = rate;
      u.onend = () => resolve(true);
      u.onerror = () => resolve(false);
      synth.speak(u);
      setTimeout(() => resolve(true), 8000); // Sicherheitsnetz, falls onend nie feuert
    } catch {
      resolve(false);
    }
  });
}

export function stopSpeaking() {
  try {
    if (hasTTS()) window.speechSynthesis.cancel();
  } catch {
    /* egal */
  }
}

/** Einmalige Spracherkennung (ro-RO). onResult(transcripts[]), onError(msg). Gibt stop() zurück. */
export function recognize({ onResult, onError, onEnd }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    onError?.('Spracherkennung wird von diesem Browser nicht unterstützt.');
    return () => {};
  }
  const rec = new SR();
  rec.lang = 'ro-RO';
  rec.maxAlternatives = 5;
  rec.interimResults = false;
  rec.onresult = (e) => onResult?.([...e.results[0]].map((r) => r.transcript));
  rec.onerror = (e) => onError?.(e.error === 'not-allowed' ? 'Mikrofon-Zugriff wurde nicht erlaubt.' : 'Das habe ich nicht verstanden.');
  rec.onend = () => onEnd?.();
  try {
    rec.start();
  } catch (e) {
    onError?.('Spracherkennung konnte nicht gestartet werden.');
  }
  return () => {
    try {
      rec.stop();
    } catch {
      /* egal */
    }
  };
}
