// Legt die ganze App im Gerät ab, damit sie ohne Netz startet. VERSION setzt veroeffentlichen.sh.
const VERSION = '3fa087f0fa';
const NAME = 'skibuch-' + VERSION;
const FILES = ['./', 'style.css', 'app.js', 'model.js', 'scene.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(names => Promise.all(names.filter(n => n.startsWith('skibuch-') && n !== NAME).map(n => caches.delete(n))))));

// Die Seite meldet sich, sobald sie fertig geladen ist; so mischen sich nie alte und neue Dateien.
self.addEventListener('message', e => { if (e.data === 'aktivieren') self.skipWaiting(); });

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(NAME).then(c => c.match(e.request, { ignoreSearch: true })).then(hit => hit ?? fetch(e.request)));
});
