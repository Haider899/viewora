// U-Ads Standard W3C PWA Service Worker (Zero Stale Caching + Web Push Notifications)
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Always let /api/ requests bypass SW completely so auth/login/me calls NEVER fail with SW 503 Offline!
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  try {
    const url = new URL(event.request.url);
    if (url.pathname.startsWith('/api/')) return;
  } catch {
    return;
  }
  event.respondWith(
    fetch(event.request).catch(() => new Response('Offline', { status: 503, statusText: 'Offline' }))
  );
});

// Item #10: Web Push Notification outside the app (phone screen, even when app is closed)
// Uses OS default short notification sound (~1s) and never auto-opens the in-app DM modal.
self.addEventListener('push', (event) => {
  let payload = {
    title: 'New Message from U-Ads',
    body: 'You have a new message from U-Ads Administration.',
    url: '/?fromPush=1',
    dmId: '',
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    try {
      const text = event.data ? event.data.text() : '';
      if (text) payload.body = text;
    } catch {}
  }

  const targetUrl = payload.dmId
    ? `/?fromPush=1&dmId=${encodeURIComponent(payload.dmId)}`
    : payload.url || '/?fromPush=1';

  event.waitUntil(
    self.registration.showNotification(payload.title || 'New Message from U-Ads', {
      body: payload.body || 'Open U-Ads to read your message.',
      icon: '/uads-icon-192.png',
      badge: '/uads-icon-192.png',
      tag: payload.dmId ? `uads-dm-${payload.dmId}` : 'uads-admin-msg',
      renotify: true,
      silent: false,
      vibrate: [250, 120, 250],
      data: {
        url: targetUrl,
        dmId: payload.dmId || '',
      },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || '/?fromPush=1';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({ type: 'UADS_PUSH_CLICKED', dmId: data.dmId || '' });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
