// Service Worker: App-Shell und Lerninhalte offline verfügbar (stale-while-revalidate).
// Bei jeder Änderung an gecachten Dateien CACHE hochzählen. Spielstände liegen in IndexedDB und sind davon NICHT betroffen.
const CACHE = 'invata-romana-v4';
const SHELL = [
  './',
  'index.html',
  'manifest.json',
  'css/base.css',
  'css/components.css',
  'css/learning.css',
  'css/gamification.css',
  'css/avatar.css',
  'css/animations.css',
  'js/avatar/layers.js',
  'js/avatar/inventory.js',
  'js/views/avatar.js',
  'js/app.js',
  'js/answer-check.js',
  'js/audio.js',
  'js/content.js',
  'js/db.js',
  'js/exercise-builder.js',
  'js/export-import.js',
  'js/learning.js',
  'js/migrations.js',
  'js/router.js',
  'js/save-manager.js',
  'js/session.js',
  'js/srs.js',
  'js/storage-backup.js',
  'js/ui.js',
  'js/exercises/dom.js',
  'js/exercises/index.js',
  'js/exercises/choice.js',
  'js/exercises/match.js',
  'js/exercises/translate.js',
  'js/exercises/tiles.js',
  'js/exercises/listen.js',
  'js/exercises/gap.js',
  'js/exercises/speak.js',
  'js/views/lesson.js',
  'js/views/path.js',
  'js/gamification/achievements.js',
  'js/gamification/coins.js',
  'js/gamification/confetti.js',
  'js/gamification/data.js',
  'js/gamification/engine.js',
  'js/gamification/hearts.js',
  'js/gamification/levels.js',
  'js/gamification/quests.js',
  'js/gamification/shop.js',
  'js/gamification/sounds.js',
  'js/gamification/streak.js',
  'data/achievements.json',
  'data/quests.json',
  'data/shop.json',
  'data/units/index.json',
  'data/units/unit-01.json',
  'data/units/unit-02.json',
  'data/units/unit-03.json',
  'data/units/unit-04.json',
  'data/units/unit-05.json',
  'data/units/unit-06.json',
  'data/units/unit-07.json',
  'data/units/unit-08.json',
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
        event.waitUntil(network); // Hintergrund-Update ohne Absturz bei Offline
        return cached;
      }
      return (await network) || (req.mode === 'navigate' ? cache.match('index.html') : Response.error());
    }),
  );
});
