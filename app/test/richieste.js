// Richieste del pubblico, lato DJ: titoli in ogni alfabeto, elenco che non si muove sotto il dito, rete che va e viene.
// uso: node build.js && node test/richieste.js [index.html]
const { chromium } = require('playwright'), path = require('path');
const HTML = path.resolve(process.argv[2] || path.join(__dirname, '../dist/index.html'));
let bad = 0; const ok = (n, c, x) => { console.log(c ? 'ok  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); if (!c) bad++; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1366, height: 768 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => {
    localStorage.setItem('mm_req_api', 'https://finto.invalid/requests'); localStorage.setItem('mm_device', 'mmd_x');
    const R = window.__rq = { off: false, log: [], hold: null, list: [['a', 'La La La', 'Naughty Boy', 'new'], ['b', 'Кукушка', 'Цой', 'new'], ['c', 'Perche', '', 'new'], ['d', 'Vecchia', 'Qualcuno', 'rejected'], ['e', 'Sconosciuta', 'Nessuno', 'new']].map(([id, title, artist, status]) => ({ id, title, artist, status, votes: 1 })) }, real = window.fetch;
    window.fetch = async (u, o) => {
      if (!String(u).includes('finto.invalid')) return real(u, o); if (R.off) throw new TypeError('Failed to fetch');
      const q = JSON.parse(o.body), J = (d) => new Response(JSON.stringify(d), { status: 200 }); R.log.push(q);
      if (q.action === 'open') return J({ code: 'S1', dj_key: 'k' + R.log.length, url: 'https://x.invalid/r/S1' });
      if (q.action === 'list') { const l = structuredClone(R.list); if (R.hold) await R.hold; return J({ paused: false, requests: l }); }
      if (q.action === 'mark') R.list.find((x) => x.id === q.id).status = q.status; return J({ ok: true });
    };
  });
  // da un indirizzo vero e non da file://: lì, a macchina carica, Chromium ricaricando dava una memoria (localStorage) vuota
  await p.route('http://app.localhost/**', (r) => r.request().url().endsWith('/app') ? r.fulfill({ path: HTML, contentType: 'text/html' }) : r.fulfill({ status: 404, body: '' }));
  await p.goto('http://app.localhost/app'); await p.waitForFunction(() => window.__dj && __dj.Requests);
  await p.evaluate(() => { const T = [['La La La', 'Naughty Boy'], ['Кукушка', 'Цой'], ['Perché', 'Marco'], ['Altro', 'Altri']]; T.forEach(([title, artist], i) => __dj.lib.tracks.push({ id: 9000 + i, key: 'k' + i, name: title + '.mp3', title, artist, status: 'pronto', a: null, dirs: [], file: { size: 1 } })); });
  await p.click('[data-tab="requests"]');
  await p.evaluate(() => { __rq.off = true; }); await p.click('[data-rq="open"]'); await p.waitForTimeout(200);
  let r = await p.evaluate(() => document.querySelector('#tab-requests').innerText); ok('senza rete: avviso in italiano', /Connessione assente/.test(r) && !/fetch/i.test(r));
  await p.evaluate(() => { __rq.off = false; }); await p.click('[data-rq="open"]'); await p.waitForFunction(() => __dj.Requests.state.requests.length === 5);
  r = await p.evaluate(() => { const c = __dj.Requests.classify(); return { lib: [...c.now, ...c.later].map((x) => x.r.id + x.t.id), no: c.missing.map((x) => x.r.id) }; });
  ok('trova i brani in ogni alfabeto e "La La La"', r.lib.sort().join() === 'a9000,b9001,c9002' && r.no.join() === 'e', r);

  await p.click('#tab-requests details summary'); await p.evaluate(() => { window.__el = document.querySelector('#tab-requests .rq-item'); return __dj.Requests.poll(); });
  r = await p.evaluate(() => ({ open: document.querySelector('#tab-requests details').open, same: __el.isConnected })); ok('aggiornamento senza novità: niente si muove', r.open && r.same, r);
  await p.evaluate(() => { __rq.list.push({ id: 'f', title: 'Nuova', artist: '', status: 'new', votes: 1 }); return __dj.Requests.poll(); });
  ok('arriva una richiesta: "Suonate e scartate" resta aperto', await p.evaluate(() => document.querySelector('#tab-requests details').open && /Nuova/.test(document.querySelector('#tab-requests').innerText)));

  // segno messo mentre sta arrivando un elenco vecchio
  r = await p.evaluate(async () => { let go; __rq.hold = new Promise((k) => { go = k; }); const w = __dj.Requests.poll(); await new Promise((k) => setTimeout(k, 30)); document.querySelector('[data-rq=played][data-id=e]').click(); await new Promise((k) => setTimeout(k, 60)); go(); __rq.hold = null; await w; return __dj.Requests.state.requests.find((x) => x.id === 'e').status; });
  ok('elenco vecchio in arrivo: il segno resta', r === 'played', r);

  await p.evaluate(() => { __dj.setLibView('played'); }); await p.click('[data-rq=find]'); r = await p.evaluate(() => ({ v: __dj.lib.view, q: document.querySelector('#search').value })); ok('"Cerca in libreria" cerca in tutti i brani', r.v === 'all' && r.q === 'Nuova', r);

  // serata chiusa senza rete: appena torna si chiude anche sul server
  await p.evaluate(() => { __rq.off = true; __rq.log.length = 0; }); for (let i = 0; i < 2; i++) await p.click('[data-rq="close"]'); await p.waitForTimeout(200);
  r = await p.evaluate(() => ({ s: __dj.Requests.state.session, k: localStorage.mm_req_shut })); ok('chiusa qui anche senza rete', !r.s && /k\d/.test(r.k || ''), r);
  await p.reload(); await p.waitForFunction(() => window.__dj && __dj.Requests); await p.waitForFunction(() => __rq.log.some((x) => x.action === 'close') && !localStorage.mm_req_shut, null, { timeout: 5000 }).catch(() => { });
  r = await p.evaluate(() => ({ c: __rq.log.filter((x) => x.action === 'close').length, k: localStorage.mm_req_shut })); ok('riaprendo con la rete si chiude sul server', r.c === 1 && !r.k, r);

  // il titolo arriva dai tag un attimo dopo: un brano dato per mancante va ricontrollato
  r = await p.evaluate(async () => {
    const h = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b; }, T = 'Titolo dai tag', id3 = new Blob(['ID3\x03', new Uint8Array(5), new Uint8Array([11 + T.length]), 'TIT2', h(T.length + 1), new Uint8Array(3), T]);
    const L = __dj.lib, n = L.named || 0; await __dj.addFiles([new File([id3], 'traccia 07.mp3')]); for (let i = 0; i < 50 && (L.named || 0) === n; i++) await new Promise((r) => setTimeout(r, 40)); return { cambia: L.named > n, t: L.tracks.at(-1).title };
  });
  ok('titolo arrivato dai tag: gli abbinamenti si rifanno', r.cambia && r.t === 'Titolo dai tag', r);

  // libreria grande in analisi: il conto non si rifà a ogni brano
  r = await p.evaluate(() => { const R = __dj.Requests, L = __dj.lib.tracks; for (let i = 0; i < 5000; i++) L.push({ id: 1e5 + i, key: 'z' + i, name: 'x', title: 'Titolo numero ' + i + ' della notte', artist: 'Artista ' + i % 300, a: null, status: 'x', dirs: [], file: { size: 1 } }); const t = performance.now(); for (let i = 0; i < 60; i++) for (const q of L) R.matchScore({ title: 'Titolo ' + i, artist: 'artista ' + i }, q, [['titolo', '' + i], ['artista', '' + i]]); return Math.round(performance.now() - t); });
  ok('60 richieste con 5000 brani', r < 2500, r + ' ms');
  console.log('ERRS', JSON.stringify(errs)); if (errs.length) bad++; await b.close(); console.log('bad', bad); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
