// Offline-Speicher. Bei jeder Änderung an der App VERSION erhöhen, sonst bleibt auf dem Handy der alte Stand.
const VERSION = '1.12.0';
const CACHE = 'eat-' + VERSION;
// Die große Produktliste hat einen eigenen Speicher, damit sie nicht bei jedem Update neu geladen wird.
// Nach jedem Lauf von tools/produkte.py das Datum hier ändern.
const LIST = 'eat-liste-2026-12-29', PRODUCTS = 'data/produkte.txt';
const FILES = [
  './', 'index.html', 'app.css', 'manifest.json', 'js/app.js', 'js/ui.js', 'js/store.js', 'js/foods.js', 'js/nutri.js', 'js/scan.js', 'js/recipes.js', 'js/move.js',
  'data/bls.json', 'data/rezepte.json', 'vendor/zxing-reader.js', 'vendor/zxing_reader.wasm', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
];

self.addEventListener('install', e => {
  // cache: 'reload' umgeht den 10-Minuten-Zwischenspeicher von GitHub Pages
  // Klappt das Laden der Liste nicht, gilt das Update trotzdem. Sie kommt dann bei der ersten Suche.
  const list = caches.open(LIST).then(async c => (await c.match(PRODUCTS)) || c.add(new Request(PRODUCTS, { cache: 'reload' }))).catch(() => {});
  e.waitUntil(Promise.all([caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))), list]).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  // Nur eigene Caches löschen: die Gym-App liegt unter derselben Adresse
  e.waitUntil(caches.keys().then(all => Promise.all(all.filter(k => k.startsWith('eat-') && k !== CACHE && k !== LIST).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(url.pathname.endsWith('/' + PRODUCTS) ? LIST : CACHE).then(async cache => {
    const key = e.request.mode === 'navigate' ? './' : e.request;
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
    const fresh = await fetch(e.request);
    if (fresh.ok) await cache.put(key, fresh.clone());
    return fresh;
  }));
});
