// L'onda sotto il Master segue la musica vera: bassi da una parte e resto dall'altra, nel momento in cui escono, anche con colpi a distanze irregolari;
// si chiude nelle pause e si ferma col silenzio.  uso: node test/onda.js [index.html]
const { chromium } = require('playwright'), fs = require('fs'), os = require('os'), path = require('path');
const F = path.resolve(process.argv[2] || path.join(__dirname, '../dist/index.html')), R = 44100, LEN = 24, LO = [], HI = [];
for (let t = 1, i = 0; t < LEN - 4; i++) { (i % 3 === 1 ? HI : LO).push(t); t += [0.55, 0.8, 0.45, 1.05, 0.65][i % 5]; } // bassi a 60 Hz, resto a 1200 Hz, 120 ms l'uno
const pcm = Buffer.alloc(44 + R * LEN * 2); pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + R * LEN * 2, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(R, 24); pcm.writeUInt32LE(R * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(R * LEN * 2, 40);
for (const [q, f] of [[LO, 60], [HI, 1200]]) for (const t of q) for (let i = 0; i < 0.12 * R; i++) pcm.writeInt16LE(Math.round(20000 * Math.sin(2 * Math.PI * f * i / R) * Math.min(1, i / 200, (0.12 * R - i) / 200)), 44 + 2 * (Math.round(t * R) + i));
const W = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'onda-')), 'colpi.wav'); fs.writeFileSync(W, pcm);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1536, height: 730 } }); let bad = 0; const ok = (v, n, x) => { console.log(v ? 'ok  ' : 'FAIL', n, x ?? ''); if (!v) bad++; };
  p.on('pageerror', e => ok(false, 'errore nella pagina', e.message)); await p.goto('file://' + F); await p.setInputFiles('#fileInput', W); await p.waitForFunction(() => __dj.lib.tracks.length === 1 && __dj.lib.tracks[0].a, null, { timeout: 60000 });
  await p.evaluate(async () => { const d = __dj.decks.A; await d.load(__dj.lib.tracks[0]); d.seek(0); d.play(); }); const S = { lo: [[], []], hi: [[], []] };
  for (let k = 0; k < 4; k++) {
    await p.waitForTimeout(2600); const r = await p.evaluate(() => { const M = __dj.MasterWave, H = M.H.A; return { t: __dj.decks.A.pos, head: M.head, N: M.N, STEP: M.STEP, lo: [...H.lo], hi: [...H.hi] }; });
    for (let i = 3; i < r.N + 3; i++) { const t = r.t - (r.N + 2 - i + r.head) * r.STEP / 1000; for (const [n, q] of [['lo', LO], ['hi', HI]]) { const on = q.some(x => t > x + 0.03 && t < x + 0.12), off = !q.some(x => t > x - 0.15 && t < x + 0.35); if (on) S[n][0].push(r[n][i]); else if (off) S[n][1].push(r[n][i]); } }
  }
  const m = (a) => a.reduce((x, y) => x + y, 0) / a.length; for (const n of ['lo', 'hi']) { const on = m(S[n][0]), off = m(S[n][1]); ok(S[n][0].length > 5 && on > 0.2 && on > off * 5, n === 'lo' ? 'la curva dei bassi si alza solo sui colpi di basso' : 'la curva del resto si alza solo sugli altri colpi', `${on.toFixed(2)} contro ${off.toFixed(2)}`); }
  await p.evaluate(() => __dj.decks.A.stop()); await p.waitForTimeout(3600); ok(await p.evaluate(() => { const H = __dj.MasterWave.H.A; return Math.max(...H.lo, ...H.hi) < 0.02; }), 'a musica ferma è piatta');
  await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
