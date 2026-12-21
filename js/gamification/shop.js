// Shop (Phase 3: Verbrauchsgegenstände; Outfits und Hintergründe folgen in Phase 4).
import { spendCoins } from './coins.js';
import { addHearts, currentHearts, MAX_HEARTS, refreshHearts } from './hearts.js';

/** Kauft einen Verbrauchsgegenstand. Gibt { ok, error } zurück und ändert den Spielstand nur bei Erfolg. */
export function buyConsumable(draft, item, now) {
  const p = draft.profile;
  if (p.coins < item.price) return { ok: false, error: 'Nicht genug Lei.' };
  if (item.id === 'streak-freeze') {
    if (p.freezes >= (item.max ?? 2)) return { ok: false, error: `Du kannst höchstens ${item.max ?? 2} Streak-Freezes besitzen.` };
    spendCoins(draft, item.price);
    p.freezes += 1;
  } else if (item.id === 'heart-one' || item.id === 'heart-refill') {
    refreshHearts(p, now);
    if (currentHearts(p, now) >= MAX_HEARTS) return { ok: false, error: 'Deine Herzen sind schon voll.' };
    spendCoins(draft, item.price);
    addHearts(p, now, item.id === 'heart-refill' ? MAX_HEARTS : 1);
  } else {
    return { ok: false, error: 'Unbekannter Artikel.' };
  }
  draft.counters.itemsBought += 1;
  return { ok: true };
}
