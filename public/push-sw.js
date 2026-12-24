/* New-song notifications. Loaded into the app's service worker (see vite.config.js). */

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Aalayam Bhajans", {
      body: data.body || "New songs have been added.",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: data.tag || "new-songs",
      data: { url: data.url || "/" },
    })
  );
});

/* Tapping the notification opens the song, reusing an open app window if there is one. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open) return open.navigate(url).then((w) => (w || open).focus());
      return self.clients.openWindow(url);
    })
  );
});
