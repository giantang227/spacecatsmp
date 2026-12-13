// Space Cat SMP Service Worker for Offline Caching & Fast PWA Loads
const CACHE_NAME = 'space-cat-smp-v6';
const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './map.png'
];

// Install event: cache core application shell resiliently
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(STATIC_ASSETS.map((url) => cache.add(url)))
    )
  );
  self.skipWaiting();
});

// Activate event: clean up old caches immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((name) => name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
    })
  );
  self.clients.claim();
});

// Fetch event: network-first so newly pushed HTML and map.png appear right away
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Never cache live Minecraft server telemetry APIs or DNS probes
  if (
    url.hostname.includes('mcsrvstat.us') ||
    url.hostname.includes('mcstatus.io') ||
    url.hostname.includes('cloudflare-dns.com') ||
    url.hostname.includes('dns.google')
  ) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }));
    return;
  }

  // Network-first for HTML, manifest, and map.png so GitHub Pages updates sync immediately
  event.respondWith(
    fetch(event.request, { cache: 'no-cache' })
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const copy = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return networkResponse;
      })
      .catch(() => caches.match(event.request))
  );
});hes.match(event.request).then((cachedResponse) => {
      return cachedResponse || fetch(event.request);
    })
  );
});