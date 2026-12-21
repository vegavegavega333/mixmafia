// Analisi su ritmi 3-3-2 (bounce, dembow, trap): node test/ana_332.js
// Verifica che la griglia non si agganci al sedicesimo prima del beat e che il BPM non cada su un rapporto 3/2 o 7/4.
const A = require(process.argv[2] || '../src/analysis.js'), sr = 44100; let bad = 0;
function make(bpm, first, low, mid, hat, sec = 70) {
  const x = new Float32Array(sr * sec), s16 = 60 / bpm / 4; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
  const hit = (t, len, f) => { const a = Math.round(t * sr); for (let i = 0; i < len * sr && a + i < x.length; i++) x[a + i] += f(i / sr); };
  for (let k = 0; first + k * s16 < sec - 1; k++) { const p = k % 16, t = first + k * s16;
    if (low.includes(p)) hit(t, 0.25, (u) => 0.8 * Math.exp(-u * 14) * Math.sin(2 * Math.PI * (50 * u + 6 * (1 - Math.exp(-u * 40)))));
    if (mid.includes(p)) hit(t, 0.12, (u) => 0.45 * Math.exp(-u * 35) * rnd());
    if (hat.includes(p)) hit(t, 0.04, (u) => 0.15 * Math.exp(-u * 120) * rnd()); }
  return x;
}
const all = [...Array(16).keys()], eighth = all.filter((i) => i % 2 === 0);
for (const [n, bpm, low, mid, hat] of [
  ['bounce 134', 134, [0, 3, 6, 11, 14], [4, 12], eighth], ['dembow 96', 96, [0, 4, 8, 12], [3, 6, 11, 14], eighth], ['dembow 107', 107, [0, 3, 8, 11], [3, 6, 11, 14], eighth],
  ['trap 84', 84, [0, 3, 7, 10], [4, 12], all], ['tresillo 99', 99, [0, 3, 6, 8, 11, 14], [4, 12], eighth], ['house 124', 124, [0, 4, 8, 12], [4, 12], [2, 6, 10, 14]]
]) {
  const first = 0.37, r = A.analyze(make(bpm, first, low, mid, hat), sr), bl = 60 / r.bpm, e = ((((first - r.firstBeat) / bl + 0.5) % 1 + 1) % 1 - 0.5) * bl * 1000, ok = Math.abs(r.bpm - bpm) < 0.05 && Math.abs(e) < 15;
  if (!ok) bad++; console.log(ok ? 'ok  ' : 'NO  ', n, r.bpm.toFixed(2), 'scarto', e.toFixed(1), 'ms');
}
console.log(bad ? bad + ' prove fallite' : 'tutte a posto'); process.exit(bad ? 1 : 0);
