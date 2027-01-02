// Il disco mosso a mano (MMScratch in src/hands.js), senza browser: quanto trema la velocità coi passi di mouse, dito, console e rete; niente rimbalzo quando si ferma;
// niente fischi a disco veloce; suono più debole quando va piano; suono diverso in punti diversi del brano. Uso: node test/piatto.js
const fs = require('fs'), path = require('path'), sr = 44100; let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
const src = (process.env.HANDS ? fs.readFileSync(process.env.HANDS, 'utf8') : fs.readFileSync(path.join(__dirname, '../src/hands.js'), 'utf8')), code = src.slice(src.indexOf('const SCRATCH_SRC = `') + 21, src.indexOf("registerProcessor('mm-scratch'"));
const make = new Function('env', `with(env){${code};return MMScratch}`);
const TURN = 1.8, TAU = 2 * Math.PI;
// hand(t) = posizione voluta in secondi; dev = passi che arrivano: hz, jit (s), q = passo minimo in secondi di musica
function run({ track, hand, dur, hz, jit = 0, q = 0, rate = 0, at = 4, rel }) {
  const env = { sampleRate: sr, currentFrame: 0, AudioWorkletProcessor: class { constructor() { this.port = { postMessage: (m) => (out.land = m) }; } } }, out = { v: [], y: [], p: [] }, n = new (make(env))(), send = (m) => n.port.onmessage({ data: m });
  send({ k: 'start', when: 0, pos: at, rate, win: { s0: 0, ch: [track] } }); let k = 0, seed = 5; const r = () => (seed = seed * 16807 % 2147483647) / 1073741823.5 - 1; let next = 0, lastQ = null;
  for (let f = 0; f < dur * sr; f += 128) {
    env.currentFrame = f; const t = f / sr; while (hand && next <= t) { let h = hand(next); if (q) h = Math.round(h / q) * q; if (h !== lastQ) { send({ k: 'to', pos: at + h }); lastQ = h; } k++; next = k / hz + jit * r(); }
    if (rel && t >= rel && !out.rel) { out.rel = 1; out.v0 = n.v; send({ k: 'rel', id: 1, rate: 1, play: true }); }
    const o = [[new Float32Array(128), new Float32Array(128)]]; n.process(null, o); out.v.push(n.v); out.p.push(n.p / sr); out.y.push(...o[0][0]);
  } return out;
}
// tremolio: scarto fra la velocità suonata e quella della mano, col ritardo che la segue meglio. In % della velocità media della mano
function shake(o, hand) { const dt = 128 / sr, V = (t) => (hand(t + 1e-4) - hand(t - 1e-4)) / 2e-4; let best = [1e9, 0]; for (let d = 0; d < 0.07; d += 0.001) { let e = 0, m = 0; for (let i = 60; i < o.v.length; i++) { const w = V(i * dt - d); e += (o.v[i] - w) ** 2; m += w * w; } const x = Math.sqrt(e / m) * 100; if (x < best[0]) best = [x, d * 1000]; } return [+best[0].toFixed(1), Math.round(best[1])]; }
const tone = (f, s = 10) => Float32Array.from({ length: s * sr }, (_, i) => 0.5 * Math.sin(TAU * f * i / sr)), T = tone(440);
const baby = (t) => 0.11 * (1 - Math.cos(TAU * 2.5 * t)), slow = (t) => 0.5 * t, px = TURN / (TAU * 42); // px = un pixel sul bordo del disco, in secondi di musica
for (const [n, c, lim] of [['mouse 125 al secondo', { hz: 125, jit: 0.001, q: px }, 16], ['mouse 1000 al secondo', { hz: 1000, q: px }, 16], ['una volta a fotogramma', { hz: 60, jit: 0.002, q: px }, 16], ['dito 120 al secondo', { hz: 120, jit: 0.002, q: px / 2 }, 12], ['console, 720 tacche per giro', { hz: 350, jit: 0.0005, q: TURN / 720 }, 9], ['console Denon, 3600 tacche', { hz: 350, jit: 0.0005, q: TURN / 3600 }, 7]])
  for (const [m, h] of [['scratch', baby], ['tirata lenta', slow]]) { const s = shake(run({ track: T, hand: h, dur: 1.6, ...c }), h); ok(`${n}, ${m}: mano liscia`, s[0] < lim && (h === slow || s[1] < 40), h === slow ? { tremolio: s[0] } : { tremolio: s[0], ritardo: s[1] }); }
{ const o = run({ track: T, dur: 0.3, rate: 1, hand: () => 0, hz: 100 }); ok('mano sul disco: si ferma senza tornare indietro', Math.min(...o.v) > -0.01 && Math.abs(o.v.at(-1)) < 0.001, Math.min(...o.v).toFixed(3)); }
// corsa a 4 volte: un fischio a 9 kHz diventerebbe 36 kHz e tornerebbe giù a 8 kHz; non si deve sentire. Un tono a 1 kHz invece resta intero
const run4 = (f) => { const o = run({ track: tone(f, 30), hand: (t) => 4 * t, dur: 1, hz: 1000 }), y = o.y.slice(sr * 0.5); return 20 * Math.log10(Math.sqrt(y.reduce((a, b) => a + b * b, 0) / y.length) / 0.354); };
{ const a = run4(9000), b = run4(1000); ok('disco veloce: niente fischi, il resto intero', a < -45 && Math.abs(b) < 1, [a.toFixed(0), b.toFixed(1)]); }
const lev = (v) => { const y = run({ track: T, hand: (t) => v * t, dur: 1, hz: 1000 }).y.slice(sr * 0.5); return 20 * Math.log10(Math.sqrt(y.reduce((a, b) => a + b * b, 0) / y.length) / 0.354); };
{ const L = [0.1, 0.25, 0.5, 1].map(lev); ok('più piano va il disco, più debole è il suono', L[0] < -9 && L[1] < -4 && L[2] > -1.5 && Math.abs(L[3]) < 0.5, L.map((x) => +x.toFixed(1))); }
// lo stesso gesto in due punti del brano: suoni diversi; nello stesso punto: lo stesso suono
{ const s = new Float32Array(10 * sr); let z = 3; for (let i = 0; i < s.length; i++) s[i] = i < 5 * sr ? 0.5 * Math.sin(TAU * 200 * i / sr) : ((z = z * 16807 % 2147483647) / 1073741823.5 - 1) * 0.4; const g = (at) => run({ track: s, at, hand: baby, dur: 1, hz: 125 }).y, c = (a, b) => { let x = 0, p = 0, q = 0; for (let i = 0; i < a.length; i++) { x += a[i] * b[i]; p += a[i] ** 2; q += b[i] ** 2; } return x / Math.sqrt(p * q); }, A = g(2), B = g(7); ok('il suono dipende dal punto del brano', c(A, g(2)) > 0.999 && Math.abs(c(A, B)) < 0.1, c(A, B).toFixed(3)); }
// disco lanciato indietro: la corsa si spegne piano, e il punto annunciato è quello dove arriva davvero
{ const o = run({ track: T, at: 6, hand: (t) => -6 * t, dur: 1, hz: 500, rel: 0.4 }), i = Math.floor(o.land.when * sr / 128), e = Math.abs(o.p[i] - o.land.pos); ok('lancio all\'indietro: il punto di arrivo è giusto', e < 0.004 && o.land.when > 0.6, { scarto: +e.toFixed(4), fine: +o.land.when.toFixed(2) }); }
console.log(bad ? bad + ' prove non passate' : 'Tutte le prove passate'); process.exit(bad ? 1 : 0);
