// Kleine UI-Helfer: Escaping, Dialoge, Toasts, Download, Maskottchen.
import { avatarSVG } from './avatar/layers.js';

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Bestätigungsdialog (zugänglich: <dialog>, Fokus, Escape = Abbrechen). Gibt Promise<boolean> zurück. */
export function confirmDialog({ title, text, okLabel = 'OK', cancelLabel = 'Abbrechen', danger = false }) {
  const dlg = document.getElementById('dialog');
  return new Promise((resolve) => {
    dlg.innerHTML = `
      <h2 id="dialog-title">${esc(title)}</h2>
      <div>${text}</div>
      <div class="dialog-actions">
        <button class="btn secondary" data-v="0">${esc(cancelLabel)}</button>
        <button class="btn ${danger ? 'danger' : ''}" data-v="1">${esc(okLabel)}</button>
      </div>`;
    const done = (v) => {
      dlg.removeEventListener('close', onClose);
      if (dlg.open) dlg.close();
      resolve(v);
    };
    const onClose = () => done(false);
    dlg.addEventListener('close', onClose);
    dlg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => done(b.dataset.v === '1')));
    dlg.showModal();
    dlg.querySelector('button[data-v="0"]').focus(); // sicherer Standard: Abbrechen
  });
}

export function infoDialog({ title, text }) {
  return confirmDialog({ title, text, okLabel: 'OK', cancelLabel: 'Schließen' });
}

/** Meldung oben am Bildschirm; mehrere gleichzeitig stapeln sich. */
export function toast(message, { ms = 3200 } = {}) {
  const el = document.createElement('div');
  el.className = 'toast pop';
  el.setAttribute('role', 'status');
  el.textContent = message;
  el.style.setProperty('--n', document.querySelectorAll('.toast').length);
  document.body.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

/** Feier-Dialog (Level-Up o. Ä.) mit Maskottchen. Gibt ein Promise zurück, das beim Schließen endet. */
export function celebrateDialog({ title, html, mood = 'cheer', button = 'Weiter' }) {
  const dlg = document.getElementById('dialog');
  return new Promise((resolve) => {
    dlg.innerHTML = `
      <div class="celebrate">
        <div class="tip-mascot">${mascotSVG(mood)}</div>
        <h2 id="dialog-title">${esc(title)}</h2>
        <div>${html}</div>
        <div class="dialog-actions"><button class="btn" data-v="1">${esc(button)}</button></div>
      </div>`;
    const done = () => {
      dlg.removeEventListener('close', done);
      if (dlg.open) dlg.close();
      resolve();
    };
    dlg.addEventListener('close', done);
    dlg.querySelector('button').addEventListener('click', done);
    dlg.showModal();
    dlg.querySelector('button').focus();
  });
}

export function downloadFile(filename, text, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatDate(ts) {
  if (!ts) return '–';
  return new Date(ts).toLocaleString('de-AT', { dateStyle: 'medium', timeStyle: 'short' });
}

/** Das aktuelle Aussehen von Brădut (wird von app.js nach jeder Änderung gesetzt). */
let currentLook = {};
export const setLook = (look) => {
  currentLook = look ?? {};
};

/** Brădut als SVG, mit dem aktuell angezogenen Outfit (Ebenen siehe js/avatar/layers.js). */
export function mascotSVG(mood = 'happy', look = currentLook) {
  return avatarSVG(look, mood);
}
