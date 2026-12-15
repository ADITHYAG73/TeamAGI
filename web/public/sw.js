/* TeamAGI service worker — cache-first app shell, offline lessons.
 * Never caches /api/* (Coach feedback must be live or honestly degraded). */
const VERSION = 'teamagi-v1';
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];

async function precache() {
  const cache = await caches.open(VERSION);
  await cache.addAll(SHELL);
  // Pull hashed /assets/* referenced by index.html so the very first visit works offline next time.
  try {
    const res = await fetch('/index.html', { cache: 'no-store' });
    const html = await res.text();
    const entry = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
    // Lazy chunks are referenced by name inside the entry script; precache them too.
    const lazy = new Set();
    for (const url of entry.filter((u) => u.endsWith('.js'))) {
      const js = await (await fetch(url, { cache: 'no-store' })).text();
      // Vite references sibling chunks as "./Name-hash.js" (or "assets/Name-hash.js").
      for (const m of js.matchAll(/["'`](?:\.\/|\/?assets\/)([\w.-]+\.(?:js|css))["'`]/g)) lazy.add('/assets/' + m[1]);
    }
    await cache.addAll([...new Set([...entry, ...lazy])]);
  } catch (err) {
    console.warn('[sw] asset precache skipped', err);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return; // network only, never cached

  // Navigations: cached shell first, refresh it in the background.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(VERSION);
        const cached = await cache.match('/index.html');
        const network = fetch(req)
          .then((res) => {
            if (res.ok) cache.put('/index.html', res.clone());
            return res;
          })
          .catch(() => undefined);
        if (cached) {
          event.waitUntil(network);
          return cached;
        }
        return (await network) || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      })(),
    );
    return;
  }

  // Static files: cache first, then network (and remember it).
  event.respondWith(
    (async () => {
      const cache = await caches.open(VERSION);
      const cached = await cache.match(req);
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res.ok && (url.pathname.startsWith('/assets/') || SHELL.includes(url.pathname) || url.pathname.startsWith('/content/'))) {
          cache.put(req, res.clone());
        }
        return res;
      } catch (err) {
        return new Response('', { status: 504 });
      }
    })(),
  );
});
