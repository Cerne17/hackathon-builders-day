// Service worker for the passenger trip notifications ("Avisar fora do app").
// Chrome on Android only shows notifications through a service worker.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((abertas) => {
      const app = abertas.find((c) => c.url.includes("/passageiro"));
      return app ? app.focus() : self.clients.openWindow("/passageiro");
    }),
  );
});
