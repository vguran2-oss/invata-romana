// Lädt die Spieldaten (Erfolge, Quests, Shop) und prüft sie.
const defaultFetcher = async (path) => {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
};

export async function loadGameData(fetcher = defaultFetcher, base = 'data/') {
  const [a, q, s] = await Promise.all([fetcher(base + 'achievements.json'), fetcher(base + 'quests.json'), fetcher(base + 'shop.json')]);
  return { achievements: a.achievements, quests: q, shop: s };
}

const KNOWN_METRICS = new Set([
  'lessonsDone', 'perfectLessons', 'streakBest', 'level', 'xp', 'wordsLearned', 'bestCombo',
  'reviewsDone', 'itemsBought', 'coinsEarned', 'questsDone', 'allQuestDays', 'heartsLost',
  'itemsOwned', 'tracht',
]);
const QUEST_METRICS = new Set(['lessons', 'xp', 'correct', 'perfect', 'combo', 'review']);

export function validateGameData(game) {
  const problems = [];
  const bad = (m) => problems.push(m);
  const ids = new Set();
  if (game.achievements.length < 20) bad(`Nur ${game.achievements.length} Erfolge (mindestens 20)`);
  for (const a of game.achievements) {
    if (ids.has(a.id)) bad(`${a.id}: doppelte Erfolgs-ID`);
    ids.add(a.id);
    if (!a.title || !a.desc || !a.icon) bad(`${a.id}: Titel/Beschreibung/Icon fehlt`);
    if (!(a.target > 0) || !(a.reward >= 0)) bad(`${a.id}: target/reward ungültig`);
    if (!KNOWN_METRICS.has(a.metric) && !/^test:u\d+$/.test(a.metric)) bad(`${a.id}: unbekannte Metrik ${a.metric}`);
  }
  const qids = new Set();
  for (const q of game.quests.pool) {
    if (qids.has(q.id)) bad(`${q.id}: doppelte Quest-ID`);
    qids.add(q.id);
    if (!QUEST_METRICS.has(q.metric)) bad(`${q.id}: unbekannte Quest-Metrik ${q.metric}`);
    if (!(q.goal > 0) || !(q.reward > 0)) bad(`${q.id}: goal/reward ungültig`);
  }
  if (new Set(game.quests.pool.map((q) => q.metric)).size < game.quests.perDay) bad('Zu wenige verschiedene Quest-Arten');
  for (const it of game.shop.consumables) {
    if (!it.id || !(it.price > 0) || !it.title) bad(`Shop-Artikel ${it.id}: ungültig`);
  }
  // Avatar-Items
  const slotIds = new Set((game.shop.slots ?? []).map((s) => s.id));
  const itemIds = new Set();
  for (const it of game.shop.items ?? []) {
    if (itemIds.has(it.id)) bad(`${it.id}: doppelte Item-ID`);
    itemIds.add(it.id);
    if (!slotIds.has(it.slot)) bad(`${it.id}: unbekannter Slot ${it.slot}`);
    if (!it.title || !it.icon) bad(`${it.id}: Titel/Icon fehlt`);
    if (!(it.price >= 0)) bad(`${it.id}: Preis ungültig`);
  }
  for (const s of game.shop.slots ?? []) {
    if (!(game.shop.items ?? []).some((i) => i.slot === s.id)) bad(`Slot ${s.id} hat keine Items`);
  }
  const fur = (game.shop.items ?? []).find((i) => i.id === 'fur-brown');
  if (!fur || fur.price !== 0) bad('fur-brown (Standard-Fell) muss existieren und kostenlos sein');
  return problems;
}
