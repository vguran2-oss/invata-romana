// Zentrale Spielstand-Verwaltung: Laden (beide Quellen vergleichen), Speichern (doppelt), Import, Reset.
import { defaultSave, migrate } from './migrations.js';
import { pickNewer, readSnapshot, writeSnapshot } from './storage-backup.js';

export const SAVE_KEY = 'save';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export class SaveManager {
  constructor({ backend, ls, storageApi = null, now = () => Date.now() }) {
    this.backend = backend;
    this.ls = ls;
    this.storageApi = storageApi;
    this.now = now;
    this.state = null;
    this.loadSource = null; // 'primary' | 'snapshot' | 'new'
    this.warnings = [];
    this.health = { backend: true, snapshot: true };
    this._tail = Promise.resolve();
    this._listeners = new Set();
  }

  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    for (const fn of this._listeners) fn(this.state);
  }

  /** Lädt beide Quellen, nimmt die neuere und heilt die andere. Wirft SAVE_TOO_NEW, ohne etwas zu überschreiben. */
  async load() {
    let primary = null;
    let snapshot = null;
    let tooNew = null;

    for (const [name, reader] of [
      ['IndexedDB', () => this.backend.get(SAVE_KEY)],
      ['Backup', () => readSnapshot(this.ls)],
    ]) {
      try {
        const raw = await reader();
        if (raw) {
          const migrated = migrate(raw);
          if (name === 'IndexedDB') primary = migrated;
          else snapshot = migrated;
        }
      } catch (e) {
        if (e.code === 'SAVE_TOO_NEW') tooNew = e;
        else this.warnings.push(`${name}: ${e.message}`);
      }
    }
    if (tooNew) throw tooNew;

    const { save, source } = pickNewer(primary, snapshot);
    this.state = save ?? defaultSave(this.now());
    this.loadSource = save ? source : 'new';
    await this._persist(this.state); // heilt die jeweils andere Quelle, ohne lastWriteAt zu ändern
    this._emit();
    return this.state;
  }

  async _persist(state) {
    let err = null;
    try {
      await this.backend.set(SAVE_KEY, state);
      this.health.backend = true;
    } catch (e) {
      err = e;
      this.health.backend = false;
      this.warnings.push(`IndexedDB schreiben fehlgeschlagen: ${e.message}`);
    }
    this.health.snapshot = await writeSnapshot(state, this.ls);
    if (err && !this.health.snapshot) throw err; // beide Speicher kaputt: Fehler nicht verschlucken
  }

  /** Änderungen laufen nacheinander (Warteschlange) und werden sofort in beide Speicher geschrieben. */
  update(mutator) {
    const run = async () => {
      const draft = structuredClone(this.state);
      mutator(draft);
      draft.meta.lastWriteAt = Math.max(this.now(), this.state.meta.lastWriteAt + 1);
      draft.meta.writeCount += 1;
      await this._persist(draft);
      this.state = draft;
      this._emit();
      return draft;
    };
    const p = this._tail.then(run);
    this._tail = p.catch(() => {});
    return p;
  }

  /** Fragt dauerhaften Speicher an, damit der Browser die Daten nicht automatisch löscht. */
  async requestPersistence() {
    try {
      if (!this.storageApi?.persist) return null;
      if (await this.storageApi.persist()) return true;
      return (await this.storageApi.persisted?.()) ?? false;
    } catch {
      return null;
    }
  }

  markBackupDone() {
    return this.update((s) => {
      s.meta.lastBackupAt = this.now();
    });
  }

  isBackupDue() {
    const s = this.state;
    if (!s || s.meta.writeCount === 0) return false;
    const last = s.meta.lastBackupAt || s.meta.createdAt;
    return this.now() - last > WEEK_MS;
  }

  async _safetyCopy(name) {
    await this.backend.set(`safety:${name}`, { savedAt: this.now(), save: this.state });
  }

  async getSafetyCopy(name) {
    return this.backend.get(`safety:${name}`);
  }

  /** Ersetzt den Spielstand durch bereits geprüfte, migrierte Daten. Sichert vorher den aktuellen Stand. */
  importSave(validSave) {
    const run = async () => {
      await this._safetyCopy('pre-import');
      const next = structuredClone(validSave);
      next.meta.lastWriteAt = Math.max(this.now(), this.state.meta.lastWriteAt + 1); // muss den alten Snapshot schlagen
      await this._persist(next);
      this.state = next;
      this._emit();
      return next;
    };
    const p = this._tail.then(run);
    this._tail = p.catch(() => {});
    return p;
  }

  /** Reset nur mit doppelter Bestätigung UND vorherigem Export. Legt zusätzlich eine Sicherheitskopie an. */
  reset({ confirmations = 0, exported = false } = {}) {
    if (confirmations < 2 || !exported) {
      return Promise.reject(new Error('Reset erfordert doppelte Bestätigung und vorherigen Export.'));
    }
    const run = async () => {
      await this._safetyCopy('pre-reset');
      const next = defaultSave(this.now());
      next.meta.lastWriteAt = Math.max(this.now(), this.state.meta.lastWriteAt + 1);
      await this._persist(next);
      this.state = next;
      this._emit();
      return next;
    };
    const p = this._tail.then(run);
    this._tail = p.catch(() => {});
    return p;
  }
}
