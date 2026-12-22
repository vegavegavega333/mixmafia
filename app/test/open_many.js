// Apertura dell'app con tanti brani già salvati: righe visibili e analisi rilette in fretta, tabella giusta alla fine.
// Uso: node build.js && node test/open_many.js [brani=300]   (con playwright)
const { chromium } = require('playwright'), path = require('path'), http = require('http'), fs = require('fs');
const N = +process.argv[2] || 300, HTML = fs.readFileSync(path.join(__dirname, '../dist/index.html'));
(async () => {
  const srv = http.createServer((q, r) => { if (q.url !== '/') { r.writeHead(404); return r.end(); } r.setHeader('content-type', 'text/html'); r.end(HTML); }).listen(0); const URL = 'http://localhost:' + srv.address().port + '/';
  const b = await chromium.launch(), cx = await b.newContext({ viewport: { width: 1440, height: 900 } }), errs = [];
  let p = await cx.newPage(); await p.goto(URL); await p.waitForFunction(() => window.__dj); await p.waitForTimeout(500);
  await p.evaluate(async (N) => {
    const d = await new Promise(r => { const q = indexedDB.open('deckmind', 3); q.onsuccess = () => r(q.result); }), tx = d.transaction(['files', 'ana'], 'readwrite'), au = new Uint8Array(1e5), w = () => new Uint8Array(27000);
    for (let i = 0; i < N; i++) {
      const f = new File([au], `Artista ${i} - Brano ${i}.mp3`, { type: 'audio/mpeg', lastModified: 1e12 + i }), k = f.name + '|' + f.size + '|' + f.lastModified;
      tx.objectStore('files').put({ file: f, added: i, dirs: [] }, k);
      tx.objectStore('ana').put({ version: 7, minBpm: 80, bpm: 100 + i % 40, beatLen: .5, nBeats: 400, firstBeat: 0, duration: 200, barOffset: 0, phraseOffset: 0, introEnd: 32, outroStart: 360, mixIn: 0, lastSoundBeat: 399, firstSoundBeat: 0, energy: 5, key: { camelotNum: 1 + i % 12, camelotLetter: 'A', name: 'x' }, phrases: [], beatTimes: null, wave: { fps: 150, low: w(), mid: w(), high: w() } }, k);
    }
    await new Promise((r, j) => { tx.oncomplete = r; tx.onerror = () => j(tx.error); });
  }, N);
  await p.close(); p = await cx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto(URL, { waitUntil: 'commit' });
  const at = async (f) => { await p.waitForFunction(f, N, { timeout: 50000, polling: 30 }); return p.evaluate(() => Math.round(performance.now())); };
  const rows = await at((n) => document.querySelectorAll('#libBody tr').length === n), all = await at(() => __dj.lib.tracks.every(t => t.a));
  await p.waitForTimeout(700);
  const bad = await p.evaluate(() => [...document.querySelectorAll('#libBody tr')].filter((tr, i) => !tr.textContent.includes('Brano ' + i) || !tr.textContent.includes((100 + i % 40).toFixed(1)) || tr.querySelector('.status')).length);
  const ok = !bad && !errs.length && all < N * 15 + 2500;
  console.log(ok ? 'OK' : 'FAIL', { brani: N, righeMs: rows, analisiMs: all, righeSbagliate: bad, errs }); await b.close(); srv.close(); process.exit(ok ? 0 : 1);
})();
