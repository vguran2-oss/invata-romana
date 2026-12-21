// Export/Import als JSON-Datei mit Hülle, Prüfsumme und Validierung.
import { migrate, validateSave } from './migrations.js';

export const APP_ID = 'invata-romana';
export const EXPORT_FORMAT = 1;

/** FNV-1a (32 Bit) – erkennt Beschädigungen/Tippfehler, ist aber kein Manipulationsschutz. */
export function checksum(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function buildExport(save, now = Date.now()) {
  const envelope = {
    app: APP_ID,
    format: EXPORT_FORMAT,
    exportedAt: now,
    checksum: checksum(JSON.stringify(save)),
    data: save,
  };
  const day = new Date(now).toISOString().slice(0, 10);
  return { filename: `invata-romana-spielstand-${day}.json`, text: JSON.stringify(envelope, null, 2) };
}

const fail = (error) => ({ ok: false, error });

/** Prüft eine Import-Datei vollständig, ohne irgendetwas zu verändern. */
export function parseImport(text) {
  let env;
  try {
    env = JSON.parse(text);
  } catch {
    return fail('Die Datei ist kein gültiges JSON.');
  }
  if (!env || typeof env !== 'object' || env.app !== APP_ID) {
    return fail('Die Datei stammt nicht von dieser App.');
  }
  if (!Number.isInteger(env.format) || env.format > EXPORT_FORMAT) {
    return fail('Die Datei hat ein unbekanntes oder zu neues Format.');
  }
  if (!env.data || typeof env.data !== 'object') return fail('Die Datei enthält keine Spielstand-Daten.');
  if (env.checksum !== checksum(JSON.stringify(env.data))) {
    return fail('Die Prüfsumme stimmt nicht – die Datei ist beschädigt oder wurde verändert.');
  }
  let save;
  try {
    save = migrate(env.data);
  } catch (e) {
    return fail(
      e.code === 'SAVE_TOO_NEW'
        ? 'Dieser Spielstand stammt aus einer neueren App-Version. Bitte die App aktualisieren.'
        : 'Der Spielstand ist ungültig: ' + e.message,
    );
  }
  const problems = validateSave(save);
  if (problems.length) return fail('Der Spielstand ist unvollständig: ' + problems.join('; '));
  return {
    ok: true,
    save,
    info: {
      exportedAt: env.exportedAt,
      xp: save.profile.xp,
      coins: save.profile.coins,
      lessons: Object.keys(save.progress).length,
      words: Object.keys(save.words).length,
    },
  };
}
