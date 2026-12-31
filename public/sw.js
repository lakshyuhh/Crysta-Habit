const CACHE_NAME = 'crysta-v8';
const CORE_ASSETS = ['/manifest.webmanifest', '/crystal-icon-192.png', '/crystal-icon-512.png', '/crystal-icon.svg', '/favicon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE_ASSETS);

    const response = await fetch('/');
    if (response.ok) {
      await cache.put('/', response.clone());
      const html = await response.text();
      const assetUrls = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)]
        .map((match) => match[1])
        .filter((url) => url.startsWith('/'));

      await Promise.all(assetUrls.map(async (url) => {
        try {
          const assetResponse = await fetch(url);
          if (assetResponse.ok) await cache.put(url, assetResponse.clone());
        } catch (error) {
          // A failed optional asset should not prevent the app shell from installing.
        }
      }));
    }

    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);

    // Pages come from the network first, so a refresh shows the latest version. The cache covers offline use.
    if (event.request.mode === 'navigate') {
      try {
        const fresh = await fetch(event.request);
        if (fresh.ok) {
          await cache.put(event.request, fresh.clone());
          return fresh;
        }
      } catch (error) {
        // Offline: fall through to the cached copy.
      }
    }

    const cached = await cache.match(event.request) || await cache.match(url.pathname);

    if (cached) {
      event.waitUntil(fetch(event.request).then((response) => {
        if (response.ok) cache.put(event.request, response.clone());
      }).catch(() => undefined));
      return cached;
    }

    try {
      const response = await fetch(event.request);
      if (response.ok) await cache.put(event.request, response.clone());
      return response;
    } catch (error) {
      if (event.request.mode === 'navigate') {
        const shell = await cache.match('/') || await cache.match('/index.html');
        if (shell) return shell;
      }
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    }
  })());
});
