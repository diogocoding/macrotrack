self.addEventListener('push', event => {
  let payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch {
    payload = { body: event.data ? event.data.text() : '' }
  }
  const title = payload.title || 'MacroTrack'
  const options = {
    body: payload.body || 'Confira quanto falta para atingir sua meta de proteínas.',
    icon: '/icon.svg',
    badge: '/icon.svg',
    data: { url: payload.url || '/' },
    tag: payload.tag || 'macrotrack-protein-reminder',
    renotify: false,
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  const targetUrl = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
    const existing = clients.find(client => client.url === targetUrl)
    if (existing) return existing.focus()
    return self.clients.openWindow(targetUrl)
  }))
})
