// Rapidità: quanto passa tra il tocco e la risposta sullo schermo, comando per comando, con 371 brani e un processore rallentato di 4 volte.
// Uso: node test/rapidita.js [index.html] [cartella wav] (dopo node build.js, da solo). LENTO=1 toglie il rallentamento.
const { chromium } = require('playwright'), path = require('path'), http = require('http'), fs = require('fs');
const F = path.resolve(process.argv[2] || path.join(__dirname, '../dist/index.html')), DIR = process.argv[3] || '/tmp/sim', N = 371, CPU = +(process.env.LENTO || 4);
const MAX = 100; // ms di lavoro della pagina per un tocco, con il processore rallentato
(async () => {
  const srv = http.createServer((q, r) => { const f = path.join(path.dirname(F), q.url === '/' ? path.basename(F) : path.basename(q.url)); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.setHeader('content-type', /js$/.test(f) ? 'text/javascript' : 'text/html'); r.end(fs.readFileSync(f)); }).listen(0), URL = 'http://localhost:' + srv.address().port + '/';
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), cx = await b.newContext({ viewport: { width: 1536, height: 816 } }), errs = []; let bad = 0;
  const open = async () => { const p = await cx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(URL); await p.waitForFunction(() => window.__dj); await p.waitForTimeout(400); return p; };
  let p = await open();
  await p.evaluate(async (N) => {
    const d = await new Promise(r => { const q = indexedDB.open('deckmind', 3); q.onsuccess = () => r(q.result); }), tx = d.transaction(['files', 'ana'], 'readwrite'), au = new Uint8Array(1e5), w = () => new Uint8Array(27000);
    for (let i = 0; i < N; i++) { const f = new File([au], `Artista ${i} - Brano ${i}.mp3`, { type: 'audio/mpeg', lastModified: 1e12 + i }), k = f.name + '|' + f.size + '|' + f.lastModified; tx.objectStore('files').put({ file: f, added: i, dirs: [] }, k);
      tx.objectStore('ana').put({ version: __dj.ANA_V || 8, minBpm: 80, bpm: 80 + i * 7 % 60, beatLen: .5, nBeats: 400, firstBeat: 0, duration: 200, barOffset: 0, phraseOffset: 0, introEnd: 32, outroStart: 360, mixIn: 0, lastSoundBeat: 399, firstSoundBeat: 0, energy: 1 + i % 9, key: { camelotNum: 1 + i * 5 % 12, camelotLetter: 'AB'[i % 2], camelot: (1 + i * 5 % 12) + 'AB'[i % 2], name: 'x' }, phrases: [], beatTimes: null, wave: { fps: 150, low: w(), mid: w(), high: w() } }, k); }
    await new Promise((r, j) => { tx.oncomplete = r; tx.onerror = () => j(tx.error); });
  }, N);
  await p.close(); p = await open(); await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.a), N, { timeout: 60000 });
  await p.setInputFiles('#fileInput', ['house1.wav', 'house2.wav'].map(f => path.join(DIR, f)));
  await p.waitForFunction(() => __dj.lib.tracks.filter(t => /house/.test(t.name) && t.status === 'pronto').length === 2, null, { timeout: 60000 });
  await p.evaluate(async () => { const T = (n) => __dj.lib.tracks.find(t => t.name.startsWith(n)); await __dj.decks.A.load(T('house1')); await __dj.decks.B.load(T('house2')); __dj.decks.A.play(null, 20); __dj.setLibView('all'); });
  await p.waitForTimeout(1500);
  await p.evaluate(() => { window.__ev = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __ev.push([e.name, e.processingEnd - e.processingStart, e.duration]); }).observe({ type: 'event', durationThreshold: 16 }); window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __lt.push(e.duration); }).observe({ type: 'longtask' }); });
  const cdp = await cx.newCDPSession(p); if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU }); await p.waitForTimeout(500);
  const T = async (name, act, lim = MAX) => {
    await p.evaluate(() => { __ev.length = 0; __lt.length = 0; }); try { await act(); } catch (e) { console.log('NO  ', name, e.message.split('\n')[0]); bad++; return; } await p.waitForTimeout(500);
    const r = await p.evaluate(() => ({ w: Math.max(0, ...__ev.map(x => x[1])), d: Math.max(0, ...__ev.map(x => x[2])), l: Math.max(0, ...__lt) })), ok = r.w <= lim; if (!ok) bad++;
    console.log(ok ? 'OK  ' : 'NO  ', name.padEnd(28), 'lavoro', String(Math.round(r.w)).padStart(4), 'ms   sullo schermo', String(Math.round(r.d)).padStart(4), 'ms   blocco più lungo', String(Math.round(r.l)).padStart(4), 'ms');
  };
  const c = (s) => () => p.click(s, { timeout: 3000 });
  await T('play', c('#deckB .play')); await T('cue (deck fermo)', async () => { await c('#deckB .play')(); await c('#deckB .cue')(); }); await T('sync', c('#deckB .sync')); await T('hot cue', c('#deckA .pad'));
  await T('loop', c('#deckA .loopcar .hsel')); await T('loop più corto', c('#deckA .loopcar .hprev')); await T('loop fuori', c('#deckA .loopcar .hsel')); await T('salto +4', c('#deckA .bj[data-j="4"]')); await T('effetto', c('#deckA .fxcar .hsel')); await T('effetto via', c('#deckA .fxcar .hsel')); await T('effetto dopo', c('#deckA .fxcar .hnext')); await T('lucchetto tonalità', c('#deckA .keyb, #deckA [data-kl], #deckA .klock'));
  await p.mouse.move(700, 20); await T('menu del deck', c('#deckA .dmoreb')); await p.keyboard.press('Escape');
  await T('fader', async () => { const r = await p.locator('.ch[data-ch=A] .fader').boundingBox(); await p.mouse.move(r.x + r.width / 2, r.y + 20); await p.mouse.down(); for (let i = 0; i < 12; i++) await p.mouse.move(r.x + r.width / 2, r.y + 20 + i * 4); await p.mouse.up(); });
  await T('riga della libreria', c('#libBody tr.trk:nth-child(5)')); await T('ricerca, una lettera', async () => { await p.click('#search'); await p.keyboard.type('b'); }); await T('ricerca, parola', () => p.keyboard.type('rano 12', { delay: 60 })); await T('ricerca vuota', async () => { await p.fill('#search', ''); });
  await T('ordina per BPM', c('#lib th:nth-child(4)')); await T('Abbinati ad A', c('[data-lv="A"]'), 160); await T('Tutti i brani', c('[data-lv="all"]')); await T('vista Libreria', c('#viewSeg [data-view=browse]')); await T('vista Mix', c('#viewSeg [data-view=mix]'));
  for (const [t, n] of [['fx', 'Switch'], ['mashup', 'Brano'], ['requests', 'Richieste'], ['connect', 'Collega'], ['automix', 'Automix']]) await T('scheda ' + n, c(`[data-tab="${t}"]`));
  await T('Impostazioni', c('#settingsBtn')); for (const s of ['fx', 'live', 'backup', 'account', 'help', 'look']) await T('Impostazioni › ' + s, c(`#settings [data-sec="${s}"]`)); await p.keyboard.press('Escape'); await p.evaluate(() => { document.querySelector('#settings').hidden = true; });
  await T('Storico dei set', c('#histBtn')); await p.evaluate(() => { document.querySelector('#history').hidden = true; }); await T('Automix', c('#amToggle')); await T('Automix, stop', c('#amToggle'));
  console.log(errs.length ? 'NO   errori: ' + errs.join(' | ') : 'OK   nessun errore'); await b.close(); srv.close(); process.exit(bad || errs.length ? 1 : 0);
})();
