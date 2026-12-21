// Lädt die Lerninhalte aus /data/units/ und baut Nachschlage-Tabellen. Enthält auch die Inhalts-Validierung.

const defaultFetcher = async (path) => {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
};

/** @param fetcher async (relativerPfad) => JSON  (in Tests durch Dateizugriff ersetzbar) */
export async function loadContent(fetcher = defaultFetcher, base = 'data/units/') {
  const index = await fetcher(base + 'index.json');
  const units = [];
  for (const file of index.units) units.push(await fetcher(base + file));
  return buildContent(units);
}

export function buildContent(units) {
  const words = new Map();
  const sentences = new Map();
  const lessons = []; // linear geordnet über alle Units: Reihenfolge des Lernpfads
  const lessonById = new Map();
  for (const unit of units) {
    for (const w of unit.words) words.set(w.id, { ...w, unitId: unit.id, topic: unit.topic });
    for (const s of unit.sentences ?? []) sentences.set(s.id, { ...s, unitId: unit.id, topic: unit.topic });
  }
  for (const unit of units) {
    unit.lessons.forEach((lesson, i) => {
      const entry = { lesson, unit, indexInUnit: i, order: lessons.length };
      lessons.push(entry);
      lessonById.set(lesson.id, entry);
    });
  }
  return { units, words, sentences, lessons, lessonById };
}

const CEDILLA = /[şţŞŢãÃ]/;
const strings = (value) => {
  const out = [];
  (function walk(v) {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  })(value);
  return out;
};

/** Prüft alle Inhalte. Gibt eine Liste von Problemen zurück (leer = alles in Ordnung). */
export function validateContent(units) {
  const problems = [];
  const bad = (msg) => problems.push(msg);
  const unitIds = new Set();
  const wordIds = new Set();
  const sentenceIds = new Set();
  const lessonIds = new Set();

  for (const unit of units) {
    if (unitIds.has(unit.id)) bad(`${unit.id}: doppelte Unit-ID`);
    unitIds.add(unit.id);
    for (const w of unit.words) {
      if (wordIds.has(w.id)) bad(`${w.id}: doppelte Wort-ID`);
      wordIds.add(w.id);
    }
    for (const s of unit.sentences ?? []) {
      if (sentenceIds.has(s.id)) bad(`${s.id}: doppelte Satz-ID`);
      sentenceIds.add(s.id);
    }
  }

  for (const unit of units) {
    const where = unit.id;
    for (const text of strings(unit)) {
      if (CEDILLA.test(text)) bad(`${where}: falsches Sonderzeichen (Cedille/ã) in „${text.slice(0, 40)}“`);
    }
    if (!unit.title || !unit.goal || !unit.tip?.html) bad(`${where}: Titel, Ziel oder Tipp-Karte fehlt`);

    for (const w of unit.words) {
      if (!w.id.startsWith(unit.id + '-')) bad(`${w.id}: ID passt nicht zur Unit ${unit.id}`);
      if (typeof w.ro !== 'string' || !w.ro.trim()) bad(`${w.id}: ro fehlt`);
      if (!Array.isArray(w.de) || !w.de.length || w.de.some((d) => typeof d !== 'string' || !d.trim())) {
        bad(`${w.id}: de muss eine nicht-leere Liste sein`);
      }
    }
    for (const s of unit.sentences ?? []) {
      if (!s.ro || !Array.isArray(s.de) || !s.de.length) bad(`${s.id}: ro/de unvollständig`);
    }

    const lessons = unit.lessons;
    const normal = lessons.filter((l) => !l.test);
    const tests = lessons.filter((l) => l.test);
    if (normal.length < 4 || normal.length > 6) bad(`${where}: ${normal.length} Lektionen (erlaubt: 4–6)`);
    if (tests.length !== 1) bad(`${where}: genau ein Abschluss-Test nötig`);

    const used = new Set();
    for (const l of lessons) {
      if (lessonIds.has(l.id)) bad(`${l.id}: doppelte Lektions-ID`);
      lessonIds.add(l.id);
      if (!l.title) bad(`${l.id}: Titel fehlt`);
      if (l.test) continue;
      if (!l.words?.length) bad(`${l.id}: keine Wörter`);
      if (!l.tip?.html) bad(`${l.id}: Tipp-Karte fehlt`);
      for (const id of l.words ?? []) {
        if (!wordIds.has(id)) bad(`${l.id}: unbekanntes Wort ${id}`);
        used.add(id);
      }
      for (const id of l.sentences ?? []) if (!sentenceIds.has(id)) bad(`${l.id}: unbekannter Satz ${id}`);
      for (const g of l.gaps ?? []) {
        if ((g.ro.match(/___/g) || []).length !== 1) bad(`${l.id}: Lücke braucht genau ein ___ in „${g.ro}“`);
        if (!g.answer?.length) bad(`${l.id}: Lücke ohne Antwort`);
        if (g.options && g.answer.some((a) => !g.options.includes(a))) bad(`${l.id}: Antwort nicht in options („${g.ro}“)`);
        if (!g.de) bad(`${l.id}: Lücke ohne deutsche Übersetzung`);
      }
      for (const q of l.quiz ?? []) {
        if (!q.options?.includes(q.answer)) bad(`${l.id}: Quiz-Antwort nicht in options („${q.q}“)`);
        if (new Set(q.options).size !== q.options.length) bad(`${l.id}: doppelte Quiz-Optionen`);
      }
    }
    for (const w of unit.words) if (!used.has(w.id)) bad(`${w.id}: Wort kommt in keiner Lektion vor`);
  }
  return problems;
}
