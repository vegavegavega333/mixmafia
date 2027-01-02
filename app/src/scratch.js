// ======================= Il disco in mano: il colpo di vinile all'indietro =======================
// Si calcola il suono finito, campione per campione: sui deck e nell'ascolto di Effect Lab è lo stesso. Approvato da Vega il 2/1/2027.
const Scratch = {
  // backspin: un colpo secco all'indietro. La mano lancia il disco a sette volte la velocità, poi il disco rallenta da solo. Un giro di vinile a ogni
  // passaggio fa ondeggiare il tono, la puntina che struscia segue la velocità. at = punto da cui parte, in secondi
  spin(ch, sr, at, dur) {
    const n = Math.round(dur * sr), out = ch.map(() => new Float32Array(n)), up = 0.045 * sr, P = 7; let x = at * sr, seed = 5, lp = 0, bp = 0, turn = 0, top = 1e-4;
    for (let i = 0; i < n; i++) {
      const q = i / n, v = P * Math.min(1, i / up) * Math.exp(-2.9 * Math.max(0, i - up) / n) * (1 + 0.05 * Math.sin(turn)), m = Math.max(1, Math.ceil(v)), w = Math.min(1, v * 1.6) * (0.75 + 0.25 * Math.min(1, v / 3)); turn += 6.283 * 0.55 * v / sr;
      seed = seed * 16807 % 2147483647; const r = seed / 1073741823.5 - 1, c = Math.min(0.9, 0.05 + v * 0.09); lp += (r - lp) * c; bp += (lp - bp) * c * 0.35; const hiss = (lp - bp) * 0.1 * Math.min(1, v / 4) * (1 - q);
      for (let c = 0; c < ch.length; c++) { const s = ch[c]; let a = 0; for (let j = 0; j < m; j++) { const y = x - v * j / m, k = Math.floor(y), t = y - k; a += (s[k] || 0) * (1 - t) + (s[k + 1] || 0) * t; } const o = a / m * w; out[c][i] = o; top = Math.max(top, Math.abs(o)); }
      for (const o of out) o[i] += hiss * top; x -= v;
    }
    for (const o of out) for (let i = 0; i < n; i++) o[i] = Math.tanh(o[i] / top * 2.2) * 0.85 * Math.min(1, (n - i) / 200);
    return out;
  }
};
