// Brădut als geschichtetes SVG: Hintergrund → Körper → Outfit → Kopf → Brille → Hut → Extras.
// Jede Schicht ist ein eigenes Item, das unabhängig angezogen werden kann.

const VIEW = '0 0 220 250';
const TORSO = 'M26 250 Q34 186 110 180 Q186 186 194 250 Z';

export const FURS = {
  'fur-brown': { main: '#a56b3f', ear: '#8a5a36', earIn: '#c9936a', snout: '#e9c9a4' },
  'fur-honey': { main: '#dba94f', ear: '#b9822e', earIn: '#f0cf8a', snout: '#f7e6bd' },
  'fur-black': { main: '#4b4650', ear: '#35313a', earIn: '#7a7482', snout: '#cbbba8' },
  'fur-polar': { main: '#f1eee8', ear: '#d9d4ca', earIn: '#f7c9c9', snout: '#ffffff' },
};
const INK = '#2b1b12';

let uid = 0;

// ---------- Hintergründe (werden auf das abgerundete Rechteck zugeschnitten) ----------
const BACKGROUNDS = {
  'bg-carpati': () => `
    <rect width="220" height="250" fill="#bfe3ff"/>
    <circle cx="176" cy="42" r="16" fill="#fff6c9"/>
    <path d="M0 170 L50 90 L84 140 L120 70 L170 150 L220 100 L220 250 L0 250Z" fill="#8aa6c2"/>
    <path d="M50 90 L38 110 L50 104 L60 112Z M120 70 L106 94 L120 88 L132 96Z" fill="#fff"/>
    <path d="M0 200 Q60 160 110 196 Q160 160 220 198 L220 250 L0 250Z" fill="#4f8a5b"/>
    <g fill="#2f6b44"><path d="M20 214 l10 -28 l10 28z"/><path d="M40 222 l8 -22 l8 22z"/><path d="M178 212 l10 -30 l10 30z"/><path d="M198 224 l8 -22 l8 22z"/></g>`,
  'bg-sat': () => `
    <rect width="220" height="250" fill="#cfeaff"/>
    <circle cx="40" cy="44" r="20" fill="#ffd84a"/>
    <path d="M0 190 Q70 150 130 186 Q180 160 220 184 L220 250 L0 250Z" fill="#7fc36b"/>
    <path d="M0 220 Q80 190 160 218 Q200 204 220 214 L220 250 L0 250Z" fill="#5aa84f"/>
    <rect x="150" y="150" width="46" height="34" fill="#f3e2c4"/><path d="M144 152 L173 124 L202 152Z" fill="#c4452e"/><rect x="166" y="162" width="14" height="22" fill="#7a4a2a"/>`,
  'bg-noapte': () => `
    <rect width="220" height="250" fill="#14224a"/>
    <circle cx="168" cy="48" r="20" fill="#fff3b0"/><circle cx="176" cy="42" r="18" fill="#14224a"/>
    <g fill="#fff"><circle cx="30" cy="40" r="2"/><circle cx="70" cy="24" r="1.6"/><circle cx="104" cy="52" r="2"/><circle cx="40" cy="92" r="1.6"/><circle cx="190" cy="96" r="2"/><circle cx="140" cy="22" r="1.8"/><circle cx="20" cy="140" r="1.6"/><circle cx="200" cy="150" r="1.6"/></g>
    <path d="M0 210 Q60 190 120 212 Q170 194 220 210 L220 250 L0 250Z" fill="#0c1633"/>`,
  'bg-mare': () => `
    <rect width="220" height="250" fill="#bfe8ff"/>
    <circle cx="176" cy="46" r="20" fill="#ffd84a"/>
    <rect y="150" width="220" height="60" fill="#2f86c8"/>
    <path d="M0 160 q14 -8 28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0" fill="none" stroke="#bfe8ff" stroke-width="3"/>
    <path d="M0 184 q14 -8 28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0 t28 0" fill="none" stroke="#9ed6f5" stroke-width="3"/>
    <rect y="206" width="220" height="44" fill="#f0d99b"/>`,
};

// ---------- Outfits (werden auf den Oberkörper zugeschnitten) ----------
const OUTFITS = {
  'outfit-ia': () => `
    <rect x="20" y="176" width="180" height="80" fill="#fffaf0"/>
    <path d="M70 184 Q110 218 150 184" fill="none" stroke="#e0443e" stroke-width="6"/>
    <g fill="#2b6cb0"><path d="M80 194 l5 5 l-5 5 l-5 -5z"/><path d="M96 204 l5 5 l-5 5 l-5 -5z"/><path d="M110 208 l5 5 l-5 5 l-5 -5z"/><path d="M124 204 l5 5 l-5 5 l-5 -5z"/><path d="M140 194 l5 5 l-5 5 l-5 -5z"/></g>
    <rect x="30" y="206" width="14" height="50" fill="#e0443e"/><rect x="176" y="206" width="14" height="50" fill="#e0443e"/>
    <g fill="#2b6cb0"><rect x="34" y="214" width="6" height="6"/><rect x="34" y="228" width="6" height="6"/><rect x="180" y="214" width="6" height="6"/><rect x="180" y="228" width="6" height="6"/></g>`,
  'outfit-cojoc': () => `
    <rect x="20" y="176" width="180" height="80" fill="#f3e2c4"/>
    <path d="M20 256 L24 190 Q50 182 84 186 L98 256Z" fill="#8b5a2b"/>
    <path d="M200 256 L196 190 Q170 182 136 186 L122 256Z" fill="#8b5a2b"/>
    <path d="M84 186 L98 256 M136 186 L122 256" stroke="#fff6e4" stroke-width="7" stroke-dasharray="4 3" fill="none"/>
    <path d="M38 214 l8 8 l8 -8 l8 8 M158 214 l8 8 l8 -8 l8 8" stroke="#e0443e" stroke-width="3" fill="none"/>
    <path d="M44 236 l8 8 l8 -8 M160 236 l8 8 l8 -8" stroke="#3a9b5c" stroke-width="3" fill="none"/>`,
  'outfit-hoodie': () => `
    <rect x="20" y="176" width="180" height="80" fill="#2b6cb0"/>
    <path d="M62 188 Q110 226 158 188" fill="none" stroke="#1e4e84" stroke-width="10"/>
    <path d="M98 208 L98 232 M122 208 L122 232" stroke="#fff" stroke-width="4" stroke-linecap="round"/>
    <rect x="76" y="230" width="68" height="26" rx="10" fill="#245b97" stroke="#1e4e84" stroke-width="3"/>`,
  'outfit-trikot': () => `
    <rect x="20" y="176" width="62" height="80" fill="#2b6cb0"/><rect x="82" y="176" width="56" height="80" fill="#f6c945"/><rect x="138" y="176" width="62" height="80" fill="#e0443e"/>
    <path d="M78 184 L110 212 L142 184" fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round"/>
    <text x="110" y="246" text-anchor="middle" font-size="26" font-weight="900" fill="#fff" stroke="#1d1d24" stroke-width="1.2" font-family="Arial, sans-serif">7</text>`,
};

// ---------- Hüte ----------
const HATS = {
  'hat-caciula': () => `
    <path d="M48 88 C42 34 72 12 110 12 C148 12 178 34 172 88 C150 72 70 72 48 88Z" fill="#2f2420"/>
    <path d="M62 52 q6 -8 12 0 M84 36 q6 -8 12 0 M110 28 q6 -8 12 0 M134 38 q6 -8 12 0 M150 58 q6 -8 12 0 M70 70 q6 -8 12 0 M128 66 q6 -8 12 0" fill="none" stroke="#5a463a" stroke-width="3" stroke-linecap="round"/>
    <path d="M46 88 Q110 66 174 88" fill="none" stroke="#4a3a32" stroke-width="8" stroke-linecap="round"/>`,
  'hat-paie': () => `
    <ellipse cx="110" cy="68" rx="96" ry="16" fill="#e8c46a" stroke="#c49a3a" stroke-width="3"/>
    <path d="M60 66 Q58 18 110 18 Q162 18 160 66Z" fill="#f0d27e" stroke="#c49a3a" stroke-width="3"/>
    <rect x="62" y="48" width="96" height="11" fill="#e0443e"/>`,
  'hat-bere': () => `
    <path d="M54 82 Q54 22 110 22 Q166 22 166 82Z" fill="#2b6cb0"/>
    <rect x="48" y="72" width="124" height="18" rx="9" fill="#1e4e84"/>
    <circle cx="110" cy="16" r="13" fill="#f6c945" stroke="#c59f1c" stroke-width="2"/>`,
  'hat-coroana': () => `
    <path d="M62 78 L62 32 L86 54 L110 22 L134 54 L158 32 L158 78 Z" fill="#f6c945" stroke="#c59f1c" stroke-width="4" stroke-linejoin="round"/>
    <circle cx="110" cy="62" r="7" fill="#e0443e"/><circle cx="82" cy="66" r="5" fill="#2b6cb0"/><circle cx="138" cy="66" r="5" fill="#2b6cb0"/>`,
};

// ---------- Brillen ----------
const GLASSES = {
  'glasses-round': () => `
    <g fill="rgba(255,255,255,0.25)" stroke="${INK}" stroke-width="5"><circle cx="82" cy="104" r="17"/><circle cx="138" cy="104" r="17"/></g>
    <path d="M99 104 L121 104 M65 100 L48 94 M155 100 L172 94" stroke="${INK}" stroke-width="5" stroke-linecap="round" fill="none"/>`,
  'glasses-sun': () => `
    <rect x="62" y="90" width="40" height="28" rx="11" fill="#1d1d24"/><rect x="118" y="90" width="40" height="28" rx="11" fill="#1d1d24"/>
    <path d="M102 100 L118 100 M62 98 L48 94 M158 98 L172 94" stroke="#1d1d24" stroke-width="5" stroke-linecap="round" fill="none"/>
    <path d="M70 98 l10 -4 M126 98 l10 -4" stroke="#fff" stroke-opacity="0.5" stroke-width="3" stroke-linecap="round"/>`,
  'glasses-monocle': () => `
    <circle cx="138" cy="104" r="19" fill="rgba(255,255,255,0.28)" stroke="#d4a72c" stroke-width="5"/>
    <path d="M155 118 Q172 150 160 182" stroke="#d4a72c" stroke-width="3" fill="none" stroke-linecap="round"/>`,
};

// ---------- Extras (nach dem Kopf gezeichnet) ----------
const EXTRAS = {
  'extra-martisor': () => `
    <path d="M66 198 Q82 216 70 242" stroke="#e0443e" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M72 198 Q88 216 76 242" stroke="#fff" stroke-width="7" fill="none" stroke-linecap="round"/>
    <path d="M66 198 Q82 216 70 242 M72 198 Q88 216 76 242" stroke="#c9a98a" stroke-width="1" fill="none" stroke-opacity="0.6"/>
    <circle cx="69" cy="246" r="8" fill="#e0443e"/><circle cx="78" cy="246" r="8" fill="#fff" stroke="#d8c6a8" stroke-width="1.5"/>
    <g transform="translate(70 196)"><circle cx="-7" cy="0" r="6" fill="#e0443e"/><circle cx="7" cy="0" r="6" fill="#fff" stroke="#d8c6a8"/><circle cx="0" cy="-7" r="6" fill="#e0443e"/><circle cx="0" cy="7" r="6" fill="#fff" stroke="#d8c6a8"/><circle r="4" fill="#f6c945" stroke="#c59f1c" stroke-width="1.5"/></g>`,
  'extra-esarfa': (n) => `
    <defs><linearGradient id="sc${n}" x1="0" x2="1"><stop offset="0" stop-color="#2b6cb0"/><stop offset=".33" stop-color="#2b6cb0"/><stop offset=".34" stop-color="#f6c945"/><stop offset=".66" stop-color="#f6c945"/><stop offset=".67" stop-color="#e0443e"/><stop offset="1" stop-color="#e0443e"/></linearGradient></defs>
    <path d="M52 184 Q110 214 168 184 L174 206 Q110 236 46 206Z" fill="url(#sc${n})" stroke="#1d1d24" stroke-opacity="0.25" stroke-width="2"/>
    <path d="M138 214 L158 250 L134 246 L128 218Z" fill="#e0443e"/>`,
  'extra-papion': () => `
    <path d="M110 200 L82 186 L82 214Z M110 200 L138 186 L138 214Z" fill="#e0443e" stroke="#a82f2a" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="110" cy="200" r="8" fill="#c23a34"/>`,
  'extra-floare': () => `
    <g transform="translate(46 44)"><g fill="#ff8fb1"><circle cx="0" cy="-10" r="8"/><circle cx="10" cy="-3" r="8"/><circle cx="6" cy="9" r="8"/><circle cx="-6" cy="9" r="8"/><circle cx="-10" cy="-3" r="8"/></g><circle r="6" fill="#ffd84a"/></g>`,
};

export const ITEM_RENDERERS = { ...BACKGROUNDS, ...OUTFITS, ...HATS, ...GLASSES, ...EXTRAS };
export const ITEM_IDS = [...Object.keys(ITEM_RENDERERS), ...Object.keys(FURS)];

const render = (id, n) => (ITEM_RENDERERS[id] ? ITEM_RENDERERS[id](n) : '');

/**
 * @param look  { fur, background, outfit, hat, glasses, extra } (Item-IDs; fehlend = nichts)
 * @param mood  'happy' | 'cheer' | 'sad'
 */
export function avatarSVG(look = {}, mood = 'happy', { label = 'Brădut, der Karpatenbär' } = {}) {
  const n = ++uid;
  const fur = FURS[look.fur] ?? FURS['fur-brown'];
  const mouths = {
    sad: `<path d="M96 134 Q110 120 124 134" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><ellipse cx="78" cy="122" rx="4" ry="8" fill="#7ec8ff"/>`,
    cheer: `<path d="M92 128 Q110 158 128 128 Z" fill="#7a1f1f" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`,
    happy: `<path d="M94 128 Q110 146 126 128" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/>`,
  };
  const sparkles = mood === 'cheer' ? '<text x="8" y="40" font-size="24">✨</text><text x="186" y="52" font-size="20">✨</text><text x="180" y="150" font-size="18">⭐</text>' : '';
  const bg = look.background && BACKGROUNDS[look.background]
    ? `<clipPath id="bg${n}"><rect width="220" height="250" rx="28"/></clipPath><g clip-path="url(#bg${n})">${BACKGROUNDS[look.background]()}</g>`
    : '';
  const outfit = look.outfit && OUTFITS[look.outfit]
    ? `<clipPath id="tr${n}"><path d="${TORSO}"/></clipPath><g clip-path="url(#tr${n})">${OUTFITS[look.outfit]()}</g>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VIEW}" role="img" aria-label="${label}">
    ${bg}
    <path d="${TORSO}" fill="${fur.main}"/>
    ${outfit}
    <circle cx="62" cy="62" r="30" fill="${fur.ear}"/><circle cx="158" cy="62" r="30" fill="${fur.ear}"/>
    <circle cx="62" cy="62" r="15" fill="${fur.earIn}"/><circle cx="158" cy="62" r="15" fill="${fur.earIn}"/>
    <ellipse cx="110" cy="120" rx="76" ry="72" fill="${fur.main}"/>
    <ellipse cx="110" cy="138" rx="36" ry="28" fill="${fur.snout}"/>
    <ellipse cx="110" cy="124" rx="13" ry="9" fill="${INK}"/>
    <circle cx="82" cy="104" r="9" fill="${INK}"/><circle cx="138" cy="104" r="9" fill="${INK}"/>
    <circle cx="85" cy="100" r="3" fill="#fff"/><circle cx="141" cy="100" r="3" fill="#fff"/>
    ${mouths[mood] ?? mouths.happy}
    ${look.glasses ? render(look.glasses, n) : ''}
    ${look.hat ? render(look.hat, n) : ''}
    ${look.extra ? render(look.extra, n) : ''}
    ${sparkles}
  </svg>`;
}
