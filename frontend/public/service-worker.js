// Let's Chat — Service Worker for Web Push notifications
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try { payload = event.data.json(); } catch { payload = { title: 'Let\'s Chat', body: event.data.text() }; }

  const title = payload.title || 'Let\'s Chat';
  const options = {
    body: payload.body || 'New notification',
    icon: payload.icon || '/favicon.png',
    badge: '/favicon.png',
    vibrate: [400, 200, 400, 200, 400, 1000],
    tag: payload.tag || 'letschat-notification',
    requireInteraction: payload.type === 'call',
    data: payload.data || {},
    actions: payload.actions || [],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const url = data.url || '/messages';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const c of clients) {
        if ('focus' in c) {
          c.postMessage({ type: 'notification-click', data });
          return c.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});