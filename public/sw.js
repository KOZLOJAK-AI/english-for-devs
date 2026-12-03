const CACHE = 'efd-shell-v1';
const SHELL = [
  '/', '/index.html', '/style.css', '/app.js', '/manifest.webmanifest',
  '/screens/home.js', '/screens/flashcards.js', '/screens/interview.js', '/screens/interview.css', '/screens/interview-match.js',
  '/screens/work.js', '/screens/work-match.js', '/screens/work.css', '/screens/cv.js',
  '/icons/icon-192.png',
  '/screens/cv.css', '/screens/cv-fill.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    // API: zawsze sieć, bez cache; offline -> czytelny błąd JSON
    e.respondWith(fetch(e.request).catch(() => new Response(JSON.stringify({ error: 'Brak sieci' }), {
      status: 503, headers: { 'content-type': 'application/json' },
    })));
    return;
  }
  // Powłoka: najpierw sieć (świeże pliki), a bez sieci - kopia z cache.
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(async () => (await caches.match(e.request)) || (e.request.mode === 'navigate' ? caches.match('/index.html') : Response.error())),
  );
});
