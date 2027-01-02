// Keeps a copy of the app on the phone so it opens with no signal. With signal, the newest version is always used.
// The copy is replaced every time a newer page comes down, so nothing here needs changing when the app is updated.
// Only the page itself, its fonts and its map/spreadsheet code are kept. Customer data never passes through here.
const APP = 'fieldpro';
const SHELL = APP + '-page-v1', LIBS = APP + '-libs-v1';
const HOME = self.registration.scope;
const PRE = ["https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700;800&family=IBM+Plex+Mono:wght@400;500;700&display=swap", "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css", "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"];
const LIB_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'unpkg.com', 'cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'cdn.sheetjs.com'];
const WEAK_MS = 4000;   // on a weak signal, open the phone's copy after this long

// keep a page only if it is really the app (not an error page or a wifi sign-in page)
async function keep(res) {
  if (!res.ok || res.redirected) return;
  const t = await res.text();
  if (!/var APP_BUILD\s*=/.test(t)) return;
  await (await caches.open(SHELL)).put(HOME, new Response(t, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
}
const saved = () => caches.open(SHELL).then(c => c.match(HOME)).catch(() => null);

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(fetch(HOME, { cache: 'no-cache' }).then(keep).then(() => caches.open(LIBS)).then(c =>
    Promise.all(PRE.map(u => fetch(u).then(r => r.ok ? c.put(u, r) : 0).catch(() => 0)))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(APP + '-') && k !== SHELL && k !== LIBS).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

async function page(e) {
  const q = new URL(e.request.url).searchParams.get('u'), old = await saved();
  const net = fetch(q ? HOME + '?u=' + encodeURIComponent(q) : HOME, { cache: 'no-cache' });
  e.waitUntil(net.then(r => keep(r.clone())).catch(() => {}));
  if (!old) return net;
  const first = await Promise.race([net.then(r => r.ok ? r : null, () => null), new Promise(r => setTimeout(() => r(null), q ? 20000 : WEAK_MS))]);
  return first || old;
}
async function lib(e) {
  let c = null, hit = null;
  try { c = await caches.open(LIBS); hit = await c.match(e.request, { ignoreVary: true }); } catch (x) {}
  if (hit) return hit;
  const r = await fetch(e.request);
  if (c && (r.ok || r.type === 'opaque')) e.waitUntil(c.put(e.request, r.clone()).catch(() => {}));
  return r;
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url), home = new URL(HOME);
  if (u.origin === home.origin) {
    const p = u.pathname;
    if (e.request.mode === 'navigate' && (p === home.pathname || p === home.pathname + 'index.html')) { e.respondWith(page(e)); return; }
    if (p.startsWith(home.pathname + 'diagrams/')) e.respondWith(lib(e));
    return;
  }
  if (LIB_HOSTS.includes(u.hostname)) e.respondWith(lib(e));
});
