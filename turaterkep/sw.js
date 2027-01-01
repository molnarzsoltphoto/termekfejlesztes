// Az app fájljai offline is meglegyenek. Módosításkor a VERZIO-t növelni kell.
const VERZIO = 'turaterkep-6';
const FAJLOK = ['./', 'app.css', 'app.js', 'forras.js', 'stilus.js', 'hegyek.js', 'terv.js', 'utvonal.js', 'menetrend.js', 'ido.js', 'haza.js', 'kor.js', 'kereso.js', 'manifest.webmanifest', 'ikon-180.png', 'ikon-192.png', 'ikon-512.png',
  'lib/maplibre-gl.css', 'lib/maplibre-gl.mjs', 'lib/maplibre-gl-worker.mjs', 'lib/pmtiles.js', 'lib/maplibre-contour.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERZIO)
  .then(c => c.addAll(FAJLOK.map(f => new Request(f, {cache: 'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n.startsWith('turaterkep-') && n !== VERZIO).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(VERZIO).then(async c => await c.match(e.request.mode === 'navigate' ? './' : e.request, {ignoreSearch: true}) || fetch(e.request)));
});
