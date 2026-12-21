// Schlanker Key-Value-Wrapper. Hauptspeicher ist IndexedDB, für Tests/Fallback gibt es ein Memory-Backend.
// Backend-Schnittstelle: async get(key), async set(key, value), async delete(key)

export function createMemoryBackend() {
  const map = new Map();
  return {
    name: 'memory',
    async get(key) {
      return map.has(key) ? structuredClone(map.get(key)) : undefined;
    },
    async set(key, value) {
      map.set(key, structuredClone(value));
    },
    async delete(key) {
      map.delete(key);
    },
  };
}

export function createIdbBackend(factory = globalThis.indexedDB, dbName = 'invata-romana') {
  if (!factory) throw new Error('IndexedDB nicht verfügbar');
  const STORE = 'kv';
  let dbPromise = null;

  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = factory.open(dbName, 1); // 1 = Struktur der Datenbank, NICHT das Spielstand-Schema
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
        req.onblocked = () => reject(new Error('IndexedDB blockiert'));
      });
      dbPromise.catch(() => {
        dbPromise = null;
      });
    }
    return dbPromise;
  }

  async function tx(mode, work) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const store = t.objectStore(STORE);
      let result;
      const req = work(store);
      if (req) req.onsuccess = () => (result = req.result);
      // Erst bei oncomplete ist die Transaktion wirklich dauerhaft geschrieben.
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('Transaktion abgebrochen'));
    });
  }

  return {
    name: 'indexeddb',
    get: (key) => tx('readonly', (s) => s.get(key)),
    set: (key, value) => tx('readwrite', (s) => s.put(value, key)),
    delete: (key) => tx('readwrite', (s) => s.delete(key)),
  };
}
