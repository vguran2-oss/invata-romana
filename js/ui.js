// Kleine UI-Helfer: Escaping, Dialoge, Toasts, Download, Maskottchen.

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

export function toast(message) {
  const el = document.createElement('div');
  el.className = 'toast pop';
  el.setAttribute('role', 'status');
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3200);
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

/** Brădut, das Maskottchen (Phase 4 macht daraus den geschichteten Avatar). */
export function mascotSVG(mood = 'happy') {
  const mouth =
    mood === 'sad'
      ? '<path d="M96 134 Q110 120 124 134" fill="none" stroke="#2b1b12" stroke-width="5" stroke-linecap="round"/>'
      : '<path d="M94 128 Q110 146 126 128" fill="none" stroke="#2b1b12" stroke-width="5" stroke-linecap="round"/>';
  return `<svg viewBox="0 0 220 220" role="img" aria-label="Brădut, der Karpatenbär">
    <circle cx="62" cy="62" r="30" fill="#8a5a36"/><circle cx="158" cy="62" r="30" fill="#8a5a36"/>
    <circle cx="62" cy="62" r="15" fill="#c9936a"/><circle cx="158" cy="62" r="15" fill="#c9936a"/>
    <ellipse cx="110" cy="120" rx="76" ry="72" fill="#a56b3f"/>
    <path d="M44 84 Q110 20 176 84 L170 58 Q110 6 50 58Z" fill="#3a2a20"/>
    <ellipse cx="110" cy="138" rx="36" ry="28" fill="#e9c9a4"/>
    <ellipse cx="110" cy="124" rx="13" ry="9" fill="#2b1b12"/>
    <circle cx="82" cy="104" r="9" fill="#2b1b12"/><circle cx="138" cy="104" r="9" fill="#2b1b12"/>
    <circle cx="85" cy="100" r="3" fill="#fff"/><circle cx="141" cy="100" r="3" fill="#fff"/>
    ${mouth}
    <rect x="52" y="190" width="38" height="8" rx="4" fill="#f6c945"/>
    <rect x="91" y="190" width="38" height="8" rx="4" fill="#e0443e"/>
    <rect x="130" y="190" width="38" height="8" rx="4" fill="#f6c945"/>
  </svg>`;
}
