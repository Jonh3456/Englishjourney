// Service worker: o app abre mesmo com conexão ruim. Rede primeiro; cache só como reserva.
const CACHE = 'sj-v2-reorg';
const SHELL = ['/', '/index.html', '/css/app.css', '/js/app.js', '/js/util.js', '/js/engine.js', '/js/store-local.js', '/js/store-cloud.js', '/manifest.webmanifest', '/icons/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(
    fetch(r).then(resp => { const copy = resp.clone(); caches.open(CACHE).then(c => c.put(r, copy)).catch(() => {}); return resp; })
      .catch(() => caches.match(r).then(m => m || caches.match('/index.html')))
  );
});
