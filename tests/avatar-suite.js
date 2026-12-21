import { test, assert } from './harness.js';
import { defaultSave, migrate, SCHEMA_VERSION } from '../js/migrations.js';
import { avatarSVG, ITEM_RENDERERS, FURS } from '../js/avatar/layers.js';
import { buyItem, equipItem, unequipSlot, buyAndEquip, lookOf, owns } from '../js/avatar/inventory.js';
import { loadGameData, validateGameData } from '../js/gamification/data.js';
import { checkAchievements, metrics } from '../js/gamification/achievements.js';

const isNode = typeof process !== 'undefined' && !!process.versions?.node;
async function fetcher(path) {
  if (isNode) {
    const { readFile } = await import('node:fs/promises');
    const { fileURLToPath } = await import('node:url');
    return JSON.parse(await readFile(fileURLToPath(new URL('../' + path, import.meta.url)), 'utf8'));
  }
  return (await fetch('../' + path)).json();
}
let gp;
const getGame = () => (gp ??= loadGameData(fetcher));

/** Einfache Wohlgeformtheits-Prüfung für SVG/XML (Tags sauber verschachtelt). */
function balanced(svg) {
  const stack = [];
  const re = /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g;
  let m;
  while ((m = re.exec(svg))) {
    const [, close, name, , self] = m;
    if (close) {
      if (stack.pop() !== name) return false;
    } else if (!self) stack.push(name);
  }
  return stack.length === 0;
}

const NOW = 1_800_000_000_000;

test('Avatar: jedes Item aus shop.json hat eine Grafik, jede Grafik ein Item', async () => {
  const game = await getGame();
  assert.deepEqual(validateGameData(game), []);
  const ids = game.shop.items.map((i) => i.id);
  for (const id of ids) assert.ok(ITEM_RENDERERS[id] || FURS[id], `keine Grafik für ${id}`);
  for (const id of [...Object.keys(ITEM_RENDERERS), ...Object.keys(FURS)]) assert.ok(ids.includes(id), `Grafik ${id} fehlt im Shop`);
  assert.ok(game.shop.items.length >= 20, 'mindestens 20 Items');
});

test('Avatar: jedes Item rendert wohlgeformtes SVG (einzeln und alle Slots zugleich)', async () => {
  const game = await getGame();
  for (const item of game.shop.items) {
    const svg = avatarSVG({ [item.slot]: item.id }, 'happy');
    assert.ok(balanced(svg), `${item.id}: SVG nicht wohlgeformt`);
    assert.ok(!/undefined|NaN/.test(svg), `${item.id}: undefined/NaN im SVG`);
    assert.ok(svg.startsWith('<svg'));
  }
  const all = { fur: 'fur-polar', background: 'bg-carpati', outfit: 'outfit-ia', hat: 'hat-caciula', glasses: 'glasses-sun', extra: 'extra-esarfa' };
  for (const mood of ['happy', 'cheer', 'sad']) assert.ok(balanced(avatarSVG(all, mood)));
});

test('Avatar: Item-Grafiken verändern das Bild, Fell-Farbe wird angewendet', () => {
  const base = avatarSVG({}, 'happy');
  assert.ok(avatarSVG({ hat: 'hat-caciula' }, 'happy') !== base);
  assert.ok(avatarSVG({ outfit: 'outfit-ia' }, 'happy').includes('#fffaf0'));
  assert.ok(avatarSVG({ fur: 'fur-polar' }, 'happy').includes(FURS['fur-polar'].main));
  assert.ok(base.includes(FURS['fur-brown'].main), 'ohne Angabe: Standard-Fell');
  assert.ok(avatarSVG({ hat: 'gibt-es-nicht' }, 'happy') !== undefined, 'unbekannte Items stürzen nicht ab');
});

test('Avatar: mehrere Avatare auf einer Seite haben keine doppelten IDs', () => {
  const ids = (svg) => [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const a = ids(avatarSVG({ background: 'bg-sat', outfit: 'outfit-hoodie', extra: 'extra-esarfa' }));
  const b = ids(avatarSVG({ background: 'bg-sat', outfit: 'outfit-hoodie', extra: 'extra-esarfa' }));
  assert.ok(a.length >= 3);
  assert.ok(a.every((id) => !b.includes(id)), 'IDs kollidieren');
});

test('Inventar: Standard-Fell gehört jedem Spielstand, Look hat immer ein Fell', () => {
  const s = defaultSave(1);
  assert.ok(owns(s.inventory, 'fur-brown'));
  assert.equal(lookOf(s.inventory).fur, 'fur-brown');
});

test('Inventar: kaufen zieht Lei ab, doppelt kaufen und zu wenig Lei werden abgelehnt', async () => {
  const game = await getGame();
  const item = (id) => game.shop.items.find((i) => i.id === id);
  const s = defaultSave(1);
  s.profile.coins = 100;
  assert.equal(buyItem(s, item('outfit-ia')).ok, true);
  assert.equal(s.profile.coins, 20);
  assert.equal(s.counters.itemsBought, 1);
  assert.ok(owns(s.inventory, 'outfit-ia'));
  assert.equal(buyItem(s, item('outfit-ia')).ok, false, 'schon gekauft');
  assert.equal(s.profile.coins, 20);
  const r = buyItem(s, item('hat-coroana'));
  assert.equal(r.ok, false);
  assert.ok(/180/.test(r.error), 'zeigt, wie viele Lei fehlen: ' + r.error);
  assert.equal(s.inventory.owned.length, 2);
});

test('Inventar: anziehen nur mit Besitz, ausziehen, Fell nicht entfernbar', async () => {
  const game = await getGame();
  const item = (id) => game.shop.items.find((i) => i.id === id);
  const s = defaultSave(1);
  s.profile.coins = 500;
  assert.equal(equipItem(s, item('hat-caciula')).ok, false);
  buyItem(s, item('hat-caciula'));
  assert.equal(equipItem(s, item('hat-caciula')).ok, true);
  assert.equal(lookOf(s.inventory).hat, 'hat-caciula');
  buyAndEquip(s, item('hat-paie'));
  assert.equal(lookOf(s.inventory).hat, 'hat-paie', 'pro Slot nur ein Item');
  assert.equal(unequipSlot(s, 'hat').ok, true);
  assert.equal(lookOf(s.inventory).hat, undefined);
  assert.equal(unequipSlot(s, 'fur').ok, false);
  assert.equal(lookOf(s.inventory).fur, 'fur-brown');
});

test('Inventar: buyAndEquip ist atomar (zu wenig Lei ändert nichts)', async () => {
  const game = await getGame();
  const s = defaultSave(1);
  s.profile.coins = 10;
  const before = structuredClone(s);
  const r = buyAndEquip(s, game.shop.items.find((i) => i.id === 'hat-coroana'));
  assert.equal(r.ok, false);
  assert.deepEqual(s, before);
});

test('Erfolge: Items besitzen und „Ganz in Tracht“ (Ia-Bluse + Căciulă + Mărțișor)', async () => {
  const game = await getGame();
  const item = (id) => game.shop.items.find((i) => i.id === id);
  const s = defaultSave(1);
  s.profile.coins = 1000;
  assert.equal(metrics(s).itemsOwned, 0);
  buyAndEquip(s, item('outfit-ia'));
  buyAndEquip(s, item('hat-caciula'));
  let got = checkAchievements(s, game.achievements, NOW).map((a) => a.id);
  assert.ok(got.includes('look-1'));
  assert.ok(!got.includes('tracht'));
  buyAndEquip(s, item('extra-martisor'));
  got = checkAchievements(s, game.achievements, NOW).map((a) => a.id);
  assert.ok(got.includes('tracht'));
  assert.equal(metrics(s).itemsOwned, 3);
  unequipSlot(s, 'hat');
  assert.equal(metrics(s).tracht, 0);
});

test('Migration v3 -> v4: Standard-Fell kommt dazu, gekaufte Items und Look bleiben', () => {
  const v3 = defaultSave(1);
  v3.schemaVersion = 3;
  v3.inventory = { owned: ['hat-paie'], equipped: { hat: 'hat-paie' } };
  const out = migrate(v3);
  assert.equal(out.schemaVersion, SCHEMA_VERSION);
  assert.deepEqual(out.inventory.owned.sort(), ['fur-brown', 'hat-paie']);
  assert.equal(out.inventory.equipped.hat, 'hat-paie');
  const old = defaultSave(1);
  old.schemaVersion = 3;
  old.inventory = { owned: [], equipped: {} };
  assert.deepEqual(migrate(old).inventory.owned, ['fur-brown']);
});
