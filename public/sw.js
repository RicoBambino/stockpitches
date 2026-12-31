/* Shows notifications and opens the page they are about. It keeps no pages and sees no other traffic. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    // An unreadable message still has to show something, or the browser warns the reader itself.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || 'Something changed on your stocks', {
      body: message.body || 'Open your inbox to see it.',
      icon: '/icon-192.png',
      tag: message.tag || 'updates',
      data: { url: message.url || '/portfolio/inbox' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const wanted = new URL(event.notification.data?.url || '/', self.location.origin);
  const url = wanted.origin === self.location.origin ? wanted.href : self.location.origin;
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then(async (open) => {
      const tab = open[0];
      if (!tab) return self.clients.openWindow(url);
      await tab.focus();
      return tab.navigate(url).catch(() => self.clients.openWindow(url));
    })
  );
});
