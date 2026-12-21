// Zweites Sicherheitsnetz: komprimierter Snapshot in localStorage.
// Beim Start werden IndexedDB und Snapshot verglichen, der NEUERE Stand gewinnt.

export const SNAPSHOT_KEY = 'invata-romana:snapshot:v1';

export function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
  };
}

function bytesToB64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function b64ToBytes(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function encodeSnapshot(save) {
  const json = JSON.stringify(save);
  if (typeof CompressionStream === 'undefined') return 'raw:' + json;
  try {
    const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
    const buf = new Uint8Array(await new Response(stream).arrayBuffer());
    return 'gz:' + bytesToB64(buf);
  } catch {
    return 'raw:' + json;
  }
}

export async function decodeSnapshot(text) {
  if (typeof text !== 'string') throw new Error('Kein Snapshot');
  if (text.startsWith('raw:')) return JSON.parse(text.slice(4));
  if (text.startsWith('gz:')) {
    const stream = new Blob([b64ToBytes(text.slice(3))]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
  }
  throw new Error('Unbekanntes Snapshot-Format');
}

export async function writeSnapshot(save, ls) {
  try {
    ls.setItem(SNAPSHOT_KEY, await encodeSnapshot(save));
    return true;
  } catch {
    return false; // z. B. Speicher voll oder localStorage gesperrt
  }
}

/** Liefert den Snapshot oder null (fehlt/defekt). Wirft nie. */
export async function readSnapshot(ls) {
  try {
    const text = ls.getItem(SNAPSHOT_KEY);
    return text ? await decodeSnapshot(text) : null;
  } catch {
    return null;
  }
}

const stamp = (s) => (typeof s?.meta?.lastWriteAt === 'number' ? s.meta.lastWriteAt : 0);

/** Wählt den neueren Stand. Bei Gleichstand gewinnt der Hauptspeicher (primary). */
export function pickNewer(primary, snapshot) {
  if (!primary && !snapshot) return { save: null, source: 'none' };
  if (!primary) return { save: snapshot, source: 'snapshot' };
  if (!snapshot) return { save: primary, source: 'primary' };
  return stamp(snapshot) > stamp(primary)
    ? { save: snapshot, source: 'snapshot' }
    : { save: primary, source: 'primary' };
}
