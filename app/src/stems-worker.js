/* Separazione voce / base calcolata una volta per brano (Web Worker, e in Node per i test). Nessuna dipendenza.
 * Con la rete (net/voice-net.js) la voce la trova la rete; senza (file mancante) si usa il metodo descritto qui sotto.
 * La voce è ciò che sta al centro dello stereo, tra 130 Hz e 11 kHz, NON si ripete da una battuta all'altra (beat, 808 e
 * giri di synth si ripetono: confronto con le battute vicine sulla griglia dei beat) e ha l'andamento di una nota, non di
 * un colpo. Dove in una frase non c'è voce il canale voce resta muto, così la base non si sporca e l'acapella è pulita.
 * Uscita: voce mono; base = originale - voce, quindi voce + base ridanno sempre l'originale esatto. */
const StemsDSP = (() => {
  const N = 4096, H = 1024;
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const bits = Math.log2(N), rev = new Uint32Array(N), cs = new Float64Array(N / 2), sn = new Float64Array(N / 2);
  for (let i = 0; i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = -Math.sin(2 * Math.PI * i / N); }
  function fft(re, im) {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= N; len <<= 1) {
      const half = len >> 1, step = N / len;
      for (let k = 0; k < half; k++) {
        const wr = cs[k * step], wi = sn[k * step];
        for (let a = k; a < N; a += len) { const b = a + half, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; }
      }
    }
  }
  // mediana di una finestra piccola (ordinamento per inserzione: le finestre sono di 7-9 valori)
  const tmp = new Float32Array(16);
  function median(n) { for (let i = 1; i < n; i++) { const v = tmp[i]; let j = i - 1; while (j >= 0 && tmp[j] > v) { tmp[j + 1] = tmp[j]; j--; } tmp[j + 1] = v; } return tmp[n >> 1]; }

  // L, R: Float32Array; grid: { beatLen, firstBeat } in secondi
  function separate(L, R, sr, grid) {
    const n = L.length, F = Math.floor(n / H) + 5, k0 = Math.round(130 * N / sr), k1 = Math.min(N / 2 - 1, Math.round(11000 * N / sr)), B = k1 - k0 + 1;
    const mag = new Float32Array(F * B), cen = new Uint8Array(F * B), re = new Float64Array(N), im = new Float64Array(N);
    const at = (f) => f * H - N + H; // inizio della finestra f
    const load = (f, a, b) => { const s = at(f); for (let i = 0; i < N; i++) { const p = s + i, w = win[i]; if (p >= 0 && p < n) { re[i] = a[p] * w; im[i] = b ? b[p] * w : 0; } else { re[i] = 0; im[i] = 0; } } };
    // 1) spettro del centro e quanto ogni punto è uguale a sinistra e a destra (una sola FFT per i due canali)
    for (let f = 0; f < F; f++) {
      load(f, L, R); fft(re, im); const o = f * B;
      for (let k = k0; k <= k1; k++) {
        const j = N - k, lr = (re[k] + re[j]) / 2, li = (im[k] - im[j]) / 2, rr = (im[k] + im[j]) / 2, ri = (re[j] - re[k]) / 2;
        const den = lr * lr + li * li + rr * rr + ri * ri + 1e-9, s = Math.max(0, 2 * (lr * rr + li * ri) / den);
        mag[o + k - k0] = Math.hypot(lr + rr, li + ri) / 2; cen[o + k - k0] = Math.round(255 * s * Math.sqrt(s));
      }
    }
    // 2) sfondo che si ripete: mediana sulle battute vicine, alla stessa posizione nella battuta
    const bar = grid && grid.beatLen > 0 ? grid.beatLen * 4 * sr / H : 0, J = [1, -1, 2, -2, 3, 4, -4, 8, -8, 12, -12, 16, -16];
    const mask = new Float32Array(F * B), act = new Float32Array(F), tot = new Float32Array(F), idx = [], fr = [];
    for (let f = 0; f < F; f++) {
      const o = f * B; let m = 0;
      if (bar) for (const j of J) { const x = f + j * bar, i = Math.floor(x); if (i >= 1 && i < F - 1 && m < 8) { idx[m] = i * B; fr[m] = x - i; m++; } }
      let ev = 0, et = 0;
      for (let b = 0; b < B; b++) {
        const v = mag[o + b]; let c = cen[o + b] / 255;
        if (c < 0.02 || v < 1e-4) continue;
        // sfondo ripetuto (più severo della mediana pura: un colpo può cadere tra due finestre)
        let r = 1;
        if (m >= 4) { for (let q = 0; q < m; q++) { const i = idx[q] + b; tmp[q] = mag[i] + (mag[i + B] - mag[i]) * fr[q]; } const bg = Math.min(v, median(m) * 1.35); r = 1 - (bg * bg) / (v * v); }
        // nota (continua nel tempo) o colpo (largo in frequenza)?
        const t1 = f > 2 ? 3 : f, t2 = f < F - 3 ? 3 : F - 1 - f; let q = 0; for (let d = -t1; d <= t2; d += 1) tmp[q++] = mag[o + b + d * B]; const h = median(q);
        q = 0; for (let d = -12; d <= 12; d += 3) if (b + d >= 0 && b + d < B) tmp[q++] = mag[o + b + d]; const p = median(q);
        const hp = (h * h) / (h * h + p * p + 1e-12);
        const g = c * r * (0.25 + 0.75 * Math.min(1, hp * 1.6));
        mask[o + b] = g; const e = v * v; ev += e * g * g; et += e;
      }
      act[f] = ev; tot[f] = et;
    }
    // 3) dove non c'è voce, silenzio: confronto dell'energia (finestre di ~0,35 s) col livello tipico della voce nel brano
    const W = Math.max(2, Math.round(0.18 * sr / H)), sm = new Float32Array(F); let run = 0;
    for (let f = -W; f < F; f++) { if (f + W < F) run += act[f + W]; if (f - W - 1 >= 0) run -= act[f - W - 1]; if (f >= 0) sm[f] = Math.max(0, run) / (2 * W + 1); }
    const srt = Float32Array.from(sm).sort(), ref = srt[Math.floor(F * 0.85)] || 1e-9, gate = new Float32Array(F);
    for (let f = 0; f < F; f++) { const x = (10 * Math.log10(sm[f] / ref + 1e-12) + 22) / 10; gate[f] = Math.max(0, Math.min(1, x)); }
    for (let f = 1; f < F; f++) gate[f] = Math.max(gate[f], gate[f - 1] - 0.12);
    for (let f = F - 2; f >= 0; f--) gate[f] = Math.max(gate[f], gate[f + 1] - 0.3);
    // 4) voce nel tempo
    const out = new Float32Array(n), sc = 1 / 1.5 / N, M = new Float32Array(n); for (let i = 0; i < n; i++) M[i] = (L[i] + R[i]) / 2;
    const g1 = new Float32Array(N / 2 + 1);
    for (let f = 0; f < F; f += 1) {
      // due finestre per FFT (parte reale e immaginaria)
      if (gate[f] <= 0) continue;
      load(f, M, null); fft(re, im); const o = f * B, op = f > 0 ? o - B : o, on = f < F - 1 ? o + B : o; g1.fill(0);
      for (let b = 0; b < B; b++) { const x = 0.5 * mask[o + b] + 0.25 * (mask[op + b] + mask[on + b]); g1[k0 + b] = gate[f] * Math.min(1, x * 1.25); }
      re[0] = im[0] = 0; for (let k = 1; k <= N / 2; k++) { const g = g1[k] , j = N - k; re[k] *= g; im[k] *= -g; if (j !== k) { re[j] = re[k]; im[j] = -im[k]; } } // coniugato: la stessa FFT fa l'inversa
      fft(re, im); const s = at(f); for (let i = 0; i < N; i++) { const p = s + i; if (p >= 0 && p < n) out[p] += re[i] * win[i] * sc; }
    }
    // voce presente beat per beat (0-1): serve all'Automix per non sovrapporre due voci
    let beats = null;
    if (bar) { const nb = Math.max(0, Math.floor((n / sr - grid.firstBeat) / grid.beatLen)); beats = new Float32Array(nb); for (let b = 0; b < nb; b++) { const f0 = Math.max(0, Math.floor((grid.firstBeat + b * grid.beatLen) * sr / H) + 2), f1 = Math.min(F, Math.ceil(f0 + bar / 4)); let s = 0; for (let f = f0; f < f1; f++) s += gate[f]; beats[b] = f1 > f0 ? s / (f1 - f0) : 0; } }
    return { voice: out, beats };
  }

  // cambia l'intonazione di "semis" semitoni lasciando il tempo com'è (phase vocoder + ricampionamento)
  function shift(x, semis) {
    const ratio = Math.pow(2, semis / 12); if (Math.abs(ratio - 1) < 1e-4) return x.slice();
    const n = x.length, Hs = N / 4, Ha = Hs / ratio, m = Math.ceil(n * ratio) + N, y = new Float32Array(m + N);
    const re = new Float64Array(N), im = new Float64Array(N), h = N / 2 + 1, last = new Float64Array(h), ph = new Float64Array(h), mg = new Float64Array(h), an = new Float64Array(h), pk = new Int32Array(h);
    const frames = Math.floor(n / Ha);
    for (let f = 0; f < frames; f++) {
      const s = Math.round(f * Ha), hop = f ? s - Math.round((f - 1) * Ha) : Ha; let e = 0;
      for (let i = 0; i < N; i++) { const p = s + i - N / 2, v = p >= 0 && p < n ? x[p] * win[i] : 0; re[i] = v; im[i] = 0; e += v * v; }
      if (e < 1e-9) { for (let k = 0; k < h; k++) last[k] = NaN; continue; }
      fft(re, im);
      for (let k = 0; k < h; k++) { mg[k] = Math.hypot(re[k], im[k]); an[k] = Math.atan2(im[k], re[k]); }
      // fase agganciata ai picchi: la voce resta compatta, senza effetto "coro"
      let np = 0; for (let k = 2; k < h - 2; k++) if (mg[k] > mg[k - 1] && mg[k] >= mg[k + 1] && mg[k] > mg[k - 2] && mg[k] >= mg[k + 2]) pk[np++] = k;
      let q = 0; const rot = new Float64Array(np);
      for (let i = 0; i < np; i++) { const k = pk[i]; if (last[k] !== last[k]) { rot[i] = 0; continue; } const w = 2 * Math.PI * k / N; let d = an[k] - last[k] - w * hop; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); rot[i] = ph[k] + (w + d / hop) * Hs - an[k]; }
      for (let k = 0; k < h; k++) { while (q < np - 1 && Math.abs(pk[q + 1] - k) < Math.abs(pk[q] - k)) q++; last[k] = an[k]; ph[k] = an[k] + (np ? rot[q] : 0); re[k] = mg[k] * Math.cos(ph[k]); im[k] = -mg[k] * Math.sin(ph[k]); }
      for (let k = 1; k < N / 2; k++) { re[N - k] = re[k]; im[N - k] = -im[k]; }
      im[0] = im[N / 2] = 0; fft(re, im);
      const o = f * Hs - N / 2; for (let i = 0; i < N; i++) if (o + i >= 0 && o + i < y.length) y[o + i] += re[i] * win[i] / N / 1.5;
    }
    const out = new Float32Array(n); for (let i = 0; i < n; i++) { const p = i * ratio, j = Math.floor(p), a = p - j; out[i] = (y[j] || 0) * (1 - a) + (y[j + 1] || 0) * a; }
    return out;
  }
  // ---- Rete neurale (net/voice-net.js, Open-Unmix): trova la voce molto meglio del metodo qui sopra, che resta di riserva ----
  let net = null;
  const b64 = (t) => { const s = atob(t), a = new Uint8Array(s.length); for (let i = 0; i < a.length; i++) a[i] = s.charCodeAt(i); return a; };
  const NB = 1487, NO = 2049, HD = 512, Q = 256, T = 1024, PAD = 96;
  async function load(d) {
    const { instance } = await WebAssembly.instantiate(d.wasmR && WebAssembly.validate(b64(d.wasmR)) ? b64(d.wasmR) : b64(d.wasm), {}), X = instance.exports, raw = b64(d.w), p0 = X.heap();
    // matrici nella forma che vuole tools/voice-net.c: scale, bias, pesi interi a 16 bit con le righe allungate a multipli di 8
    const pc = (c) => (c + 7) & ~7, sz = (r, c) => 2 * r + r * pc(c) / 2;
    const nw = sz(HD, 2 * NB) + 6 * (sz(4 * Q, HD) + sz(4 * Q, Q)) + sz(HD, 2 * HD) + sz(2 * NO, HD), F4 = T * (2 * NB + 2 * NO + 5 * HD + 4 * Q) + 16 * pc(2 * NB) + 4096;
    X.memory.grow(Math.max(0, Math.ceil((p0 + 4 * (nw + F4) - X.memory.buffer.byteLength) / 65536)));
    const f = new Float32Array(X.memory.buffer), f16 = new Int16Array(X.memory.buffer), wp = p0 >> 2; let o = 0, w = wp;
    const fl = (n) => { const a = new Float32Array(raw.buffer.slice(o, o + 4 * n)); o += 4 * n; return a; };
    const mean = fl(NB), scale = fl(NB);
    const mat = (rows, cols, bias) => {
      const s = fl(rows), b = fl(rows), q = new Int8Array(raw.buffer, o, rows * cols); o += Math.ceil(rows * cols / 4) * 4;
      f.set(s, w); if (bias) f.set(b, w + rows); const p = (w + 2 * rows) * 2;
      for (let r = 0; r < rows; r++) f16.set(q.subarray(r * cols, (r + 1) * cols), p + r * pc(cols));
      w += sz(rows, cols);
    };
    mat(HD, 2 * NB, true); for (let i = 0; i < 6; i++) { mat(4 * Q, HD, true); mat(4 * Q, Q, false); } mat(HD, 2 * HD, true); mat(2 * NO, HD, true);
    const x = (w + 3) & ~3, m = x + T * 2 * NB, sc = m + T * 2 * NO;
    net = { X, f, mean, scale, w: wp * 4, x, m, s: sc };
  }
  // ricampionamento con filtro (la rete lavora a 44,1 kHz, molti PC suonano a 48)
  function resample(x, from, to) {
    if (from === to) return x;
    const g = (a, b) => b ? g(b, a % b) : a, d = g(from, to), up = to / d, dn = from / d, W = 16, cut = Math.min(1, to / from) * 0.97, n = Math.floor(x.length * up / dn), out = new Float32Array(n), tab = new Float32Array(up * 2 * W);
    for (let p = 0; p < up; p++) { let s = 0; for (let k = 0; k < 2 * W; k++) { const t = k - W + 1 - p / up, u = Math.PI * t * cut, v = (Math.abs(u) < 1e-9 ? 1 : Math.sin(u) / u) * (0.5 + 0.5 * Math.cos(Math.PI * Math.max(-1, Math.min(1, t / W)))); tab[p * 2 * W + k] = v; s += v; } for (let k = 0; k < 2 * W; k++) tab[p * 2 * W + k] /= s; }
    for (let i = 0, q = 0, p = 0; i < n; i++) { let s = 0; const o = p * 2 * W, a = q - W + 1; if (a >= 0 && a + 2 * W <= x.length) for (let k = 0; k < 2 * W; k++) s += x[a + k] * tab[o + k]; else for (let k = 0; k < 2 * W; k++) s += (x[a + k] || 0) * tab[o + k]; out[i] = s; p += dn; while (p >= up) { p -= up; q++; } }
    return out;
  }
  // voce stereo di un brano intero; voce + base = originale, sempre
  function separateNet(L0, R0, sr0, grid) {
    const n0 = L0.length, sr = 44100, L = resample(L0, sr0, sr), R = resample(R0, sr0, sr), n = L.length, F = Math.floor(n / H) + 5, at = (f) => f * H - N + H, { X, f, mean, scale } = net;
    let vL = new Float32Array(n), vR = new Float32Array(n); const re = new Float64Array(N), im = new Float64Array(N), sc = 1 / 1.5 / N;
    // spettri già calcolati: ogni finestra serve all'ingresso della rete, alla maschera e ai bordi del pezzo dopo
    const cRe = new Float32Array(T * N), cIm = new Float32Array(T * N), cK = new Int32Array(T).fill(-1);
    const load2 = (k) => {
      const c = k % T, z = c * N; if (cK[c] === k) { for (let i = 0; i < N; i++) { re[i] = cRe[z + i]; im[i] = cIm[z + i]; } return; }
      spec(k); cRe.set(re, z); cIm.set(im, z); cK[c] = k;
    };
    const spec = (k) => { const s = at(k); for (let i = 0; i < N; i++) { const p = s + i, w = win[i]; if (p >= 0 && p < n) { re[i] = L[p] * w; im[i] = R[p] * w; } else { re[i] = 0; im[i] = 0; } } fft(re, im); };
    const step = T - 2 * PAD;
    for (let c0 = 0; c0 < F; c0 += step) {
      const a = Math.max(0, c0 - PAD), t = Math.min(F, c0 + step + PAD) - a;
      for (let q = 0; q < t; q++) {
        load2(a + q); const o = net.x + q * 2 * NB;
        for (let k = 0; k < NB; k++) { const j = (N - k) & (N - 1), lr = (re[k] + re[j]) / 2, li = (im[k] - im[j]) / 2, rr = (im[k] + im[j]) / 2, ri = (re[j] - re[k]) / 2; f[o + k] = (Math.sqrt(lr * lr + li * li) + mean[k]) * scale[k]; f[o + NB + k] = (Math.sqrt(rr * rr + ri * ri) + mean[k]) * scale[k]; }
      }
      X.run(net.w, net.x * 4, net.m * 4, net.s * 4, t);
      for (let q = c0 - a; q < Math.min(t, c0 - a + step); q++) {
        load2(a + q); const o = net.m + q * 2 * NO;
        // le due maschere sullo spettro di sinistra e destra, poi una sola FFT inversa per i due canali (coniugato)
        for (let k = 0; k <= N / 2; k++) {
          const j = (N - k) & (N - 1), gl = Math.min(1, f[o + k]), gr = Math.min(1, f[o + NO + k]);
          const lr = gl * (re[k] + re[j]) / 2, li = gl * (im[k] - im[j]) / 2, rr = gr * (im[k] + im[j]) / 2, ri = gr * (re[j] - re[k]) / 2;
          re[k] = lr - ri; im[k] = -(li + rr); if (j !== k) { re[j] = lr + ri; im[j] = -(rr - li); }
        }
        fft(re, im); const s = at(a + q); for (let i = 0; i < N; i++) { const p = s + i; if (p >= 0 && p < n) { const w = win[i] * sc; vL[p] += re[i] * w; vR[p] -= im[i] * w; } }
      }
    }
    // dove non si canta il canale voce resta muto (la rete lascia un filo di musica)
    const hop = 441, E = Math.ceil(n / hop), en = new Float32Array(E), sm = new Float32Array(E); for (let i = 0; i < n; i++) en[(i / hop) | 0] += vL[i] * vL[i] + vR[i] * vR[i];
    { const W = 15; let run = 0; for (let i = -W; i < E; i++) { if (i + W < E) run += en[i + W]; if (i - W - 1 >= 0) run -= en[i - W - 1]; if (i >= 0) sm[i] = Math.max(0, run); } }
    const ref = Float32Array.from(sm).sort()[Math.floor(E * 0.85)] || 1e-9, g = new Float32Array(E + 1), db = (e) => 10 * Math.log10(e / ref + 1e-12);
    for (let i = 0; i < E; i++) g[i] = Math.max(0, Math.min(1, (db(sm[i]) + 34) / 8)); g[E] = g[E - 1] || 0;
    for (let i = 0; i < n; i++) { const k = (i / hop) | 0, q = i / hop - k, y = g[k] + (g[k + 1] - g[k]) * q; vL[i] *= y; vR[i] *= y; }
    const lev = sm.map(db);
    if (sr0 !== sr) { const fit = (v) => { const y = resample(v, sr, sr0); if (y.length === n0) return y; const z = new Float32Array(n0); z.set(y.subarray(0, n0)); return z; }; vL = fit(vL); vR = fit(vR); }
    return { voice: vL, voiceR: vR, lev, beats: beatsOf(lev, n0 / sr0, grid) };
  }
  // quanto si canta in ogni beat (0-1), dal livello della voce ogni 10 ms: si rifà in un attimo se la griglia cambia
  function beatsOf(lev, dur, grid) {
    if (!grid || !(grid.beatLen > 0)) return null;
    const nb = Math.max(0, Math.floor((dur - grid.firstBeat) / grid.beatLen)), beats = new Float32Array(nb);
    for (let b = 0; b < nb; b++) { const a = Math.max(0, Math.floor((grid.firstBeat + b * grid.beatLen) * 100)), z = Math.min(lev.length, Math.ceil((grid.firstBeat + (b + 1) * grid.beatLen) * 100)); let e = -120; for (let i = a; i < z; i++) e = Math.max(e, lev[i]); beats[b] = Math.max(0, Math.min(1, (e + 16) / 8)); }
    return beats;
  }
  // ---- voce salvata su disco: 16 bit con un livello ogni 2048 campioni (errore sotto i -90 dB), i tratti muti non occupano posto ----
  const BL = 2048;
  function pack(L, R) {
    const n = L.length, nb = Math.ceil(n / BL), pk = new Float32Array(2 * nb), ch = [L, R]; let tot = 0;
    for (let c = 0; c < 2; c++) for (let b = 0; b < nb; b++) { const x = ch[c], e = Math.min(n, (b + 1) * BL); let m = 0; for (let i = b * BL; i < e; i++) { const v = x[i] < 0 ? -x[i] : x[i]; if (v > m) m = v; } if (m > 3e-5) { pk[c * nb + b] = m; tot += e - b * BL; } }
    const d = new Int16Array(tot); let o = 0;
    for (let c = 0; c < 2; c++) for (let b = 0; b < nb; b++) { const m = pk[c * nb + b]; if (!m) continue; const x = ch[c], e = Math.min(n, (b + 1) * BL), k = 32767 / m; for (let i = b * BL; i < e; i++) d[o++] = Math.round(x[i] * k); }
    return { n, pk, d };
  }
  function unpack({ n, pk, d }) {
    const nb = Math.ceil(n / BL), ch = [new Float32Array(n), new Float32Array(n)]; let o = 0;
    for (let c = 0; c < 2; c++) for (let b = 0; b < nb; b++) { const m = pk[c * nb + b]; if (!m) continue; const x = ch[c], e = Math.min(n, (b + 1) * BL), k = m / 32767; for (let i = b * BL; i < e; i++) x[i] = d[o++] * k; }
    return ch;
  }
  // ---- parole e frasi da mandare in loop: x = voce mono (circa 11 kHz), pos = secondo di ogni beat ----
  // Una frase buona comincia e finisce su un silenzio (così non taglia la parola), dura tra mezzo beat e 3 beat e mezzo, si canta forte
  // e torna più volte nel brano: è quello che la gente riconosce. Ritorna le migliori, con posizione e durata in secondi.
  function hooks(x, sr, pos) {
    const H = Math.round(sr / 100), fr = sr / H, E = Math.floor(x.length / H), en = new Float32Array(E), nB = pos.length - 1; if (E < 200 || nB < 16) return [];
    for (let i = 0; i < E; i++) { let e = 0; for (let j = i * H, z = j + H; j < z; j++) e += x[j] * x[j]; en[i] = Math.sqrt(e / H); }
    const env = new Float32Array(E); for (let i = 0; i < E; i++) env[i] = (en[Math.max(0, i - 1)] + en[i] * 2 + en[Math.min(E - 1, i + 1)]) / 4;
    const ref = Float32Array.from(env).sort()[Math.floor(E * 0.9)]; if (!(ref > 1e-4)) return [];
    // timbro ogni quarto di beat: 14 bande, per riconoscere le frasi che si ripetono
    const W = 512, NB = 14, Q = nB * 4, F = new Float32Array(Q * NB), re = new Float32Array(N), im = new Float32Array(N), edge = []; for (let b = 0; b <= NB; b++) edge.push(Math.round(N * 180 * Math.pow(4200 / 180, b / NB) / sr));
    for (let q = 0; q < Q; q++) {
      const b = q >> 2, t = pos[b] + (pos[b + 1] - pos[b]) * ((q & 3) + 0.5) / 4, o = Math.round(t * sr) - W / 2; if (o < 0 || o + W > x.length) continue;
      re.fill(0); im.fill(0); for (let i = 0; i < W; i++) re[i] = x[o + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / W)); fft(re, im);
      let m = 0; for (let k = 0; k < NB; k++) { let e = 0; for (let j = edge[k]; j < Math.max(edge[k] + 1, edge[k + 1]); j++) e += re[j] * re[j] + im[j] * im[j]; F[q * NB + k] = Math.log(e + ref * ref * 0.05); m += F[q * NB + k]; }
      m /= NB; const lv = Math.min(1, env[Math.min(E - 1, Math.floor(t * fr))] / ref); let nn = 0; for (let k = 0; k < NB; k++) { F[q * NB + k] -= m; nn += F[q * NB + k] ** 2; } nn = Math.sqrt(nn) || 1; for (let k = 0; k < NB; k++) F[q * NB + k] *= lv / nn;
    }
    // inizi e fini di parola: dove la voce sale dal silenzio e dove ci torna
    const lo = ref * 0.16, hi = ref * 0.45, on = [], off = []; let up = false, quiet = 0;
    for (let i = 0; i < E; i++) {
      if (!up && env[i] > hi) { let j = i; while (j > 0 && env[j - 1] > lo && i - j < 12) j--; on.push([j, quiet]); up = true; quiet = 0; }
      if (env[i] < lo) { if (up) { off.push(i); up = false; } quiet++; } else if (!up) quiet++;
    }
    const beatAt = (t) => { let a = 0, z = nB; while (z - a > 1) { const m = (a + z) >> 1; if (pos[m] <= t) a = m; else z = m; } return a + Math.max(0, Math.min(0.999, (t - pos[a]) / (pos[a + 1] - pos[a]))); };
    const out = [];
    on.forEach(([i, gap0], n) => {
      const t0 = Math.max(0, i / fr - 0.015), b0 = beatAt(t0); if (t0 < pos[0]) return;
      for (const j of off) {
        if (j <= i) continue; const t1 = j / fr + 0.03, b1 = beatAt(Math.min(t1, pos[nB] - 0.01)), len = b1 - b0; if (len > 3.6) break; if (len < 0.5 || t1 - t0 < 0.28) continue;
        let after = 0; while (after < 60 && j + after < E && env[j + after] < lo) after++;
        let e = 0, c = 0; for (let k = i; k < j; k++) { e += Math.min(1.3, env[k] / ref); if (env[k] > lo * 1.5) c++; }
        const loud = e / (j - i), full = c / (j - i), q0 = Math.round(b0 * 4), nq = Math.max(2, Math.round(len * 4)), sims = [];
        // quante volte torna, a distanza di beat interi
        for (let L = -Math.floor(q0 / 4); L * 4 + q0 + nq < Q; L++) { if (Math.abs(L) * 4 < nq + 2) continue; let d = 0, w = 0, w2 = 0; for (let q = 0; q < nq; q++) for (let k = 0; k < NB; k++) { const a = F[(q0 + q) * NB + k], b = F[(q0 + q + L * 4) * NB + k]; d += a * b; w += a * a; w2 += b * b; } sims.push(w > 0 && w2 > 0 ? d / Math.sqrt(w * w2) : 0); }
        sims.sort((a, b) => b - a); const rep = sims.length ? ((sims[0] || 0) + (sims[1] || 0) + (sims[2] || 0)) / 3 : 0;
        const clean = Math.min(1, gap0 / 15) * 0.5 + Math.min(1, after / 15) * 0.5, sec = t1 - t0, size = sec < 0.38 ? 0.1 : sec < 0.55 ? 0.65 : sec <= 1.7 ? 1 : 0.8;
        out.push({ t: t0, dur: t1 - t0, beat: b0, len, clean, loud, full, rep, score: clean * 0.3 + Math.min(1, loud / 0.6) * 0.2 - (loud < 0.42 ? 0.1 : 0) + size * 0.15 + Math.max(0, (rep - 0.55) / 0.45) * 0.35 });
      }
    });
    out.sort((a, b) => b.score - a.score);
    const best = []; for (const h of out) { if (best.length >= 24) break; if (!best.some(o => Math.abs(o.beat - h.beat) < 0.6)) best.push(h); }
    return best;
  }
  return { hooks, separate: (L, R, sr, grid) => net ? separateNet(L, R, sr, grid) : separate(L, R, sr, grid), dsp: separate, load, resample, shift, beatsOf, pack, unpack };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = StemsDSP;
else if (typeof self !== 'undefined') self.onmessage = async (e) => {
  const d = e.data;
  try {
    if (d.op === 'net') { await StemsDSP.load(d); self.postMessage({ id: d.id }); return; }
    if (d.op === 'hooks') { self.postMessage({ id: d.id, hooks: StemsDSP.hooks(d.x, d.sr, d.pos) }); return; }
    if (d.op === 'shift') { const voice = StemsDSP.shift(d.x, d.semis); self.postMessage({ id: d.id, voice }, [voice.buffer]); }
    else if (d.op === 'unpack') { const [voice, voiceR] = StemsDSP.unpack(d.pack); self.postMessage({ id: d.id, voice, voiceR, beats: StemsDSP.beatsOf(d.lev, d.dur, d.grid) }, [voice.buffer, voiceR.buffer]); }
    else {
      const r = StemsDSP.separate(d.L, d.R, d.sr, d.grid), pack = d.keep && r.lev ? StemsDSP.pack(r.voice, r.voiceR) : null;
      self.postMessage({ id: d.id, voice: r.voice, voiceR: r.voiceR, beats: r.beats, lev: r.lev, pack }, [r.voice.buffer].concat(r.voiceR ? [r.voiceR.buffer] : [], pack ? [pack.pk.buffer, pack.d.buffer] : []));
    }
  } catch (err) { self.postMessage({ id: d.id, error: String(err && err.stack || err) }); }
};
