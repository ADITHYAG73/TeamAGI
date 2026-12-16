/* TeamAGI service worker — precached app shell, offline lessons.
 * Never caches /api/* (Coach feedback must be live or honestly degraded).
 *
 * The build (vite.config.ts → swPrecacheManifest) replaces the two tokens below with a
 * content-derived build id and the exact list of hashed files in dist/. Each deploy therefore
 * ships a byte-different sw.js, the browser installs it alongside the old one, precaches the new
 * assets atomically, and the app shows "update ready". Until the user accepts, the old worker
 * keeps serving the old index.html + old assets from its own cache, so a page is never mixed. */
const BUILD_ID = '__TEAMAGI_BUILD_ID__';
const PRECACHE = /*__TEAMAGI_PRECACHE__*/[];
const VERSION = 'teamagi-' + BUILD_ID;
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/icon.svg'];

// Fallback for an un-stamped sw.js (should not happen in a real build): discover hashed assets
// from index.html and the entry chunk at install time.
async function discoverAssets() {
  const html = await (await fetch('/index.html', { cache: 'no-store' })).text();
  const entry = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  const lazy = new Set();
  for (const url of entry.filter((u) => u.endsWith('.js'))) {
    const js = await (await fetch(url, { cache: 'no-store' })).text();
    for (const m of js.matchAll(/["'`](?:\.\/|\/?assets\/)([\w.-]+\.(?:js|css))["'`]/g)) lazy.add('/assets/' + m[1]);
  }
  return [...entry, ...lazy];
}

async function precache() {
  const cache = await caches.open(VERSION);
  const assets = PRECACHE.length ? PRECACHE : await discoverAssets().catch((err) => {
    console.warn('[sw] asset discovery failed', err);
    return [];
  });
  // addAll is atomic: if any file fails, install fails and the previous worker stays in charge.
  await cache.addAll([...new Set([...SHELL, ...assets])]);
  console.info('[sw] precached', VERSION, assets.length + SHELL.length, 'urls');
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('teamagi-') && k !== VERSION).map((k) => caches.delete(k)));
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
  if (url.pathname === '/sw.js') return; // the browser's update check must always hit the network
  if (url.pathname === '/share' || url.pathname.startsWith('/share/')) return; // server-rendered OG card: network only

  // Navigations (any SPA route): this worker's own index.html, so HTML and hashed assets always
  // come from the same build. Network only if the shell is somehow missing.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(VERSION);
        const cached = await cache.match('/index.html');
        if (cached) return cached;
        try {
          return await fetch(req);
        } catch {
          return new Response('Offline and not cached yet. Reconnect once to install TeamAGI.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }
      })(),
    );
    return;
  }

  // Static files: cache first, then network (and remember same-origin static files).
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
      } catch {
        return new Response('', { status: 504 });
      }
    })(),
  );
});
