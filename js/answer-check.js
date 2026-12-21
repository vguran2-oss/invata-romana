// Antwortprüfung: Groß-/Kleinschreibung und Satzzeichen egal, Diakritika-Toleranz,
// mehrere richtige Antworten, kleine Tippfehler (Levenshtein).

const CEDILLA = { ş: 'ș', Ş: 'Ș', ţ: 'ț', Ţ: 'Ț' };

/** Vereinheitlicht Text für den Vergleich (behält Diakritika). */
export function normalize(text) {
  let s = String(text ?? '').normalize('NFC');
  s = s.replace(/[şŞţŢ]/g, (c) => CEDILLA[c]); // Cedille -> Komma unter dem Buchstaben
  s = s.toLowerCase();
  s = s.replace(/[’‘`´]/g, "'");
  // Satzzeichen weg; Bindestrich INNEN von Wörtern bleibt (s-a, mi-e, scuzați-mă)
  s = s.replace(/[.,!?;:"„“”‚«»…()\[\]¿¡/\\]/g, ' ');
  s = s.replace(/[–—]/g, ' ');
  s = s.replace(/(^|\s)-+|-+(?=\s|$)/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

/** Entfernt alle Akzente/Umlaute: ă→a, ș→s, ü→u, ß→ss … (für "fast richtig"). */
export function fold(text, lang = 'ro') {
  let s = normalize(text).replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '');
  // Deutsch: "fuer"/"für" und "fur" sollen gleich behandelt werden
  if (lang === 'de') s = s.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
  return s;
}

const DE_ARTICLE = /^(der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines)\s+/;

/** Entfernt einen führenden deutschen Artikel (Eingabe bereits normalisiert). */
export function stripGermanArticle(text) {
  return text.replace(DE_ARTICLE, '');
}

export function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** Erlaubte Tippfehler abhängig von der Länge (kurze Wörter: keine Toleranz). */
export function typoTolerance(len) {
  if (len <= 4) return 0;
  if (len <= 8) return 1;
  if (len <= 16) return 2;
  return 3;
}

/**
 * Prüft eine Eingabe gegen eine oder mehrere richtige Antworten.
 * @returns {{result:'correct'|'almost'|'wrong', expected:string, hint:string}}
 *   'almost' zählt als richtig, zeigt aber einen Hinweis.
 * @param {object} opts  strict: Diakritika/Tippfehler sind echte Fehler (z. B. casa ≠ casă)
 *                       lang: 'ro' (Standard) oder 'de' – steuert die Akzent-/Umlaut-Toleranz
 */
export function checkAnswer(input, accepted, opts = {}) {
  const list = (Array.isArray(accepted) ? accepted : [accepted]).filter((a) => a != null && a !== '');
  const expected = list[0] ?? '';
  const n = normalize(input);
  if (!n) return { result: 'wrong', expected, hint: '' };

  for (const a of list) if (normalize(a) === n) return { result: 'correct', expected: a, hint: '' };

  const lang = opts.lang || 'ro';
  const f = fold(input, lang);
  for (const a of list) {
    if (fold(a, lang) === f) {
      return opts.strict
        ? { result: 'wrong', expected: a, hint: 'Achte auf die Sonderzeichen (ă, â, î, ș, ț).' }
        : { result: 'almost', expected: a, hint: `Fast richtig – achte auf die Sonderzeichen: ${a}` };
    }
  }

  // Deutsch: Artikel weggelassen ("Junge" statt "der Junge") = fast richtig, mit Hinweis auf den Artikel.
  if (lang === 'de' && !opts.strict) {
    for (const a of list) {
      const bare = stripGermanArticle(normalize(a));
      if (bare !== normalize(a) && fold(bare, 'de') === f) {
        return { result: 'almost', expected: a, hint: `Fast richtig – mit Artikel: ${a}` };
      }
    }
  }

  if (!opts.strict) {
    let best = null;
    const inArticle = lang === 'de' ? (n.match(DE_ARTICLE)?.[1] ?? '') : '';
    for (const a of list) {
      // Ein anderer deutscher Artikel ist ein echter Fehler (der/die/das), kein Tippfehler.
      if (lang === 'de' && (normalize(a).match(DE_ARTICLE)?.[1] ?? '') !== inArticle) continue;
      const fa = fold(a, lang);
      const d = levenshtein(f, fa);
      if (d <= typoTolerance(fa.length) && (!best || d < best.d)) best = { a, d };
    }
    if (best) return { result: 'almost', expected: best.a, hint: `Kleiner Tippfehler – richtig: ${best.a}` };
  }
  return { result: 'wrong', expected, hint: '' };
}

/** Wort-Bausteine: nur exakter Vergleich (nach Normalisierung), aber mehrere Lösungen möglich. */
export function checkTiles(tokens, accepted) {
  return checkAnswer(tokens.join(' '), accepted, { strict: true });
}

export const countsAsCorrect = (result) => result === 'correct' || result === 'almost';
