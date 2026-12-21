// Baut aus einer Lektions-Beschreibung eine Liste von Übungen.
// Übungstypen: choice, match, translate, tiles, listen, gap, speak.

export function seededRng(seed = 1) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rng = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const sample = (list, n, rng) => shuffle(list, rng).slice(0, n);
const lc = (s) => String(s).toLowerCase();
const stripEnd = (s) => s.replace(/[.,!?;:]+$/u, '');
const tokenize = (s) => s.split(/\s+/).map(stripEnd).filter(Boolean);

let uid = 0;
const nextId = (type) => `${type}-${++uid}`;

/** Ablenker stufenweise: erst Wörter der Lektion, dann der Unit, dann alle anderen (je Stufe gemischt). */
function distractors(correctText, tiers, key, n, rng) {
  const seen = new Set([lc(correctText)]);
  const out = [];
  for (const tier of tiers) {
    for (const w of shuffle(tier, rng)) {
      const text = key(w);
      if (!seen.has(lc(text))) {
        seen.add(lc(text));
        out.push(text);
      }
      if (out.length === n) return out;
    }
  }
  return out;
}

function choiceForWord(word, dir, tiers, rng) {
  const toDe = dir === 'ro-de';
  const correct = toDe ? word.de[0] : word.ro;
  const options = shuffle(
    [correct, ...distractors(correct, tiers, (w) => (toDe ? w.de[0] : w.ro), 3, rng)],
    rng,
  );
  return {
    id: nextId('choice'),
    type: 'choice',
    dir,
    prompt: toDe ? word.ro : word.de[0],
    promptLang: toDe ? 'ro' : 'de',
    visual: word.visual,
    speak: toDe ? word.ro : null,
    options,
    answer: correct,
    wordIds: [word.id],
  };
}

function translateWord(word, dir, rng) {
  const toRo = dir === 'de-ro';
  return {
    id: nextId('translate'),
    type: 'translate',
    dir,
    prompt: toRo ? word.de[0] : word.ro,
    promptLang: toRo ? 'de' : 'ro',
    answerLang: toRo ? 'ro' : 'de',
    visual: word.visual,
    speak: toRo ? null : word.ro,
    accepted: toRo ? [word.ro] : word.de,
    // Wörter mit strict: Sonderzeichen gehören zur Grammatik (casa ≠ casă) – kein „fast richtig“
    strict: toRo && !!word.strict,
    wordIds: [word.id],
  };
}

function listenWord(word) {
  return { id: nextId('listen'), type: 'listen', speak: word.ro, accepted: [word.ro], hint: word.de[0], wordIds: [word.id] };
}

function matchExercise(words, rng) {
  return {
    id: nextId('match'),
    type: 'match',
    pairs: words.map((w) => ({ wordId: w.id, ro: w.ro, de: w.de[0] })),
    order: shuffle(words.map((w) => w.id), rng),
    wordIds: words.map((w) => w.id),
  };
}

function sentenceExercises(sentence, variant, allSentences, rng) {
  const roAccepted = [sentence.ro, ...(sentence.altRo ?? [])];
  const deAccepted = sentence.de;
  const roTokens = tokenize(sentence.ro);
  const deTokens = tokenize(sentence.de[0]);
  const others = allSentences.filter((s) => s.id !== sentence.id);
  const extra = (tokens, lang) => {
    const own = new Set(tokens.map(lc));
    const pool = others.flatMap((s) => tokenize(lang === 'ro' ? s.ro : s.de[0])).filter((t) => !own.has(lc(t)));
    return sample([...new Set(pool)], 2, rng);
  };
  const tilesRo = {
    id: nextId('tiles'),
    type: 'tiles',
    prompt: sentence.de[0],
    promptLang: 'de',
    answerLang: 'ro',
    tiles: shuffle([...roTokens, ...extra(roTokens, 'ro')], rng),
    accepted: roAccepted,
    speak: null,
    wordIds: [],
  };
  const tilesDe = {
    id: nextId('tiles'),
    type: 'tiles',
    prompt: sentence.ro,
    promptLang: 'ro',
    answerLang: 'de',
    tiles: shuffle([...deTokens, ...extra(deTokens, 'de')], rng),
    accepted: [sentence.de[0]],
    speak: sentence.ro,
    wordIds: [],
  };
  const typedDe = {
    id: nextId('translate'),
    type: 'translate',
    dir: 'ro-de',
    prompt: sentence.ro,
    promptLang: 'ro',
    answerLang: 'de',
    speak: sentence.ro,
    accepted: deAccepted,
    wordIds: [],
  };
  const typedRo = {
    id: nextId('translate'),
    type: 'translate',
    dir: 'de-ro',
    prompt: sentence.de[0],
    promptLang: 'de',
    answerLang: 'ro',
    accepted: roAccepted,
    wordIds: [],
  };
  return variant % 2 === 0 ? [tilesRo, typedDe] : [tilesDe, typedRo];
}

function gapExercise(g, rng) {
  return {
    id: nextId('gap'),
    type: 'gap',
    ro: g.ro,
    de: g.de,
    answer: g.answer,
    options: g.options ? shuffle(g.options, rng) : null,
    strict: true, // casa ≠ casă: hier sind Sonderzeichen Teil der Grammatik
    wordIds: [],
  };
}

function quizExercise(q, rng) {
  return {
    id: nextId('choice'),
    type: 'choice',
    dir: 'quiz',
    prompt: q.q,
    promptLang: 'de',
    options: shuffle(q.options, rng),
    answer: q.answer,
    explain: q.explain ?? '',
    wordIds: [],
  };
}

/**
 * @param content  Ergebnis von buildContent()
 * @param spec     { words:[ids], sentences:[ids], gaps:[], quiz:[], test?:bool, unitId? }
 * @param opts     { rng, audio (Hörübungen möglich), speech (Sprechübung), max }
 */
export function buildExercises(content, spec, opts = {}) {
  const rng = opts.rng ?? Math.random;
  const max = opts.max ?? 24;
  const lookup = (ids) => ids.map((id) => content.words.get(id)).filter(Boolean);

  let words = lookup(spec.words ?? []);
  let sentences = (spec.sentences ?? []).map((id) => content.sentences.get(id)).filter(Boolean);
  let gaps = spec.gaps ?? [];
  const quiz = spec.quiz ?? [];

  if (spec.test) {
    const unit = content.units.find((u) => u.id === spec.unitId);
    words = sample(unit.words.map((w) => content.words.get(w.id)), 12, rng);
    sentences = sample((unit.sentences ?? []).map((s) => content.sentences.get(s.id)), 3, rng);
    gaps = sample(unit.lessons.flatMap((l) => l.gaps ?? []), 2, rng);
  }

  // Ablenker kommen zuerst aus der Lektion, dann aus der Unit, dann aus allem anderen.
  const poolFor = (w) => {
    const same = words.filter((x) => x.id !== w.id);
    const unit = [...content.words.values()].filter((x) => x.unitId === w.unitId && x.id !== w.id);
    const all = [...content.words.values()].filter((x) => x.id !== w.id);
    return [same, unit, all];
  };

  const out = [];
  out.push(...quiz.map((q) => quizExercise(q, rng)));

  if (!spec.test) {
    words.forEach((w, i) => out.push(choiceForWord(w, i % 2 === 0 ? 'ro-de' : 'de-ro', poolFor(w), rng)));
  }

  for (let i = 0; i < words.length; i += 5) {
    const chunk = words.slice(i, i + 5);
    if (chunk.length >= 3) out.push(matchExercise(chunk, rng));
  }

  words.forEach((w, i) => {
    if (spec.test) {
      const kind = i % 3;
      if (kind === 0) out.push(choiceForWord(w, i % 2 === 0 ? 'ro-de' : 'de-ro', poolFor(w), rng));
      else if (kind === 1) out.push(opts.audio ? listenWord(w) : translateWord(w, 'de-ro', rng));
      else out.push(translateWord(w, i % 2 === 0 ? 'ro-de' : 'de-ro', rng));
      return;
    }
    const kind = i % 3;
    if (kind === 0) out.push(translateWord(w, 'de-ro', rng));
    else if (kind === 1) out.push(opts.audio ? listenWord(w) : translateWord(w, 'de-ro', rng));
    else out.push(translateWord(w, 'ro-de', rng));
  });

  const chosenSentences = sentences.length > 6 ? sample(sentences, 6, rng) : sentences;
  const poolSentences = sentences.length ? sentences : [];
  chosenSentences.forEach((s, i) => out.push(...sentenceExercises(s, i, poolSentences, rng)));

  out.push(...gaps.map((g) => gapExercise(g, rng)));

  if (opts.speech && words.length) {
    const w = words[Math.floor(rng() * words.length)];
    out.push({ id: nextId('speak'), type: 'speak', ro: w.ro, accepted: [w.ro], hint: w.de[0], wordIds: [w.id] });
  }

  // Länge begrenzen, ohne Quiz/Match/Lücken zu verlieren: zuerst Übungen mit Wiederholungscharakter kürzen.
  let result = out;
  if (out.length > max) {
    const keep = out.filter((e) => ['gap', 'match'].includes(e.type) || e.dir === 'quiz');
    const rest = out.filter((e) => !keep.includes(e));
    const room = Math.max(0, max - keep.length);
    const kept = new Set(rest.slice(0, room));
    result = out.filter((e) => keep.includes(e) || kept.has(e));
  }
  return orderForLearning(result);
}

/** Ablauf-Reihenfolge innerhalb einer Lektion: erst leicht (Auswahl), dann tippen, dann Sätze. */
export function orderForLearning(exercises) {
  const rank = { choice: 0, match: 1, listen: 2, translate: 3, tiles: 4, gap: 5, speak: 6 };
  const quizFirst = exercises.filter((e) => e.dir === 'quiz');
  const rest = exercises.filter((e) => e.dir !== 'quiz');
  return [...quizFirst, ...rest.map((e, i) => ({ e, i })).sort((a, b) => rank[a.e.type] - rank[b.e.type] || a.i - b.i).map((x) => x.e)];
}
