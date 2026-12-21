// מאפשר לאפליקציה להיפתח גם בלי אינטרנט, ומתקין אותה כאפליקציה.
// שומר רק את קובצי הקוד. אף פעם לא נתונים.
const CACHE = 'budget-app-v16';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll([
    './', './index.html', './style.css', './settings.js', './icon.svg', './apple-touch-icon.png', './icon-192.png', './icon-512.png', './manifest.webmanifest',
    './lib/pdf.min.js', './lib/pdf.worker.min.js',
    './js/core.js', './js/settings-store.js', './js/classify.js', './js/loaders.js', './js/importer.js', './js/storage.js', './js/vault.js', './js/drive.js', './js/app.js',
    './js/parsers/leumi-card-html.js', './js/parsers/isracard-pdf.js', './js/parsers/leumi-bank-pdf.js',
  ])));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
// קודם מהרשת (כדי לקבל עדכונים), ואם אין רשת — מהעותק השמור
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // בקשות לגוגל (הקובץ המוצפן, ההתחברות) לא נשמרות במטמון בכלל
  if (new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
