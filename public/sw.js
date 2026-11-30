/* JEKPE service worker: network-first for static assets only; API calls are never cached. */
const PREFIX = 'jekpe-', C = PREFIX + 'v2-' + self.registration.scope.length;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
const isStatic = p => /^\/(js|css)\/[\w.-]+$|^\/(icon-.*\.png|manifest\.json|index\.html)$/.test(p);
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !isStatic(u.pathname)) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(C).then(c => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('/index.html').then(h => h || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })))));
});
