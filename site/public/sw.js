// MixMafia service worker: rende installabile l'app e la fa partire anche senza rete o con una rete lenta.
// Il player: prima la rete (così ogni aggiornamento arriva subito), ma se non risponde entro poco si apre la copia salvata
// e la versione nuova, scaricata intanto, vale dalla volta dopo. Il resto del sito lo tiene già il browser (vedi vercel.json).
// Non tocca mai API, pagamenti o altri domini.
const CACHE = 'mm-v2', WAIT = 1500;
const SHELL = ['/icons/icon-192.png', '/icons/icon-512.png', '/logo.svg'];
const KEEP = /^\/(player(\/.*)?|icons\/.*|logo\.svg|pwa\.js|manifest\.webmanifest)$/;
const keyOf = (url) => (/^\/player\/?$/.test(url.pathname) ? '/player' : url.pathname);   // senza ?v= né /player/: una copia sola per file

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all([c.addAll(SHELL), fetch('/player/').then((r) => { if (!r.ok || r.redirected) throw new Error('player'); return c.put('/player', r); })])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !KEEP.test(url.pathname)) return;
  const key = keyOf(url);
  const net = fetch(req).then(async (res) => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {})); }
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const saved = () => caches.open(CACHE).then((c) => c.match(key));
    if (key === '/player') {
      const late = new Promise((ok) => setTimeout(ok, WAIT)).then(saved);
      const first = await Promise.race([net.catch(saved), late]);
      if (first) return first;
    }
    return net.catch(async () => (await saved()) || Response.error());
  })());
});
