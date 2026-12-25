// Prova del motore del keylock senza browser (classe del processore audio + WebAssembly): identico al file a velocità 1, nota ferma, colpi a tempo, canali della voce coerenti.
// Uso: node test/keylock_dsp.js
const fs = require('fs'), path = require('path'), src = (f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8'), SR = 44100;
const S = src('keylock.js'), DSP = Buffer.from(src('keylock-dsp.js').match(/"([^"]+)"/)[1], 'base64');
const Core = new Function('AudioWorkletProcessor', 'registerProcessor', S.match(/const KEYLOCK_SRC = `([\s\S]*?)`;/)[1] + ';return KeylockCore')(class { }, () => { });
const Hits = new Function(S.match(/const KeylockHits = \{[\s\S]*?\n\};/)[0] + ';return KeylockHits')();
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
// suona "len" campioni da pos; rate: funzione(campione) -> velocità. Torna i 4 canali, il punto del deck a ogni blocco e quando il suono è tornato identico
function run(X, pos, len, rate) {
  const k = new Core(SR, DSP), buf = { sampleRate: SR, length: X[0].length, numberOfChannels: 2, getChannelData: c => X[c] }, F0 = 1280, o = [0, 1, 2, 3].map(() => new Float32Array(len)), at = [];
  const piece = (a, b) => { const x = [0, 1].map(c => { const y = new Float32Array(b - a); for (let i = a; i < b; i++) y[i - a] = X[c][i] || 0; return y; }); return { u: a, x: [...x, ...x.map(y => y.map(v => v / 2))], hits: Hits.span(buf, a, b) }; };
  let r0 = rate(0), end = pos + 20000, home = null; k.on({ id: 1, f: F0, from: pos, rate: r0 }); k.data(piece(pos - 4096, end));
  for (let f = 0; f < F0 + len; f += 128) {
    const r = rate(f - F0); if (f > F0 && r !== r0) { k.out({ f, u: k.deck(f), rate: r }); r0 = r; } while (end < k.deck(f) + 2.5 * SR) { k.data(piece(end, end + 22050)); end += 22050; }
    const O = o.map(() => new Float32Array(128)); if (k.block(O, f) === 'home' && home == null) home = f - F0; at.push(k.deck(f)); for (let c = 0; c < 4; c++) for (let i = 0; i < 128; i++) { const j = f + i - F0; if (j >= 0 && j < len) o[c][j] = O[c][i]; }
  }
  return { o, home, deck: (j) => at[Math.floor((j + F0) / 128)] + ((j + F0) % 128) * rate(j) };
}
const err = (a, b) => { let e = 0, q = 1e-12; for (let i = 0; i < a.length; i++) { e += (a[i] - b[i]) ** 2; q += b[i] ** 2; } return +(10 * Math.log10(e / q)).toFixed(1); };
// brano: cassa ogni mezzo secondo, tappeto e soffio
let s = 7; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2147483648 - 1, n = 14 * SR, L = new Float32Array(n), R = new Float32Array(n);
for (let i = 0; i < n; i++) { const t = i / SR, u = t % 0.5, k = 0.6 * Math.sin(2 * Math.PI * (50 * u + 3 * (1 - Math.exp(-u * 45)))) * Math.exp(-u * 12), p = 0.05 * (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 277.2 * t) + Math.sin(2 * Math.PI * 1320 * t)); L[i] = k + p + rnd() * 0.01; R[i] = k + p * 0.6 + rnd() * 0.01; }
const a = run([L, R], SR, 3 * SR, () => 1); ok('a velocità 1 è identico al file (dB)', err(a.o[0], L.subarray(SR, 4 * SR)) < -70 && err(a.o[1], R.subarray(SR, 4 * SR)) < -70, [err(a.o[0], L.subarray(SR, 4 * SR))]);
const b = run([L, R], SR, 6 * SR, j => j < 2 * SR ? 1.08 : 1), p = Math.round(b.deck(b.home + 5)) - b.home - 5; ok('tornato al suo BPM ridiventa identico, entro 2 secondi', b.home > 2 * SR && b.home < 4 * SR && err(b.o[0].subarray(b.home), L.subarray(b.home + p, 6 * SR + p)) < -60, { ms: Math.round((b.home / SR - 2) * 1000), dB: b.home && err(b.o[0].subarray(b.home), L.subarray(b.home + p, 6 * SR + p)) });
{ let m = 0; const x = b.o; for (let i = 0; i < x[0].length; i++) m = Math.max(m, Math.abs(x[2][i] * 2 - x[0][i]), Math.abs(x[3][i] * 2 - x[1][i])); ok('i canali della voce restano insieme al brano', m < 1e-4, +m.toFixed(6)); }
const sine = Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 440 * i / SR)), ramp = (j) => 1.12 - 0.2 * Math.max(0, Math.min(1, Math.floor(j / 1764) * 1764 / (4 * SR))); // 25 cambi al secondo
{ const x = run([sine, sine], SR, 5 * SR, ramp).o[0]; let lo = 1e9, hi = 0, clic = 0; for (let w = 0; w + 4410 < x.length; w += 4410) { let f = 0, l = 0, c = 0; for (let i = w + 1; i < w + 4410; i++) if (x[i - 1] < 0 && x[i] >= 0) { const t = i - x[i] / (x[i] - x[i - 1]); if (!c++) f = t; l = t; } const h = (c - 1) * SR / (l - f); lo = Math.min(lo, h); hi = Math.max(hi, h); } for (let i = 2; i < x.length; i++) clic = Math.max(clic, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2])); ok('velocità mossa 25 volte al secondo: nota ferma e nessun clic', lo > 438.5 && hi < 441.5 && clic < 0.004, { lo: +lo.toFixed(2), hi: +hi.toFixed(2), clic: +clic.toFixed(4) }); }
const tick = Float32Array.from({ length: n }, (_, i) => { const u = i / SR % 0.5; return u < 0.12 ? Math.exp(-u * 40) * Math.sin(2 * Math.PI * 180 * u) * 0.8 : 0; });
for (const r of [() => 0.92, () => 1.06, () => 1.2, ramp]) { const y = run([tick, tick], SR + 9000, 6 * SR, r), x = y.o[0], e = []; let last = 0; for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > 0.05) { if (i - last > 4000) { const u = (y.deck(i) / SR) % 0.5; e.push((u > 0.25 ? u - 0.5 : u) * 1000); } last = i; } const m = Math.max(...e.map(Math.abs)); ok(`colpi a tempo, velocità ${r === ramp ? 'in movimento' : r()} (ms)`, e.length > 7 && m < 2, { n: e.length, max: +m.toFixed(2) }); }
console.log(bad ? `bad ${bad}` : 'tutto ok'); process.exit(bad ? 1 : 0);
