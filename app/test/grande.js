// Chiavetta grande (7000 brani): elenco, playlist e generi devono arrivare presto, giusti, e senza bloccare lo schermo.
// Uso: node build.js && node test/grande.js [brani=4000] [KB di onde per brano=12; la chiavetta vera: 7000 42] [HTML=altra pagina]   (da sola)
const { chromium } = require('playwright-core'), path = require('path'), http = require('http'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');
const N = +process.argv[2] || 4000, KB = +process.argv[3] || 12, D = path.join(os.tmpdir(), 'mm-grande'), F = path.resolve(process.env.HTML || path.join(__dirname, '../dist/index.html'));
console.log('database', execFileSync(process.platform === 'win32' ? 'python' : 'python3', [path.join(__dirname, 'mkgrande.py'), D, N, KB]).toString().trim());
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
(async () => {
  const srv = http.createServer((q, r) => {
    if (q.url === '/') { r.setHeader('content-type', 'text/html'); return r.end(fs.readFileSync(F)); } if (q.url === '/brani.json') return r.end(fs.readFileSync(D + '/brani.json'));
    if (q.url.startsWith('/m.db')) { const [s, e] = q.url.split('?')[1].split('-').map(Number), b = Buffer.alloc(e - s), f = fs.openSync(D + '/m.db', 'r'); fs.readSync(f, b, 0, e - s, s); fs.closeSync(f); return r.end(b); }
    const f = path.join(path.dirname(F), path.basename(q.url)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.end(fs.readFileSync(f));
  }).listen(0);
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1500, height: 900 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  // una chiavetta USB dell'.exe: ogni richiesta costa qualche millisecondo, i dati arrivano a 25 MB al secondo. I file hanno i tag ma niente musica
  await p.addInitScript((size) => {
    window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) __lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask' });
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), te = new TextEncoder(); let bus = Promise.resolve(); const io = (ms) => (bus = bus.then(() => wait(ms)));
    const tree = new Map([['', [{ name: 'Engine Library', dir: true }]]]), by = new Map(); window.__ops = { list: 0, stat: 0, read: 0, mb: 0, db: 0 };
    window.__L = fetch('/brani.json').then((r) => r.json()).then((L) => { for (const x of L) { const [a, c] = x.dir.split('/'); if (!tree.has(a)) { tree.set(a, []); tree.get('').push({ name: a, dir: true }); } if (!tree.has(x.dir)) { tree.set(x.dir, []); tree.get(a).push({ name: c, dir: true }); } tree.get(x.dir).push({ name: x.name, dir: false, size: x.size, mtime: 1e12 }); by.set(x.dir + '/' + x.name, x); } return L; });
    const id3 = (x) => { const fr = (k, s) => { const b = te.encode(s), o = new Uint8Array(11 + b.length); o.set(te.encode(k)); o[6] = 0; o[7] = (b.length + 1) & 255; o[10] = 3; o.set(b, 11); return o; }, P = [fr('TIT2', x.title), fr('TPE1', x.artist)], n = P.reduce((s, q) => s + q.length, 0), o = new Uint8Array(8192); o.set([73, 68, 51, 3, 0, 0, 0, 0, n >> 7, n & 127]); let at = 10; for (const q of P) { o.set(q, at); at += q.length; } for (; at + 1045 < 8192; at += 1044) o.set([0xFF, 0xFB, 0xE0, 0x40], at); return o; };
    // quanto database era stato chiesto quando le playlist sono arrivate: si segna alla richiesta dopo, non al giro dei 100 ms, che a volte contava già il primo blocco da 16 MB
    window.__lists = () => !!window.__dj && __dj.Playlists.list.filter((x) => x.dev === 'GRANDE').length >= 60;
    window.mmUsb = { drives: async () => [], onChange: (cb) => { window.__usbCb = cb; }, async list(r, d) { await window.__L; __ops.list++; await io(4); if (!tree.has(d)) throw new Error('ENOENT'); return tree.get(d); },
      async stat(r, f) { __ops.stat++; await io(2); if (/m\.db$/.test(f)) return { size, mtime: 1 }; if (!by.has(f)) throw new Error('ENOENT'); return { size: by.get(f).size, mtime: 1e12 }; },
      async read(r, f, s = 0, e = size) { __ops.read++; if (/m\.db$/.test(f)) { if (__ops.at == null && __lists()) __ops.at = __ops.db; __ops.db += (e - s) / size; await io(2 + (e - s) / 25e3); return new Uint8Array(await (await fetch('/m.db?' + s + '-' + e)).arrayBuffer()); } if (!by.has(f)) throw new Error('ENOENT'); const n = Math.min(e, by.get(f).size) - s; __ops.mb += n / 1e6; await io(1 + n / 25e3); const o = new Uint8Array(n); if (s < 8192) o.set(id3(by.get(f)).subarray(s, Math.min(8192, e))); return o; } };
  }, fs.statSync(D + '/m.db').size);
  await p.goto('http://localhost:' + srv.address().port + '/'); await p.waitForFunction(() => window.__dj && window.__usbCb); await p.evaluate(() => window.__L); await p.waitForTimeout(1000);
  const r = await p.evaluate(async (N) => {
    const { lib, Usb, Playlists: P, Genres: G } = __dj, want = new Map((await window.__L).map((x) => [x.name, x.gen])), T = {}, t0 = performance.now(), now = () => Math.round(performance.now() - t0); __lt.length = 0;
    const right = () => { let n = 0; for (const t of lib.tracks) { const k = t._gk && t._gk.r; if (k && k.id === want.get(t.name)) n++; } return n / N; };
    __usbCb([{ root: 'G:\\', name: 'GRANDE', letter: 'G', engine: true }]);
    while (now() < 150000) {
      await new Promise((r) => setTimeout(r, 100));
      if (!T.brani && lib.tracks.length >= N) T.brani = now(); if (!T.playlist && __lists()) { T.playlist = now(); T.letto = +(__ops.at == null ? __ops.db : __ops.at).toFixed(2); }
      if (!T.generi && lib.tracks.length >= N && right() > 0.97) T.generi = now(); if (!T.finito && T.brani && !Usb.busy) T.finito = now(); if (T.generi && T.finito) break;
    }
    const err = {}; for (const t of lib.tracks) { const k = (t._gk && t._gk.r && t._gk.r.id) || '-', w = want.get(t.name); if (k !== w) { const e = w + ' > ' + k + ': ' + t.artist.replace(/\d+/g, '#') + ' | ' + t.title.replace(/\d+/g, '#'); err[e] = (err[e] || 0) + 1; } }
    const t1 = performance.now(); __dj.setLibView('gen:funk|all'); const open = Math.round(performance.now() - t1);
    return { T, giusti: +(right() * 100).toFixed(1), err: Object.entries(err).sort((a, b) => b[1] - a[1]).slice(0, 14), blocchi: __lt.filter((x) => x[1] > 100).map((x) => [x[0] - Math.round(t0), x[1]]).sort((a, b) => b[1] - a[1]).slice(0, 8), somma: __lt.reduce((s, x) => s + x[1], 0), apri: open, ops: __ops, hot: lib.tracks.filter((t) => t.hot && t.grid).length };
  }, N);
  console.log(JSON.stringify(r));
  ok('tutti i brani, le playlist e i generi', r.T.brani && r.T.playlist && r.T.generi && r.T.finito, r.T); ok('generi giusti almeno al 97%', r.giusti >= 97, r.giusti);
  ok('playlist e nomi prima che i brani si sveglino', r.T.playlist < r.T.finito); ok('hot cue e griglie alla fine ci sono tutti', r.hot === N, r.hot); if (KB > 8) ok('senza aspettare il database intero', r.T.letto < 0.3, r.T.letto); ok('nessun errore', !errs.length, errs.slice(0, 3)); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
