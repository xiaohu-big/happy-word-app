const hadActiveWorker = Boolean(self.registration.active)

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim()
      if (!hadActiveWorker) return

      // Navigate existing windows so even pre-updater builds receive the
      // newest app shell as soon as this worker takes control.
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      })
      for (const client of clients) {
        void client.navigate(client.url)
      }
    })(),
  )
})
