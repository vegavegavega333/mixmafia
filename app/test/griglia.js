// Griglia: un kick col basso lento (808) non deve tirarla in ritardo, e i brani analizzati prima si ricontrollano solo sul deck, mai mentre suonano.
// uso: node build.js && node test/griglia.js [cartella wav di gen_set.py] [index.html]
const { chromium } = require('playwright'), path = require('path');
const DIR = process.argv[2] || '/tmp/sim', HTML = path.resolve(process.argv[3] || path.join(__dirname, '../dist/index.html'));
let bad = 0; const ok = (n, c, x) => { console.log(c ? 'ok  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); if (!c) bad++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 64 battute a 128: un colpo leggero sul beat e, se slow, il basso che arriva 40 ms dopo (con l'analisi di prima la griglia finiva 41 ms in ritardo)
function song(slow) {
  const sr = 11025, u = 60 / 128, N = 256, at = 0.5, n = Math.round((at + N * u + 1) * sr), x = new Float32Array(n); let s = 7; const noise = () => (s = s * 16807 % 2147483647) / 1073741823.5 - 1;
  const put = (t, d, f) => { const i0 = Math.round(t * sr), m = Math.round(d * sr); for (let i = 0; i < m && i0 + i < n; i++) x[i0 + i] += f(i / sr); };
  for (let k = 0; k < N; k++) { const t = at + k * u;
    put(t, 0.03, (q) => 0.1 * Math.sin(6.283 * 420 * q) * Math.exp(-q * 120) + 0.033 * noise() * Math.exp(-q * 200));
    put(t + (slow ? 0.04 : 0), 0.4, (q) => 0.9 * Math.sin(6.283 * 52 * q) * Math.min(1, q / 0.002) * Math.exp(-q * 9));
    put(t + u / 2, 0.04, (q) => 0.1 * noise() * Math.exp(-q * 90)); }
  return { x: Array.from(x), sr, at, u };
}
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1366, height: 768 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('file://' + HTML);
  for (const slow of [false, true]) {
    const s = song(slow), r = await p.evaluate((s) => { const a = DJAnalysis.analyze(Float32Array.from(s.x), s.sr, { minBpm: 80 }); return { bpm: a.bpm, f: a.firstBeat, kick: a.kick, v: a.version }; }, s);
    const q = (r.f - s.at) / s.u, e = (q - Math.round(q)) * s.u * 1000; ok(slow ? 'basso in ritardo: la griglia sta sul colpo' : 'kick normale: la griglia non si muove', Math.abs(e) < 15 && Math.abs(r.bpm - 128) < 0.1 && r.kick === 1 && r.v === 8, [+e.toFixed(1), r.bpm]);
  }
  await p.setInputFiles('#fileInput', ['house1', 'house2'].map((f) => path.join(DIR, f + '.wav'))); await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every((t) => t.status === 'pronto'), null, { timeout: 90000 });
  // analisi "vecchia": senza il segno e con la griglia 40 ms in ritardo
  const age = (i, more) => p.evaluate(([i, more]) => { const t = __dj.lib.tracks[i]; for (const d of Object.values(__dj.decks)) if (d && d.stop) d.stop(); window.__was = window.__was || {}; if (!__was[i]) __was[i] = t.a; const a = Object.assign({}, __was[i]); delete a.kick; a.firstBeat += 0.04; if (a.beatTimes) a.beatTimes = a.beatTimes.map((v) => v + 0.04); t.grid = null; t.hot = null; t.cue = null; Object.assign(t, more || {}); t.a = a; window.__old = a; }, [i, more]);
  const look = (i) => p.evaluate((i) => { const t = __dj.lib.tracks[i]; return { same: t.a === __old, off: Math.round((t.a.firstBeat - __was[i].firstBeat) * 1000), kick: t.a.kick || 0, deck: Math.round(((__dj.decks.A.a || t.a).firstBeat - __was[i].firstBeat) * 1000) }; }, i);
  const load = (i) => p.evaluate((i) => __dj.decks.A.load(__dj.lib.tracks[i], { force: true }), i), done = (i) => p.waitForFunction((i) => __dj.lib.tracks[i].a.kick === 1, i, { timeout: 30000 }).then(() => 1, () => 0);
  await age(0); await sleep(2500); ok('in libreria, non su un deck: non si rifà', (await look(0)).same);
  await load(0); await done(0); let r = await look(0); ok('caricato e fermo: la griglia va a posto, anche sul deck', !r.same && Math.abs(r.off) <= 3 && Math.abs(r.deck) <= 3 && r.kick === 1, r);
  await age(0); await load(0); await p.evaluate(() => __dj.decks.A.play()); await sleep(7000); r = await look(0); ok('mentre suona la griglia non si muove', r.same && r.off === 40 && r.deck === 40, r);
  await p.evaluate(() => __dj.decks.A.pause()); await done(0); r = await look(0); ok('fermato il brano, va a posto', Math.abs(r.off) <= 3 && Math.abs(r.deck) <= 3, r);
  for (const [n, m] of [['griglia corretta a mano', { grid: { bpm: 128, first: 0.1 } }], ['cue salvato', { cue: 3 }], ['hot cue salvato', { hot: [null, 5, null, null] }]]) { await age(1, m); await load(1); await sleep(4500); ok(n + ': non si tocca', (await look(1)).same); }
  ok('nessun errore', !errs.length, errs); await b.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
