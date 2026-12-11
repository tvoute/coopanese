// Coopanese service worker: keeps the whole app available offline and updates quietly.
const VERSION = '__VERSION__';
const CACHE = 'coopanese-' + VERSION;
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const list = await (await fetch('precache.json', { cache: 'no-cache' })).json();
    const c = await caches.open(CACHE);
    await c.addAll(['./', 'demo/', ...list.files]);
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('coopanese-') && k !== CACHE && k !== 'coopanese-tts-v1') await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(e.request, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(e.request); } catch (err) { return (await c.match(/\/demo\//.test(url.pathname) ? 'demo/' : './')) || Response.error(); } // offline: the demo falls back to the demo page, never to the app's
  })());
});
