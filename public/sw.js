// Client Desk service worker: shows meeting reminders sent by the server,
// even when no Client Desk tab is open.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { title: 'Client Desk', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Meeting reminder', {
    body: d.body || '', tag: d.tag || 'cd', renotify: true, requireInteraction: true,
    data: { url: d.url || '/', meet: d.meet || '' },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href;
  const id = (url.match(/#remind-(.+)$/) || [])[1];
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const w of list) {
      if (w.url.startsWith(self.location.origin)) { if (id) w.postMessage({ open: decodeURIComponent(id) }); return w.focus(); }
    }
    return self.clients.openWindow(url);
  }));
});
