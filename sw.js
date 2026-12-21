// Service Worker: App-Shell offline verfügbar (stale-while-revalidate).
// Bei jeder Änderung an gecachten Dateien CACHE hochzählen. Spielstände liegen in IndexedDB und sind davon NICHT betroffen.
const CACHE = 'invata-romana-v1';
const SHELL = [
  './',
  'index.html',
  'manifest.json',
  'css/base.css',
  'css/components.css',
  'css/animations.css',
  'js/app.js',
  'js/db.js',
  'js/export-import.js',
  'js/migrations.js',
  'js/router.js',
  'js/save-manager.js',
  'js/storage-backup.js',
  'js/ui.js',
  'assets/icons/icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req, { ignoreSearch: true });
      const network = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => null);
      if (cached) {
        network; // Hintergrund-Update
        return cached;
      }
      return (await network) || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
    }),
  );
});
