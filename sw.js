// BERFISTA service worker: required for iOS Home Screen Web Push.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  // Remove only old app caches; never unregister this worker.
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith("berfista-")).map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener("push", event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) { data = { body: event.data ? event.data.text() : "Yeni bir mesajın var 💗" }; }
  const title = data.title || "BERFISTA ♡";
  const options = { body: data.body || "Sana küçük bir mesaj var.", icon: "icon-180-v6.png", badge: "icon-180-v6.png", tag: "berfista-message", renotify: true, data: { url: data.url || "/" } };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const client of list) if (client.url.startsWith(self.location.origin) && "focus" in client) return client.focus();
    return self.clients.openWindow ? self.clients.openWindow(target) : undefined;
  }));
});
