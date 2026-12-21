// Avatar-Editor: Live-Vorschau, Slots, Items, Anprobieren und Kaufen.
import { avatarSVG } from '../avatar/layers.js';
import { lookOf, owns } from '../avatar/inventory.js';
import { esc } from '../ui.js';

/**
 * @param o.state   { slot, previewId } (Anprobe, noch nicht gekauft)
 * @returns HTML-String. Aktionen: avatar-slot, avatar-item, avatar-none, avatar-buy
 */
export function avatarEditorHTML({ game, inventory, coins, state }) {
  const { slots, items } = game.shop;
  const look = lookOf(inventory);
  const preview = state.previewId ? items.find((i) => i.id === state.previewId) : null;
  const shown = preview ? { ...look, [preview.slot]: preview.id } : look;
  const slotInfo = slots.find((s) => s.id === state.slot) ?? slots[0];

  const tabs = slots
    .map(
      (s) => `<button class="slot-tab" role="tab" aria-selected="${s.id === slotInfo.id}" data-action="avatar-slot" data-id="${s.id}">
        <span aria-hidden="true">${s.icon}</span><span>${esc(s.label)}</span></button>`,
    )
    .join('');

  const tiles = [];
  if (slotInfo.removable) {
    const none = !look[slotInfo.id] && !(preview && preview.slot === slotInfo.id);
    tiles.push(`<button class="item-tile ${none ? 'selected' : ''}" data-action="avatar-none" data-id="${slotInfo.id}" aria-pressed="${none}">
      <span class="item-icon" aria-hidden="true">🚫</span><span class="item-title">Nichts</span><span class="item-state">${none ? 'Gewählt' : 'Ausziehen'}</span></button>`);
  }
  for (const it of items.filter((i) => i.slot === slotInfo.id)) {
    const owned = owns(inventory, it.id);
    const worn = look[it.slot] === it.id;
    const trying = preview?.id === it.id;
    const stateText = worn ? 'Angezogen ✔' : owned ? 'Im Besitz' : `${it.price} 🪙`;
    tiles.push(`<button class="item-tile ${worn ? 'selected' : ''} ${trying ? 'trying' : ''} ${owned ? '' : 'locked'}" data-action="avatar-item" data-id="${it.id}" aria-pressed="${worn}"
      aria-label="${esc(it.title)}, ${worn ? 'angezogen' : owned ? 'im Besitz' : it.price + ' Lei'}">
      <span class="item-icon" aria-hidden="true">${it.icon}</span><span class="item-title">${esc(it.title)}</span><span class="item-state">${stateText}</span></button>`);
  }

  let panel = '';
  if (preview && !owns(inventory, preview.id)) {
    const missing = preview.price - coins;
    panel = `<section class="card buy-panel" aria-live="polite">
      <h2>${preview.icon} ${esc(preview.title)}</h2>
      <p>${esc(preview.desc)}</p>
      <button class="btn success" data-action="avatar-buy" data-id="${preview.id}" ${missing > 0 ? 'disabled' : ''}>Kaufen &amp; anziehen · ${preview.price} 🪙</button>
      ${missing > 0 ? `<p class="hint-small">Dir fehlen noch ${missing} 🪙. Lerne weiter, um Lei zu verdienen!</p>` : ''}
      <button class="btn secondary" data-action="avatar-cancel">Anprobe beenden</button>
    </section>`;
  }

  return `
    <section class="card avatar-stage">
      <div class="avatar-preview" aria-live="polite">${avatarSVG(shown, 'cheer', { label: 'Vorschau von Brădut' })}</div>
      ${preview && !owns(inventory, preview.id) ? '<p class="hint-small try-note">👀 Anprobe – noch nicht gekauft</p>' : ''}
    </section>
    <div class="slot-tabs" role="tablist" aria-label="Kategorie">${tabs}</div>
    <div class="item-grid" role="group" aria-label="${esc(slotInfo.label)}">${tiles.join('')}</div>
    ${panel}
    <p class="hint-small">Du hast <strong>${coins} 🪙</strong>. Gekaufte Items gehören dir für immer.</p>`;
}
