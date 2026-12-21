// Münzen (Lei 🪙): verdienen und ausgeben. Verdiente Münzen werden für Erfolge mitgezählt.
export function addCoins(draft, amount) {
  if (!(amount > 0)) return;
  draft.profile.coins += amount;
  draft.counters.coinsEarned += amount;
}

export function spendCoins(draft, amount) {
  if (draft.profile.coins < amount) return false;
  draft.profile.coins -= amount;
  return true;
}

export const COIN_RULES = { lesson: 5, perfect: 5, test: 10, review: 3, levelUp: 10 };
