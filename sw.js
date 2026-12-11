// __BUILD__ is replaced per deploy (tools/build.mjs) so every deploy gets its own cache.
// index.html and engine.js are cached together and served from that cache, so they never mix versions.
// A new worker waits until the page asks for it ("업데이트 적용"), then old caches are dropped.
const VERSION = '__BUILD__';
const CACHE = `hr-${VERSION}`;
const CORE = ['./index.html', `./engine.js?v=${VERSION}`, './manifest.webmanifest', './icon-180.png'];
const TIMEOUT_MS = 3000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('hr-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const coreUrl = (req) => {
  const u = new URL(req.url);
  if (req.mode === 'navigate' || u.pathname.endsWith('/index.html')) return './index.html';
  if (u.pathname.endsWith('/engine.js')) return u.searchParams.get('v') === VERSION ? `./engine.js?v=${VERSION}` : null;
  const name = `./${u.pathname.split('/').pop()}`;
  return CORE.includes(name) ? name : null;
};

function networkFirst(req) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done && r) { done = true; resolve(r); } };
    const fallback = () => caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true }));
    const timer = setTimeout(() => fallback().then(finish), TIMEOUT_MS);
    fetch(req).then((res) => {
      clearTimeout(timer);
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      finish(res);
    }).catch(() => {
      clearTimeout(timer);
      fallback().then((hit) => finish(hit || Response.error()));
    });
  });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const core = coreUrl(req);
  if (!core) { e.respondWith(networkFirst(req)); return; }
  e.respondWith(caches.open(CACHE).then((c) => c.match(core)).then((hit) => hit || fetch(req)));
});
