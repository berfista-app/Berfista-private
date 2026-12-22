// BERFISTA v10 service-worker cleanup. BERFISTA intentionally avoids offline shell caching
// so the server-side password gate cannot be bypassed by a stale cached page.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.map(key => caches.delete(key)));
  await self.registration.unregister();
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const client of clients) client.navigate(client.url);
})()));
