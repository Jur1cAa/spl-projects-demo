// Ne spremaj odgovore API-ja, osobne podatke, dokumente ni poruke na uređaj.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.mode !== 'navigate' || url.origin !== self.location.origin || url.pathname !== '/') return
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          '<!doctype html><html lang="hr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SPL Projects</title><style>body{font:16px/1.5 system-ui;color:#22252a;background:#f6f7fa;margin:10vh auto;max-width:28rem;padding:2rem}a{background:#c91b23;color:white;text-decoration:none;padding:12px 18px;display:inline-block;border-radius:12px}</style></head><body><strong>SPL Projects</strong><h1>Nema veze s portalom</h1><p>Za prikaz ažurnog rasporeda i spremanje potrebna je internetska veza.</p><a href="/">Pokušaj ponovno</a></body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
        ),
    ),
  )
})
self.addEventListener('push', (event) => {
  let notice = {}
  try {
    notice = event.data?.json() || {}
  } catch {}
  event.waitUntil(
    self.registration.showNotification(notice.title || 'SPL Projects', {
      body: notice.body || 'Imaš novu obavijest. Otvori portal za detalje.',
      icon: '/icons/icon-192.png',
      badge: '/icons/badge-96.png',
      lang: 'hr',
    }),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const page =
        pages.find((p) => new URL(p.url).pathname === '/' && p.visibilityState === 'visible') ||
        pages.find((p) => new URL(p.url).pathname === '/')
      if (!page) return self.clients.openWindow('/?obavijesti=1')
      await page.focus()
      page.postMessage('notices')
    })(),
  )
})
