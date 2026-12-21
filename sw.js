// BERFISTA v11: registered worker placeholder. Push delivery will be enabled in a later phase.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", event => { event.notification.close(); event.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(list => list.length ? list[0].focus() : self.clients.openWindow("/"))); });
