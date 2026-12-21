// Inventar: kaufen, anziehen, ausziehen. Alles wirkt auf `draft.inventory` und `draft.profile.coins`.
import { spendCoins } from '../gamification/coins.js';

export const DEFAULT_FUR = 'fur-brown';

export const owns = (inv, id) => inv.owned.includes(id);

/** Aktuelles Aussehen: gewählte Items je Slot, Fell hat immer einen Standardwert. */
export function lookOf(inv) {
  return { ...inv.equipped, fur: inv.equipped.fur ?? DEFAULT_FUR };
}

export function buyItem(draft, item) {
  const inv = draft.inventory;
  if (owns(inv, item.id)) return { ok: false, error: 'Das besitzt du schon.' };
  if (draft.profile.coins < item.price) return { ok: false, error: `Dir fehlen noch ${item.price - draft.profile.coins} Lei.` };
  spendCoins(draft, item.price);
  inv.owned.push(item.id);
  draft.counters.itemsBought += 1;
  return { ok: true };
}

export function equipItem(draft, item) {
  const inv = draft.inventory;
  if (!owns(inv, item.id)) return { ok: false, error: 'Dieses Item gehört dir noch nicht.' };
  inv.equipped[item.slot] = item.id;
  return { ok: true };
}

export function unequipSlot(draft, slot) {
  if (slot === 'fur') return { ok: false, error: 'Brădut braucht ein Fell. 😉' };
  delete draft.inventory.equipped[slot];
  return { ok: true };
}

/** Kauf + sofort anziehen in einem Schritt. Gibt bei Fehler den Spielstand unverändert zurück. */
export function buyAndEquip(draft, item) {
  const bought = buyItem(draft, item);
  if (!bought.ok) return bought;
  equipItem(draft, item);
  return { ok: true };
}
