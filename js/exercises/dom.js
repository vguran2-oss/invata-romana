// Mini-Helfer zum Bauen von DOM-Elementen und gemeinsame Bausteine der Übungen.
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

/** Lautsprecher-Button; blendet sich aus, wenn das Gerät keine Sprachausgabe hat. */
export function speakerButton(text, api, { slow = false, label } = {}) {
  if (!api.audio.tts) return null;
  return h(
    'button',
    {
      type: 'button',
      class: 'icon-btn speaker' + (slow ? ' slow' : ''),
      'aria-label': label ?? (slow ? 'Langsam anhören' : 'Aussprache anhören'),
      onClick: () => api.speak(text, { slow }),
    },
    slow ? '🐢' : '🔊',
  );
}

/** Buttons zum Einfügen der rumänischen Sonderzeichen in ein Eingabefeld. */
export function specialChars(input) {
  const row = h('div', { class: 'specials', role: 'group', 'aria-label': 'Sonderzeichen einfügen' });
  for (const ch of ['ă', 'â', 'î', 'ș', 'ț']) {
    row.append(
      h('button', {
        type: 'button',
        class: 'special',
        'aria-label': `${ch} einfügen`,
        onMousedown: (e) => e.preventDefault(), // Fokus bleibt im Eingabefeld
        onClick: () => {
          const { selectionStart: a, selectionEnd: b, value } = input;
          input.value = value.slice(0, a ?? value.length) + ch + value.slice(b ?? value.length);
          const pos = (a ?? value.length) + 1;
          input.setSelectionRange(pos, pos);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.focus();
        },
      }, ch),
    );
  }
  return row;
}

export function promptBlock(ex, api, { instruction }) {
  const speakText = ex.speak;
  return h(
    'div',
    { class: 'prompt' },
    h('p', { class: 'instruction' }, instruction),
    ex.visual ? h('div', { class: 'visual', 'aria-hidden': 'true' }, ex.visual) : null,
    h(
      'div',
      { class: 'prompt-row' },
      speakText ? speakerButton(speakText, api) : null,
      h('span', { class: 'prompt-text', lang: ex.promptLang === 'ro' ? 'ro' : 'de' }, ex.prompt),
    ),
  );
}

export function textInput(api, { lang, placeholder }) {
  const input = h('input', {
    type: 'text',
    class: 'answer-input',
    lang,
    placeholder,
    autocomplete: 'off',
    autocapitalize: 'none',
    autocorrect: 'off',
    spellcheck: 'false',
    'aria-label': 'Deine Antwort',
    onInput: () => api.ready(input.value.trim().length > 0),
  });
  return input;
}
