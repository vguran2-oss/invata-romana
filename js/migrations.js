// Versioniertes Datenschema + Migrationen.
// Regel: Ein App-Update darf alte Spielstände NIE zurücksetzen, sondern migriert sie.
// Neue Schema-Version = SCHEMA_VERSION erhöhen + Eintrag in MIGRATIONS ergänzen.

export const SCHEMA_VERSION = 4;

export const defaultCounters = () => ({
  perfectLessons: 0,
  reviewsDone: 0,
  bestCombo: 0,
  heartsLost: 0,
  itemsBought: 0,
  coinsEarned: 0,
  questsDone: 0,
  allQuestDays: 0,
  freezesUsed: 0,
});

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function defaultSave(now = Date.now()) {
  return {
    schemaVersion: SCHEMA_VERSION,
    meta: { createdAt: now, lastWriteAt: 0, lastBackupAt: 0, writeCount: 0 },
    profile: {
      name: '',
      xp: 0,
      coins: 0,
      streak: { current: 0, best: 0, lastDay: null },
      freezes: 0,
      hearts: 5,
      heartsUpdatedAt: now,
    },
    settings: { sound: true, theme: 'auto', ttsRate: 0.9, autoAudio: true, speaking: false },
    counters: defaultCounters(), // Zähler für Erfolge (Phase 3)
    progress: {}, // { "u01-l1": { status, bestScore, completedAt } }
    words: {}, // SRS-Karten pro Wort-ID
    inventory: { owned: ['fur-brown'], equipped: {} }, // Standard-Fell gehört immer dazu
    quests: {},
    achievements: {},
    stats: { days: {} },
  };
}

/** Ergänzt fehlende Felder aus den Defaults, ohne vorhandene Werte anzutasten. */
export function fillDefaults(target, defaults) {
  for (const key of Object.keys(defaults)) {
    if (target[key] === undefined) {
      target[key] = structuredClone(defaults[key]);
    } else if (isPlainObject(defaults[key]) && isPlainObject(target[key])) {
      fillDefaults(target[key], defaults[key]);
    }
  }
  return target;
}

// MIGRATIONS[n] hebt einen Spielstand von Version n-1 auf Version n.
export const MIGRATIONS = {
  1: (save) => {
    // Version 0 = alte/teilweise Daten ohne schemaVersion: Defaults ergänzen.
    const createdAt = save?.meta?.createdAt ?? Date.now();
    return fillDefaults(save, defaultSave(createdAt));
  },
  // Version 2 (Phase 2): neue Einstellungen autoAudio und speaking. Vorhandene Werte bleiben unberührt.
  2: (save) => fillDefaults(save, { settings: { autoAudio: true, speaking: false } }),
  // Version 3 (Phase 3): Zähler für Erfolge. Aus vorhandenen Daten so gut wie möglich abgeleitet.
  3: (save) => {
    const hadCounters = save.counters !== undefined;
    fillDefaults(save, { counters: defaultCounters() });
    if (!hadCounters) {
      save.counters.coinsEarned = save.profile?.coins ?? 0;
      save.counters.perfectLessons = Object.values(save.progress ?? {}).filter((p) => p.bestScore === 1).length;
    }
    return save;
  },
  // Version 4 (Phase 4): Avatar-Inventar. Das Standard-Fell gehört jedem Spielstand; gekaufte Items bleiben.
  4: (save) => {
    save.inventory ??= { owned: [], equipped: {} };
    save.inventory.owned ??= [];
    save.inventory.equipped ??= {};
    if (!save.inventory.owned.includes('fur-brown')) save.inventory.owned.unshift('fur-brown');
    return save;
  },
};

function migrationError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

/** Gibt eine NEUE, migrierte Kopie zurück. Wirft bei ungültigen oder zu neuen Daten. */
export function migrate(input, migrations = MIGRATIONS, target = SCHEMA_VERSION) {
  if (!isPlainObject(input)) throw migrationError('SAVE_INVALID', 'Spielstand ist kein Objekt.');
  const save = structuredClone(input);
  let version = save.schemaVersion ?? 0;
  if (!Number.isInteger(version) || version < 0) {
    throw migrationError('SAVE_INVALID', 'Ungültige schemaVersion.');
  }
  if (version > target) {
    throw migrationError(
      'SAVE_TOO_NEW',
      `Spielstand stammt aus einer neueren App-Version (${version} > ${target}).`,
    );
  }
  while (version < target) {
    const step = migrations[version + 1];
    if (!step) throw migrationError('SAVE_INVALID', `Keine Migration für Version ${version + 1}.`);
    const result = step(save);
    if (result && result !== save) Object.assign(save, result);
    version += 1;
    save.schemaVersion = version;
  }
  return save;
}

/** Strukturprüfung für importierte Daten. Gibt eine Liste von Problemen zurück (leer = ok). */
export function validateSave(save) {
  const problems = [];
  if (!isPlainObject(save)) return ['Kein Objekt'];
  if (save.schemaVersion !== SCHEMA_VERSION) problems.push('schemaVersion stimmt nicht');
  for (const key of ['meta', 'profile', 'settings', 'counters', 'progress', 'words', 'inventory', 'quests', 'achievements', 'stats']) {
    if (!isPlainObject(save[key])) problems.push(`Feld "${key}" fehlt oder ist ungültig`);
  }
  if (isPlainObject(save.profile)) {
    for (const key of ['xp', 'coins', 'hearts', 'freezes']) {
      if (typeof save.profile[key] !== 'number' || !Number.isFinite(save.profile[key]) || save.profile[key] < 0) {
        problems.push(`profile.${key} ist keine gültige Zahl`);
      }
    }
  }
  if (isPlainObject(save.meta) && typeof save.meta.lastWriteAt !== 'number') {
    problems.push('meta.lastWriteAt fehlt');
  }
  if (isPlainObject(save.inventory) && !Array.isArray(save.inventory.owned)) {
    problems.push('inventory.owned ist keine Liste');
  }
  return problems;
}
