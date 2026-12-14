// Keeps the app opening fast and offline. Live restaurant data is never cached.
const CACHE = 'shell-v1'
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.add('/'))) })
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api')) return
  if (u.pathname.startsWith('/assets/') || u.pathname.startsWith('/uploads/')) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)) } return r })))
  } else if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put('/', copy)) } return r }).catch(() => caches.match('/')))
  }
})
// Alerts for staff, also while the phone is locked.
self.addEventListener('push', e => {
  let a = {}; try { a = e.data.json() } catch { /* an empty alert */ }
  e.waitUntil(self.registration.showNotification(a.title || 'DineLume', { body: a.body || '', tag: a.tag, renotify: !!a.tag, icon: '/icon-192.png', badge: '/icon-192.png', vibrate: [200, 100, 200], data: { url: a.url || '/app' } }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close(); const url = e.notification.data?.url || '/app'
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async l => { const open = l.find(c => new URL(c.url).pathname.startsWith('/app')); if (open) { open.postMessage({ go: url }); return open.focus() } return self.clients.openWindow(url) }))
})
