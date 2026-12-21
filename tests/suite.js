// Tests für Speichern, Laden, Migration und Import/Export.
import { test, assert } from './harness.js';
import { defaultSave, migrate, SCHEMA_VERSION } from '../js/migrations.js';
import { createMemoryBackend, createIdbBackend } from '../js/db.js';
import {
  createMemoryStorage,
  encodeSnapshot,
  decodeSnapshot,
  SNAPSHOT_KEY,
  readSnapshot,
  writeSnapshot,
} from '../js/storage-backup.js';
import { SaveManager, SAVE_KEY } from '../js/save-manager.js';
import { buildExport, parseImport, checksum } from '../js/export-import.js';

function makeEnv(extra = {}) {
  let t = 1_700_000_000_000;
  const backend = createMemoryBackend();
  const ls = createMemoryStorage();
  const now = () => (t += 1000);
  const manager = () => new SaveManager({ backend, ls, now, ...extra });
  return { backend, ls, now, manager };
}

// ---------- Speichern & Laden ----------
test('Neustart: frischer Spielstand wird in IndexedDB UND localStorage angelegt', async () => {
  const env = makeEnv();
  const m = env.manager();
  await m.load();
  assert.equal(m.loadSource, 'new');
  assert.equal((await env.backend.get(SAVE_KEY)).schemaVersion, SCHEMA_VERSION);
  assert.ok((await readSnapshot(env.ls)) !== null, 'Snapshot fehlt');
});

test('Jede Änderung ist sofort in beiden Speichern und überlebt einen Neustart', async () => {
  const env = makeEnv();
  const m = env.manager();
  await m.load();
  await m.update((s) => {
    s.profile.xp = 42;
    s.words['ro-casa'] = { ease: 2.5, interval: 1, due: 123 };
  });
  assert.equal((await env.backend.get(SAVE_KEY)).profile.xp, 42);
  assert.equal((await readSnapshot(env.ls)).profile.xp, 42);
  const m2 = env.manager();
  await m2.load();
  assert.equal(m2.state.profile.xp, 42);
  assert.deepEqual(m2.state.words['ro-casa'], { ease: 2.5, interval: 1, due: 123 });
});

test('Parallele Änderungen gehen nicht verloren (Warteschlange)', async () => {
  const env = makeEnv();
  const m = env.manager();
  await m.load();
  await Promise.all(Array.from({ length: 25 }, () => m.update((s) => void (s.profile.xp += 1))));
  assert.equal(m.state.profile.xp, 25);
  assert.equal(m.state.meta.writeCount, 25);
});

test('Beim Start gewinnt der NEUERE Stand (Snapshot neuer als IndexedDB)', async () => {
  const env = makeEnv();
  const m = env.manager();
  await m.load();
  await m.update((s) => void (s.profile.xp = 10));
  const stale = structuredClone(await env.backend.get(SAVE_KEY));
  await m.update((s) => void (s.profile.xp = 99));
  await env.backend.set(SAVE_KEY, stale); // IndexedDB "hinkt hinterher"
  const m2 = env.manager();
  await m2.load();
  assert.equal(m2.loadSource, 'snapshot');
  assert.equal(m2.state.profile.xp, 99);
  assert.equal((await env.backend.get(SAVE_KEY)).profile.xp, 99, 'IndexedDB wurde nicht geheilt');
});

test('Beim Start gewinnt der NEUERE Stand (IndexedDB neuer als Snapshot)', async () => {
  const env = makeEnv();
  const m = env.manager();
  await m.load();
  await m.update((s) => void (s.profile.xp = 5));
  const oldSnap = env.ls.getItem(SNAPSHOT_KEY);
  await m.update((s) => void (s.profile.xp = 6));
  env.ls.setItem(SNAPSHOT_KEY, oldSnap);
  const m2 = env.manager();
  await m2.load();
  assert.equal(m2.state.profile.xp, 6);
  assert.equal((await readSnapshot(env.ls)).profile.xp, 6, 'Snapshot wurde nicht geheilt');
});

test('IndexedDB leer (vom Browser gelöscht) -> Wiederherstellung aus Snapshot', async () => {
  const env = makeEnv();
  const m = env.manager();
  await m.load();
  await m.update((s) => void (s.profile.coins = 77));
  await env.backend.delete(SAVE_KEY);
  const m2 = env.manager();
  await m2.load();
  assert.equal(m2.loadSource, 'snapshot');
  assert.equal(m2.state.profile.coins, 77);
});

test('Defekter Snapshot wird ignoriert, IndexedDB bleibt maßgeblich', async () => {
  const env = makeEnv();
  const m = env.manager();
  await m.load();
  await m.update((s) => void (s.profile.xp = 8));
  env.ls.setItem(SNAPSHOT_KEY, 'gz:%%%kaputt%%%');
  const m2 = env.manager();
  await m2.load();
  assert.equal(m2.state.profile.xp, 8);
  assert.ok((await readSnapshot(env.ls)) !== null, 'Snapshot nicht repariert');
});

test('Ausfall von localStorage verhindert das Speichern nicht', async () => {
  const env = makeEnv();
  env.ls.setItem = () => {
    throw new Error('QuotaExceeded');
  };
  const m = env.manager();
  await m.load();
  await m.update((s) => void (s.profile.xp = 3));
  assert.equal((await env.backend.get(SAVE_KEY)).profile.xp, 3);
  assert.equal(m.health.snapshot, false);
});

test('Ausfall von IndexedDB: Snapshot fängt auf; fallen beide aus, gibt es einen Fehler', async () => {
  const env = makeEnv();
  const m = env.manager();
  await m.load();
  env.backend.set = async () => {
    throw new Error('IDB kaputt');
  };
  await m.update((s) => void (s.profile.xp = 4));
  assert.equal((await readSnapshot(env.ls)).profile.xp, 4);
  env.ls.setItem = () => {
    throw new Error('LS kaputt');
  };
  await assert.rejects(m.update((s) => void (s.profile.xp = 5)));
  assert.equal(m.state.profile.xp, 4, 'State darf sich bei Fehler nicht ändern');
});

test('Snapshot: gzip-Roundtrip, raw-Format und Umlaute/Diakritika', async () => {
  const save = defaultSave(1);
  save.profile.name = 'Șerban Țurcanu – ăâîșț äöü 🐻';
  const enc = await encodeSnapshot(save);
  assert.ok(enc.startsWith('gz:') || enc.startsWith('raw:'));
  assert.deepEqual(await decodeSnapshot(enc), save);
  assert.deepEqual(await decodeSnapshot('raw:' + JSON.stringify(save)), save);
  const ls = createMemoryStorage();
  assert.equal(await writeSnapshot(save, ls), true);
  assert.deepEqual(await readSnapshot(ls), save);
});

test('storage.persist() wird angefragt', async () => {
  let called = 0;
  const env = makeEnv({ storageApi: { persist: async () => (called++, true) } });
  const m = env.manager();
  assert.equal(await m.requestPersistence(), true);
  assert.equal(called, 1);
  const m2 = makeEnv().manager();
  assert.equal(await m2.requestPersistence(), null); // API fehlt -> kein Absturz
});

// ---------- Migration ----------
test('Migration: alter Spielstand ohne schemaVersion behält Werte und bekommt Defaults', () => {
  const old = { profile: { xp: 120, coins: 15 }, progress: { 'u01-l1': { status: 'done' } } };
  const out = migrate(old);
  assert.equal(out.schemaVersion, SCHEMA_VERSION);
  assert.equal(out.profile.xp, 120);
  assert.equal(out.profile.coins, 15);
  assert.equal(out.profile.hearts, 5);
  assert.deepEqual(out.progress['u01-l1'], { status: 'done' });
  assert.ok(out.settings && out.inventory && out.stats);
  assert.equal(old.schemaVersion, undefined, 'Eingabe darf nicht verändert werden');
});

test('Migration v1 -> v2: Spielstand aus Phase 1 bleibt erhalten, neue Einstellungen kommen dazu', () => {
  const v1 = defaultSave(5);
  v1.schemaVersion = 1;
  delete v1.settings.autoAudio;
  delete v1.settings.speaking;
  v1.profile.xp = 40;
  v1.profile.coins = 4;
  v1.settings.theme = 'dark';
  const out = migrate(v1);
  assert.equal(out.schemaVersion, SCHEMA_VERSION);
  assert.equal(out.profile.xp, 40);
  assert.equal(out.profile.coins, 4);
  assert.equal(out.settings.theme, 'dark', 'bestehende Einstellung darf nicht überschrieben werden');
  assert.equal(out.settings.autoAudio, true);
  assert.equal(out.settings.speaking, false);
});

test('Migration: aktuelle Version bleibt unverändert und ist idempotent', () => {
  const s = defaultSave(5);
  s.profile.xp = 9;
  assert.deepEqual(migrate(s), s);
  assert.deepEqual(migrate(migrate(s)), s);
});

test('Migration: mehrstufige Kette (v1 -> v2 -> v3) bewahrt Daten', () => {
  const migrations = {
    1: (s) => s,
    2: (s) => {
      s.profile.gems = s.profile.coins * 2;
      return s;
    },
    3: (s) => {
      s.settings.lang = 'de';
      return s;
    },
  };
  const v1 = { schemaVersion: 1, profile: { coins: 4, xp: 1 }, settings: {} };
  const out = migrate(v1, migrations, 3);
  assert.equal(out.schemaVersion, 3);
  assert.equal(out.profile.gems, 8);
  assert.equal(out.profile.xp, 1);
  assert.equal(out.settings.lang, 'de');
});

test('Migration: zu neuer oder ungültiger Spielstand wird abgelehnt', () => {
  assert.throws(() => migrate({ schemaVersion: SCHEMA_VERSION + 1 }), 'SAVE_TOO_NEW');
  assert.throws(() => migrate(null), 'SAVE_INVALID');
  assert.throws(() => migrate({ schemaVersion: -2 }), 'SAVE_INVALID');
  assert.throws(() => migrate({ schemaVersion: 'x' }), 'SAVE_INVALID');
});

test('Zu neuer Spielstand in IndexedDB wird beim Laden NICHT überschrieben', async () => {
  const env = makeEnv();
  const future = { ...defaultSave(1), schemaVersion: SCHEMA_VERSION + 5 };
  await env.backend.set(SAVE_KEY, future);
  await assert.rejects(env.manager().load(), 'SAVE_TOO_NEW');
  assert.equal((await env.backend.get(SAVE_KEY)).schemaVersion, SCHEMA_VERSION + 5);
});

test('Alter Spielstand in IndexedDB wird beim Laden migriert und zurückgeschrieben', async () => {
  const env = makeEnv();
  await env.backend.set(SAVE_KEY, { profile: { xp: 300, coins: 2 }, meta: { lastWriteAt: 5 } });
  const m = env.manager();
  await m.load();
  assert.equal(m.state.profile.xp, 300);
  assert.equal((await env.backend.get(SAVE_KEY)).schemaVersion, SCHEMA_VERSION);
});

// ---------- Export / Import ----------
function richSave() {
  const s = defaultSave(1_700_000_000_000);
  s.profile.name = 'Ștefan Țăran';
  s.profile.xp = 1234;
  s.profile.coins = 56;
  s.progress['u01-l1'] = { status: 'done', bestScore: 100, completedAt: 1 };
  s.words['ro-ființă'] = { ease: 2.1, interval: 6, due: 99, history: [1, 0, 1] };
  s.inventory.owned = ['hat-caciula', 'bg-carpati'];
  s.inventory.equipped = { head: 'hat-caciula' };
  s.meta.lastWriteAt = 42;
  return s;
}

test('Export -> Import ist verlustfrei (inkl. ș ț ă â î)', () => {
  const save = richSave();
  const { text, filename } = buildExport(save, Date.UTC(2026, 11, 21));
  assert.equal(filename, 'invata-romana-spielstand-2026-12-21.json');
  const res = parseImport(text);
  assert.ok(res.ok, res.error);
  assert.deepEqual(res.save, save);
  assert.equal(res.info.xp, 1234);
  assert.equal(res.info.lessons, 1);
});

test('Import lehnt kaputte Dateien ab', () => {
  const good = JSON.parse(buildExport(richSave()).text);
  assert.equal(parseImport('das ist kein json').ok, false);
  assert.equal(parseImport('{"app":"andere-app"}').ok, false);
  assert.equal(parseImport(JSON.stringify({ ...good, format: 99 })).ok, false);
  assert.equal(parseImport(JSON.stringify({ ...good, data: undefined })).ok, false);
  const tampered = structuredClone(good);
  tampered.data.profile.xp = 999999;
  const r = parseImport(JSON.stringify(tampered));
  assert.equal(r.ok, false);
  assert.ok(/Prüfsumme/.test(r.error));
});

test('Import lehnt strukturell ungültige Daten ab (auch bei korrekter Prüfsumme)', () => {
  const bad = richSave();
  bad.profile.xp = 'viel';
  const env = { app: 'invata-romana', format: 1, exportedAt: 1, checksum: checksum(JSON.stringify(bad)), data: bad };
  const r = parseImport(JSON.stringify(env));
  assert.equal(r.ok, false);
  assert.ok(/profile\.xp/.test(r.error));
});

test('Import eines Spielstands aus älterer Schema-Version migriert ihn', () => {
  const old = { schemaVersion: 0, profile: { xp: 77, coins: 1 } };
  const env = { app: 'invata-romana', format: 1, exportedAt: 1, checksum: checksum(JSON.stringify(old)), data: old };
  const r = parseImport(JSON.stringify(env));
  assert.ok(r.ok, r.error);
  assert.equal(r.save.profile.xp, 77);
  assert.equal(r.save.schemaVersion, SCHEMA_VERSION);
});

test('importSave ersetzt den Stand, legt Sicherheitskopie an und gewinnt gegen alten Snapshot', async () => {
  const env = makeEnv();
  const m = env.manager();
  await m.load();
  await m.update((s) => void (s.profile.xp = 5));
  const res = parseImport(buildExport(richSave()).text);
  await m.importSave(res.save);
  assert.equal(m.state.profile.xp, 1234);
  const safety = await m.getSafetyCopy('pre-import');
  assert.equal(safety.save.profile.xp, 5, 'Sicherheitskopie fehlt');
  const m2 = env.manager();
  await m2.load();
  assert.equal(m2.state.profile.xp, 1234);
  assert.equal(m2.state.words['ro-ființă'].interval, 6);
});

test('Reset verlangt doppelte Bestätigung + Export, legt Sicherheitskopie an', async () => {
  const env = makeEnv();
  const m = env.manager();
  await m.load();
  await m.update((s) => void (s.profile.xp = 500));
  await assert.rejects(m.reset());
  await assert.rejects(m.reset({ confirmations: 1, exported: true }));
  await assert.rejects(m.reset({ confirmations: 2, exported: false }));
  assert.equal(m.state.profile.xp, 500, 'Reset darf ohne Bestätigung nichts ändern');
  await m.reset({ confirmations: 2, exported: true });
  assert.equal(m.state.profile.xp, 0);
  assert.equal((await m.getSafetyCopy('pre-reset')).save.profile.xp, 500);
  const m2 = env.manager();
  await m2.load();
  assert.equal(m2.state.profile.xp, 0, 'alter Snapshot hat den Reset überstimmt');
});

test('Wöchentliche Backup-Erinnerung', async () => {
  let t = 1_700_000_000_000;
  const env = makeEnv();
  const m = new SaveManager({ backend: env.backend, ls: env.ls, now: () => t });
  await m.load();
  assert.equal(m.isBackupDue(), false, 'ohne Fortschritt keine Erinnerung');
  await m.update((s) => void (s.profile.xp = 1));
  assert.equal(m.isBackupDue(), false);
  t += 8 * 24 * 3600 * 1000;
  assert.equal(m.isBackupDue(), true);
  await m.markBackupDone();
  assert.equal(m.isBackupDue(), false);
  t += 6 * 24 * 3600 * 1000;
  assert.equal(m.isBackupDue(), false);
  t += 2 * 24 * 3600 * 1000;
  assert.equal(m.isBackupDue(), true);
});

// ---------- Echte IndexedDB (nur im Browser) ----------
if (typeof indexedDB !== 'undefined') {
  test('[Browser] Echte IndexedDB: schreiben, lesen, löschen, Neustart', async () => {
    const name = 'invata-romana-test-' + Math.random().toString(36).slice(2);
    const b1 = createIdbBackend(indexedDB, name);
    assert.equal(await b1.get('x'), undefined);
    await b1.set('x', { a: 'ș ț ă', n: [1, 2, 3] });
    const b2 = createIdbBackend(indexedDB, name); // neue Verbindung = "Neustart"
    assert.deepEqual(await b2.get('x'), { a: 'ș ț ă', n: [1, 2, 3] });
    await b2.delete('x');
    assert.equal(await b2.get('x'), undefined);
    const m = new SaveManager({ backend: b2, ls: createMemoryStorage() });
    await m.load();
    await m.update((s) => void (s.profile.xp = 11));
    const m2 = new SaveManager({ backend: createIdbBackend(indexedDB, name), ls: createMemoryStorage() });
    await m2.load();
    assert.equal(m2.state.profile.xp, 11);
    indexedDB.deleteDatabase(name);
  });
}
