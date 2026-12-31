/* Offline support. Sounds and textures never change under the same name, so they are kept once downloaded; the page itself is always fetched fresh when online. */
const SHELL = 'bandbox-shell-21', SOUNDS = 'bandbox-sounds-21'
self.addEventListener('install', e => e.waitUntil(caches.open(SHELL).then(c => c.addAll(['./', './icon.svg', './manifest.webmanifest'])).then(() => self.skipWaiting())))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => /^(backline|bandbox)-/.test(n) && n !== SHELL && n !== SOUNDS).map(n => caches.delete(n)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' || u.origin !== location.origin || r.headers.has('range')) return
  const put = (name, res) => { if (res.status === 200) { const c = res.clone(); e.waitUntil(caches.open(name).then(x => x.put(r, c)).catch(() => {})) } return res }
  if (r.mode === 'navigate') { e.respondWith(fetch(r).then(x => put(SHELL, x)).catch(() => caches.match(r, { ignoreSearch: true, ignoreVary: true }).then(x => x || caches.match('./')))); return }
  const big = /\/(samples|tex|hdr)\//.test(u.pathname)
  if (big || /\/assets\//.test(u.pathname)) e.respondWith(caches.match(r, { ignoreVary: true }).then(x => x || fetch(r).then(y => put(big ? SOUNDS : SHELL, y))))
})
