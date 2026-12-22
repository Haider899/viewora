// U-Ads Minimal Pass-Through Service Worker (Standard W3C PWA — Zero Stale Caching)
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Always fetch live from network so balances, videos, and admin updates are never stale
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request));
});
