// Migliaia di brani in analisi mentre si suona: l'app deve restare svelta, la musica non deve incepparsi e l'Automix deve andare avanti.
// Uso: node build.js && node test/tanti.js [cartella con brani] [brani=7449] [secondi=40] [PROF=1] [HTML=altra pagina]   (con playwright, da sola)
const { chromium } = require('playwright'), path = require('path'), http = require('http'), fs = require('fs');
const DIR = process.argv[2] || '/tmp/sim', N = +process.argv[3] || 7449, SEC = +process.argv[4] || 40, F = path.resolve(process.env.HTML || path.join(__dirname, '../dist/index.html'));
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
(async () => {
  const songs = fs.readdirSync(DIR).filter((f) => /\.(mp3|wav)$/.test(f)).sort().slice(0, 8), type = path.extname(songs[0]);
  const srv = http.createServer((q, r) => { const n = decodeURIComponent(path.basename(q.url)), f = q.url === '/' ? F : songs.includes(n) ? path.join(DIR, n) : path.join(path.dirname(F), n); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.setHeader('content-type', /js$/.test(f) ? 'text/javascript' : f === F ? 'text/html' : 'audio/mpeg'); r.end(fs.readFileSync(f)); }).listen(0);
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--enable-precise-memory-info'] }), p = await b.newPage({ viewport: { width: 1500, height: 900 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) __lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); });
  await p.goto('http://localhost:' + srv.address().port + '/'); await p.waitForFunction(() => window.__dj); await p.waitForTimeout(800);
  // come una chiavetta nell'.exe: i file si leggono solo quando servono. Pochi suoni veri, ripetuti con nomi diversi
  await p.evaluate(async ([songs, N, type]) => {
    const raw = await Promise.all(songs.map(async (s) => new Uint8Array(await (await fetch('/' + s)).arrayBuffer()))); window.__reads = 0;
    const file = (i) => { const u = raw[i % raw.length]; return { name: `Artista ${i % 900} - Brano numero ${i}${type}`, size: u.length + i, lastModified: 1e12 + i, type: '', arrayBuffer: async () => { __reads++; await new Promise((r) => setTimeout(r, 30)); return u.slice().buffer; }, slice: (s, e) => ({ arrayBuffer: async () => u.slice(s, Math.min(e == null ? u.length : e, u.length)).buffer }) }; };
    window.__file = file; const L = Array.from({ length: raw.length }, (_, i) => file(i)); await __dj.addFiles(L, { usb: 'PROVA', quiet: true });
  }, [songs, N, type]);
  await p.waitForFunction(() => __dj.lib.tracks.every((t) => t.a), null, { timeout: 120000 });
  await p.evaluate(async () => { const { decks, lib, Automix } = __dj; await decks.A.load(lib.tracks[0]); decks.A.play(); await Automix.start(); });
  await p.waitForTimeout(4000);
  if (N > songs.length) await p.evaluate(([n, N]) => { const L = []; for (let i = n; i < N; i++) L.push(__file(i)); window.__add = __dj.addFiles(L, { usb: 'PROVA', quiet: true }); }, [songs.length, N]);
  const t0 = Date.now(); if (N > songs.length) await p.waitForFunction((N) => __dj.lib.tracks.length >= N && __dj.Analyzer.q.length > N * 0.9, N, { timeout: 200000 });
  console.log('elenco pronto in', Date.now() - t0, 'ms'); await p.waitForTimeout(3000);
  let c; if (process.env.PROF) { c = await p.context().newCDPSession(p); await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 1000 }); await c.send('Profiler.start'); }
  const r = await p.evaluate(async (SEC) => {
    const { ctx, Automix, Analyzer, lib } = __dj, done = () => lib.tracks.reduce((n, t) => n + !!t.a, 0), d0 = done(); __lt.length = 0; const late = [], a0 = ctx.currentTime, t0 = performance.now(); let last = t0, fr = 0, on = true, drift = 0, sw = 0, tr = null;
    requestAnimationFrame(function k() { fr++; if (on) requestAnimationFrame(k); });
    const iv = setInterval(() => { const n = performance.now(); late.push(n - last - 20); last = n; drift = Math.max(drift, (n - t0) / 1000 - (ctx.currentTime - a0)); if (Automix.trans && Automix.trans !== tr) sw++; tr = Automix.trans; }, 20);
    const z = setTimeout(() => Automix.mixNow(), 3000); await new Promise((r) => setTimeout(r, SEC * 1000)); on = false; clearInterval(iv); clearTimeout(z); late.sort((x, y) => y - x);
    return { analizzati: done() - d0, inCoda: Analyzer.q.length, blocchi: __lt.length, bloccoMax: Math.max(0, ...__lt.map((x) => x[1])), occupatoPct: +(__lt.reduce((s, x) => s + x[1], 0) / SEC / 10).toFixed(1), ritardi: late.slice(0, 4).map(Math.round), fps: +(fr / SEC).toFixed(1), audioIndietroMs: Math.round(drift * 1000), switchFatti: sw, automix: Automix.on, suona: __dj.decks.A.playing || __dj.decks.B.playing, heapMB: Math.round(performance.memory.usedJSHeapSize / 1e6) };
  }, SEC);
  if (c) { const { profile: P } = await c.send('Profiler.stop'), own = {}, M = new Map(P.nodes.map((n) => [n.id, n])); P.samples.forEach((s, i) => { const n = M.get(s).callFrame, k = n.functionName + ':' + n.lineNumber; own[k] = (own[k] || 0) + P.timeDeltas[i] / 1000; }); console.log(Object.entries(own).sort((a, b) => b[1] - a[1]).slice(0, 25).map((x) => x[0] + ' ' + x[1].toFixed(0)).join('\n')); }
  console.log(JSON.stringify(r)); ok('l\'app resta svelta: poco lavoro che blocca lo schermo', r.occupatoPct < 3 && r.bloccoMax < 300, [r.occupatoPct, r.bloccoMax]); ok('la musica non resta indietro', r.audioIndietroMs < 120, r.audioIndietroMs);
  ok('l\'Automix va avanti', r.automix && r.suona && r.switchFatti > 0, r.switchFatti); ok('l\'analisi intanto procede', N <= songs.length || r.analizzati > 2, r.analizzati); ok('nessun errore', !errs.length); if (errs.length) console.log(errs.slice(0, 3));
  await b.close(); srv.close(); process.exit(bad ? 1 : 0);
})();
