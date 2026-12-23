// MixMafia service worker: rende installabile l'app e la fa partire anche senza rete o con una rete lenta.
// Il player: prima la rete (così ogni aggiornamento arriva subito), ma se non risponde entro poco si apre la copia salvata
// e la versione nuova, scaricata intanto, vale dalla volta dopo. Il resto del sito lo tiene già il browser (vedi vercel.json).
// I file con ?v= non cambiano mai: se c'è la copia si usa quella, senza chiedere alla rete.
// Non tocca mai API, pagamenti o altri domini.
const CACHE = 'mm-v3', WAIT = 1500;
const SHELL = ['/icons/icon-192.png', '/icons/icon-512.png', '/logo.svg'];
const KEEP = /^\/(player(\/.*)?|icons\/.*|logo\.svg|pwa\.js|manifest\.webmanifest)$/;
const keyOf = (url) => (/^\/player\/?$/.test(url.pathname) ? '/player' : url.pathname);   // senza ?v= né /player/: una copia sola per file
// una risposta arrivata dopo un rinvio non si può usare per aprire una pagina: se ne fa una copia pulita
const plain = async (r) => (r.redirected ? new Response(await r.blob(), { status: r.status, headers: r.headers }) : r);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all([c.addAll(SHELL), fetch('/player').then(async (r) => { if (!r.ok) throw new Error('player'); return c.put('/player', await plain(r)); })])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// file con impronta: la copia vale solo se l'impronta è la stessa, altrimenti si scarica e prende il suo posto
async function stamped(req, url) {
  const c = await caches.open(CACHE), key = url.pathname, tag = url.search, old = await c.match(key + tag);
  if (old) return old;
  try {
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') {
      const copy = res.clone();
      await Promise.all((await c.keys(key, { ignoreSearch: true })).filter((k) => new URL(k.url).search).map((k) => c.delete(k)));
      await c.put(key + tag, copy).catch(() => {});
    }
    return res;
  } catch { return (await c.match(key, { ignoreSearch: true })) || Response.error(); }   // senza rete va bene anche un'altra versione
}
self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !KEEP.test(url.pathname)) return;
  const key = keyOf(url);
  if (key !== '/player' && url.searchParams.has('v')) return e.respondWith(stamped(req, url));
  const net = fetch(req).then(async (res) => {
    if (res.ok && res.type === 'basic') { const copy = res.clone(); e.waitUntil(Promise.all([caches.open(CACHE), plain(copy)]).then(([c, r]) => c.put(key, r)).catch(() => {})); }
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  e.respondWith((async () => {
    const saved = () => caches.open(CACHE).then((c) => c.match(key));
    if (key === '/player') {
      const late = new Promise((ok) => setTimeout(ok, WAIT)).then(saved);
      const good = net.then(async (r) => (r.status >= 400 && await saved()) || r, saved);   // server in errore: meglio la copia salvata
      const first = await Promise.race([good, late]);
      if (first) return first;
    }
    return net.catch(async () => (await saved()) || Response.error());
  })());
});
