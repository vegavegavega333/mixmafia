// Battute sulle onde: ogni tratto cade sul suo beat, l'inizio battuta si distingue, con lo zoom largo i beat si diradano,
// e la griglia segue ×2/÷2. Funziona per qualunque deck passato a drawZoom (anche C e D del socio).
// uso: node test/battute.js [cartella wav] [cartella screenshot] [index.html]
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs');
const F = path.resolve(process.argv[4] || path.join(__dirname, '../dist/index.html')), DIR = process.argv[2] || '/tmp/sim', OUT = process.argv[3] || '';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), bad = [];
  const p = await b.newPage({ viewport: { width: 1536, height: 730 }, deviceScaleFactor: 2 }); p.on('pageerror', e => bad.push(e.message));
  const ok = (n, c, x) => { console.log(c ? 'OK  ' : 'FAIL', n, x === undefined ? '' : JSON.stringify(x)); if (!c) bad.push(n); };
  await p.goto('file://' + F);
  await p.setInputFiles('#fileInput', ['house1.wav', 'trap1.wav'].map(f => path.join(DIR, f)));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), null, { timeout: 120000 });
  await p.evaluate(async () => { const { A, B } = __dj.decks; await A.load(__dj.lib.tracks[0]); await B.load(__dj.lib.tracks[1]); A.seek(60); B.seek(60); });
  await p.waitForTimeout(900);
  // righe disegnate: si registrano i rettangoli bianchi a tutta altezza di un disegno, e si confrontano coi beat veri
  const read = (id) => p.evaluate(async (id) => {
    const d = __dj.decks[id], cv = document.getElementById('wave' + id), g = cv._g, H = cv.height, W = cv.width, L = [], f0 = g.fillRect;
    g.fillRect = function (x, y, w, h) { const m = /^rgba\(255, 255, 255, ([\d.]+)\)$/.exec(this.fillStyle); if (m && y === 0 && h === H && +m[1] > 0.1) L.push([x + w / 2, +m[1]]); return f0.call(this, x, y, w, h); };
    cv._k = null; for (let i = 0; i < 100 && cv._k === null; i++) await new Promise(r => setTimeout(r, 10)); g.fillRect = f0;
    const sec = window.__zoomSec || 8, pps = W / (sec * d.rate), t0 = d.pos - sec * d.rate / 2, a = d.a;
    const seen = new Map(); for (const [x, al] of L) { const k = d.beatOf(t0 + x / pps); seen.set(Math.round(k), { e: Math.abs(k - Math.round(k)), al }); }
    let err = 0, wrong = 0; for (const [k, v] of seen) { err = Math.max(err, v.e); const bar = ((k - a.barOffset) % 4 + 4) % 4 === 0, ph = ((k - a.phraseOffset) % 32 + 32) % 32 === 0; if ((v.al > 0.3) !== (bar || ph)) wrong++; }
    return { righe: seen.size, attese: sec * d.rate / a.beatLen, err, wrong };
  }, id);
  for (const id of ['A', 'B']) {
    const r = await read(id);
    ok(id + ': una riga per beat', Math.abs(r.righe - r.attese) <= 1.01, r); ok(id + ': righe sul beat', r.err < 0.02); ok(id + ': inizio battuta distinto', r.wrong === 0);
  }
  if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await p.screenshot({ path: OUT + '/battute.png' }); await p.locator('#waves').screenshot({ path: OUT + '/onde.png' }); }
  const n0 = (await read('A')).righe; await p.evaluate(() => { const d = __dj.decks.A; d.track.bpmMult = 0.5; d.regrid(); }); const n1 = (await read('A')).righe;
  ok('BPM dimezzato: metà delle righe', Math.abs(n1 - n0 / 2) <= 1, [n0, n1]);
  // zoom tutto largo (40 s): i beat fitti spariscono, restano le battute
  await p.evaluate(() => { for (let i = 0; i < 6; i++) document.getElementById('zoomOut').click(); window.__zoomSec = 40; });
  const z = await read('B'); ok('zoom largo: solo battute', z.wrong === 0 && z.righe > 0 && z.righe < z.attese / 3, z);
  if (OUT) await p.locator('#waves').screenshot({ path: OUT + '/onde-largo.png' });
  await b.close(); if (bad.length) { console.log('FAIL', bad); process.exit(1); } console.log('tutto ok');
})().catch(e => { console.error(e); process.exit(1); });
