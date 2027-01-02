/*
 * Analisi audio: BPM, beatgrid, downbeat, frasi, tonalità (Camelot), energia, waveform.
 * Gira in un Web Worker (e in Node per i test). Nessuna dipendenza esterna.
 */
var DJAnalysis = (function () {
  'use strict';

  // ---------- FFT radix-2 con tabelle ----------
  const fftCache = {};
  function fftTables(n) {
    if (fftCache[n]) return fftCache[n];
    const rev = new Uint32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      rev[i] = r;
    }
    const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(-2 * Math.PI * i / n); sin[i] = Math.sin(-2 * Math.PI * i / n); }
    const win = new Float32Array(n);
    for (let i = 0; i < n; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n);
    return (fftCache[n] = { rev, cos, sin, win });
  }
  function fft(re, im) {
    const n = re.length, t = fftTables(n), rev = t.rev;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (i < j) { let x = re[i]; re[i] = re[j]; re[j] = x; x = im[i]; im[i] = im[j]; im[j] = x; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, step = n / len;
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < half; k++) {
          const wr = t.cos[k * step], wi = t.sin[k * step];
          const a = i + k, b = a + half;
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
  }

  // ---------- Decimazione con FIR passa-basso ----------
  function decimate(x, sr, target) {
    const D = Math.max(1, Math.round(sr / target));
    if (D === 1) return { y: x, sr };
    const M = 16, taps = 2 * M + 1, fc = 0.45 / D;
    const h = new Float32Array(taps);
    let s = 0;
    for (let j = 0; j < taps; j++) {
      const n = j - M;
      const sinc = n === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * n) / (Math.PI * n);
      const w = 0.42 - 0.5 * Math.cos(2 * Math.PI * j / (taps - 1)) + 0.08 * Math.cos(4 * Math.PI * j / (taps - 1));
      h[j] = sinc * w; s += h[j];
    }
    for (let j = 0; j < taps; j++) h[j] /= s;
    const len = Math.floor(x.length / D), y = new Float32Array(len);
    for (let k = 0; k < len; k++) {
      const c = k * D; let acc = 0;
      const j0 = Math.max(0, M - c), j1 = Math.min(taps, x.length - c + M);
      for (let j = j0; j < j1; j++) acc += h[j] * x[c + j - M];
      y[k] = acc;
    }
    return { y, sr: sr / D };
  }

  // ---------- Profili tonalità ----------
  // Peso di ogni grado rispetto alla tonica nella musica elettronica e urban (profili "bgate" di Faraldo et al.).
  // Quelli classici di Krumhansl (musica colta) confondevano spesso la tonica con la quinta o la relativa.
  const MAJ = [1, 0, 0.42, 0, 0.53, 0.37, 0, 0.77, 0, 0.38, 0.21, 0.30];
  const MIN = [1, 0, 0.36, 0.39, 0, 0.38, 0, 0.74, 0.27, 0, 0.42, 0.23];
  // quasi tutta la trap, il reggaeton e la house sono in minore: a parità di punteggio si sceglie quello
  const MINOR_BIAS = 0.08;
  const NOTE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

  function camelotOf(pc, minor) {
    const p = minor ? (pc + 3) % 12 : pc;
    return { num: ((p * 7 + 7) % 12) + 1, letter: minor ? 'A' : 'B' };
  }
  function keyName(pc, minor) { return NOTE[pc] + (minor ? 'm' : ''); }

  function corr(a, b) {
    let ma = 0, mb = 0; for (let i = 0; i < 12; i++) { ma += a[i]; mb += b[i]; }
    ma /= 12; mb /= 12;
    let n = 0, da = 0, db = 0;
    for (let i = 0; i < 12; i++) { const x = a[i] - ma, y = b[i] - mb; n += x * y; da += x * x; db += y * y; }
    return n / Math.sqrt(da * db + 1e-12);
  }

  // 1) picchi dello spettro che escono dal rumore della batteria, con frequenza interpolata
  // 2) accordatura del brano (molti edit e brani velocizzati non sono a 440 Hz): la scala si sposta di conseguenza
  // 3) ogni picco vale per la sua nota e, meno, per le note di cui può essere armonica
  function detectKey(y, sr) {
    const N = 8192, hop = N / 2, t = fftTables(N), re = new Float64Array(N), im = new Float64Array(N), mag = new Float64Array(N / 2);
    const kMin = Math.ceil(55 * N / sr), kMax = Math.min(N / 2 - 14, Math.floor(1800 * N / sr)), W = 12;
    const frames = [], sum = new Float64Array(N / 2 + 1); let tx = 0, ty = 0;
    for (let start = 0; start + N <= y.length; start += hop) {
      for (let i = 0; i < N; i++) { re[i] = y[start + i] * t.win[i]; im[i] = 0; }
      fft(re, im);
      let mx = 0;
      for (let k = kMin - W - 1 > 0 ? kMin - W - 1 : 0; k <= kMax + W; k++) { mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]); sum[k + 1] = sum[k] + mag[k]; if (k >= kMin && k <= kMax && mag[k] > mx) mx = mag[k]; }
      if (mx < 1e-2) continue;
      const pk = [];
      for (let k = kMin; k <= kMax; k++) {
        const m = mag[k]; if (!(m > mag[k - 1] && m >= mag[k + 1] && m > mx * 0.003)) continue;
        const lo = Math.max(kMin, k - W), hi = Math.min(kMax, k + W);
        const floor = (sum[hi + 1] - sum[lo] - (sum[k + 3] - sum[k - 2])) / Math.max(1, hi - lo - 4);
        if (m < 2.5 * floor) continue;
        const a = Math.log(mag[k - 1] + 1e-9), b = Math.log(m + 1e-9), c = Math.log(mag[k + 1] + 1e-9);
        const hz = (k + Math.max(-0.5, Math.min(0.5, (a - c) / (2 * (a - 2 * b + c) || 1)))) * sr / N;
        const midi = 69 + 12 * Math.log2(hz / 440), w = Math.pow(m / mx, 0.25);
        pk.push(midi, w);
        if (hz > 150) { tx += w * Math.cos(2 * Math.PI * midi); ty += w * Math.sin(2 * Math.PI * midi); }
      }
      if (pk.length) frames.push(pk);
    }
    const tune = Math.atan2(ty, tx) / (2 * Math.PI);          // in semitoni, fra -0,5 e +0,5
    const HARM = [[0, 1], [12, 0.5], [19.02, 0.25]], chroma = new Float64Array(12), fr = new Float64Array(12);
    for (const pk of frames) {
      fr.fill(0);
      for (let i = 0; i < pk.length; i += 2) for (const [st, g] of HARM) {
        const x = pk[i] - tune - st, r = Math.round(x), dev = Math.abs(x - r); if (dev > 0.35) continue;
        const c = Math.cos(Math.PI * dev); fr[((r % 12) + 12) % 12] += pk[i + 1] * g * c * c;
      }
      let mx = 0; for (let i = 0; i < 12; i++) mx = Math.max(mx, fr[i]);
      if (mx > 0) for (let i = 0; i < 12; i++) chroma[i] += fr[i] / mx;
    }
    let best = { score: -2, pc: 0, minor: false }; const scores = [];
    for (let pc = 0; pc < 12; pc++) {
      for (const minor of [false, true]) {
        const prof = minor ? MIN : MAJ, rot = new Array(12);
        for (let i = 0; i < 12; i++) rot[(i + pc) % 12] = prof[i];
        const s = corr(chroma, rot) + (minor ? MINOR_BIAS : 0);
        scores.push(s);
        if (s > best.score) best = { score: s, pc, minor };
      }
    }
    scores.sort((a, b) => b - a);
    const cam = camelotOf(best.pc, best.minor);
    return {
      pc: best.pc, minor: best.minor, name: keyName(best.pc, best.minor),
      camelot: cam.num + cam.letter, camelotNum: cam.num, camelotLetter: cam.letter,
      // tarata sulle prove: 0,42 = una volta su due è quella giusta o una vicina, 0,82 = quattro su cinque giuste
      confidence: Math.min(0.82, 0.42 + 4 * (scores[0] - scores[1])), tuning: Math.round(tune * 100),
      chroma: Array.from(chroma)
    };
  }

  // Il brano cambia tempo a metà? Finestre di 24 s: se per almeno 48 s di fila, dall'inizio, il tempo più forte è stabile e non ha
  // niente a che fare col BPM trovato (né doppio, né metà, né terzine), quel pezzo ha un tempo suo. Lo stesso se il pezzo estraneo è
  // il finale. Ritorna il secondo del cambio, o 0. Il primo pezzo deve durare almeno un minuto, altrimenti si tiene il BPM trovato.
  function tempoChange(oc, fps, bpm) {
    const mag = (b, a, z) => { const w = 2 * Math.PI * b / 60 / fps, cw = Math.cos(w), sw = Math.sin(w); let c = 1, s = 0, x = 0, y = 0; for (let n = a; n < z; n++) { x += oc[n] * c; y -= oc[n] * s; const nc = c * cw - s * sw; s = c * sw + s * cw; c = nc; } return Math.hypot(x, y); };
    const force = (b, a, z) => mag(b, a, z) + mag(2 * b, a, z) + 0.5 * mag(4 * b, a, z) + 0.5 * mag(b / 2, a, z);
    const W = Math.round(24 * fps), S = W >> 1, w = [];
    for (let a = 0; a + W <= oc.length; a += S) {
      let g = 0, top = 0, at = 0; for (let b = bpm * 0.99; b <= bpm * 1.01; b += 0.4) g = Math.max(g, force(b, a, a + W));
      for (let b = 70; b < 180; b += 0.5) { const v = force(b, a, a + W); if (v > top) { top = v; at = b; } }
      const kin = [1 / 3, 1 / 2, 2 / 3, 3 / 4, 1, 4 / 3, 3 / 2, 2, 3].some((r) => Math.abs(at / bpm / r - 1) < 0.015);
      w.push(!kin && g < 0.6 * top ? at : 0);
    }
    const run = (from, dir) => { const b = w[from]; let n = 0; if (b) while (w[from + n * dir] && Math.abs(w[from + n * dir] / b - 1) < 0.015) n++; return n; };
    const p = run(0, 1), q = run(w.length - 1, -1); let i, b1, b2; // i = finestra intorno al cambio
    if (p >= 3 && p < w.length) { i = p; b1 = w[0]; b2 = bpm; } else if (q >= 3 && q < w.length) { i = w.length - q; b1 = bpm; b2 = w[w.length - 1]; } else return 0;
    // il punto esatto: dove a sinistra vince il primo tempo e a destra il secondo (pezzi di 6 s, passo 1 s)
    const h = Math.round(6 * fps), st = Math.round(fps), a0 = Math.max(0, (i - 2) * S), z0 = Math.min(oc.length - h, (i + 2) * S), d = [];
    const near = (b, a) => { let v = 0; for (let x = b * 0.99; x <= b * 1.01; x += b * 0.005) v = Math.max(v, force(x, a, a + h)); return v; };
    for (let a = a0; a <= z0; a += st) { const u = near(b1, a), v = near(b2, a); d.push((u - v) / (u + v + 1e-9)); }
    let tot = 0; for (const x of d) tot -= x; let best = -1e9, k = 0; for (let j = 0; j < d.length; j++) { if (tot > best) { best = tot; k = j; } tot += 2 * d[j]; }
    const t = (a0 + k * st + h / 2) / fps; return t >= 60 && oc.length / fps - t >= 30 ? t : 0;
  }

  // autocorrelazione (media per campione) fino a maxLag, con la FFT
  function autocorr(x, maxLag) {
    const n = x.length; let N = 1; while (N < n + maxLag + 1) N *= 2;
    const re = new Float64Array(N), im = new Float64Array(N); re.set(x); fft(re, im);
    for (let i = 0; i < N; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
    fft(re, im); const out = new Float64Array(maxLag + 1);
    for (let L = 0; L <= maxLag; L++) out[L] = re[L] / N / (n - L);
    return out;
  }

  // ---------- Analisi principale ----------
  function analyze(mono, srIn, opts) {
    opts = opts || {};
    const minBpm = opts.minBpm || 80, maxBpm = minBpm * 2;
    const duration = mono.length / srIn;
    const { y, sr } = decimate(mono, srIn, 11025);

    // STFT per onset, bande e waveform
    const N = 512, hop = Math.round(sr / 100), fps = sr / hop, t = fftTables(N);
    const nFrames = Math.max(1, Math.floor((y.length - N) / hop) + 1);
    const re = new Float64Array(N), im = new Float64Array(N);
    const onset = new Float32Array(nFrames), onsetLow = new Float32Array(nFrames);
    const wLow = new Float32Array(nFrames), wMid = new Float32Array(nFrames), wHigh = new Float32Array(nFrames);
    const rms = new Float32Array(nFrames);
    const NB = 8, feat = new Float32Array(nFrames * NB);
    const bandEdges = [];
    for (let b = 0; b <= NB; b++) bandEdges.push(Math.max(1, Math.round((N / 2) * Math.pow(2, (b - NB) * 0.9))));
    const kLow = Math.max(2, Math.round(150 * N / sr)), k250 = Math.round(250 * N / sr), k2500 = Math.round(2500 * N / sr);
    let prev = new Float64Array(N / 2), cur = new Float64Array(N / 2);
    for (let f = 0; f < nFrames; f++) {
      const s0 = f * hop; let e = 0;
      for (let i = 0; i < N; i++) { const v = y[s0 + i] || 0; re[i] = v * t.win[i]; im[i] = 0; if (i < hop) e += v * v; }
      rms[f] = Math.sqrt(e / hop);
      fft(re, im);
      let flux = 0, fluxLow = 0, el = 0, em = 0, eh = 0;
      for (let k = 1; k < N / 2; k++) {
        const m = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
        const lm = Math.log(1 + 100 * m);
        cur[k] = lm;
        const d = lm - prev[k];
        if (d > 0) { flux += d; if (k <= kLow) fluxLow += d; }
        if (k < k250) el += m * m; else if (k < k2500) em += m * m; else eh += m * m;
      }
      onset[f] = flux; onsetLow[f] = fluxLow;
      wLow[f] = Math.sqrt(el); wMid[f] = Math.sqrt(em); wHigh[f] = Math.sqrt(eh);
      for (let b = 0; b < NB; b++) {
        let a = 0; for (let k = bandEdges[b]; k < bandEdges[b + 1]; k++) a += cur[k];
        feat[f * NB + b] = a / Math.max(1, bandEdges[b + 1] - bandEdges[b]);
      }
      const tmp = prev; prev = cur; cur = tmp;
    }

    // onset: togli media locale
    const o = new Float32Array(nFrames);
    { const W = Math.round(fps * 0.4); let acc = 0;
      const pre = new Float64Array(nFrames + 1);
      for (let i = 0; i < nFrames; i++) { acc += onset[i]; pre[i + 1] = acc; }
      for (let i = 0; i < nFrames; i++) {
        const a = Math.max(0, i - W), b = Math.min(nFrames, i + W + 1);
        o[i] = Math.max(0, onset[i] - (pre[b] - pre[a]) / (b - a));
      } }

    // Tempo fine: trasformata di Fourier dell'onset alla frequenza del beat (coerenza di fase su tutto il brano)
    // segnale combinato per la fase: il kick (basse) pesa di più degli hi-hat in levare
    const oc = new Float32Array(nFrames), olo = new Float32Array(nFrames);
    { let sa = 0, sb = 0; for (let i = 0; i < nFrames; i++) { sa += o[i]; sb += onsetLow[i]; }
      const ka = sa ? nFrames / sa : 0, kb = sb ? nFrames / sb : 0;
      // onset delle basse con media locale sottratta
      const W = Math.round(fps * 0.4), pre = new Float64Array(nFrames + 1);
      for (let i = 0; i < nFrames; i++) pre[i + 1] = pre[i] + onsetLow[i];
      for (let i = 0; i < nFrames; i++) {
        const a = Math.max(0, i - W), b = Math.min(nFrames, i + W + 1);
        const lo = Math.max(0, onsetLow[i] - (pre[b] - pre[a]) / (b - a));
        oc[i] = o[i] * ka + 3 * lo * kb; olo[i] = lo;
      } }
    // Tempo grezzo: autocorrelazione del segnale di onset con il kick in evidenza (gli hi-hat e i rullanti in levare
    // creano periodicità finte a 3/4 o 2/3 del beat: dembow del reggaeton, trap a mezzo tempo). Pettine su 4 multipli
    // del beat: il beat vero ha onset forti a 1, 2, 3 e 4 beat di distanza, le suddivisioni no.
    const lagMin = Math.floor(fps * 60 / 220), lagMax = Math.ceil(fps * 60 / 55);
    const ac = autocorr(oc, Math.min(nFrames - 1, lagMax * 4 + 1));
    const acAt = (x) => { const a = Math.floor(x), f = x - a; return (ac[a] || 0) * (1 - f) + (ac[a + 1] || 0) * f; };
    let bestL = lagMin, bestS = -1;
    for (let L = lagMin; L <= lagMax; L++) {
      const bpm = 60 * fps / L;
      const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 115) / 1.0, 2));
      const s = (Math.max(ac[L], acAt(L - 0.5), acAt(L + 0.5)) + acAt(2 * L) + acAt(3 * L) * 0.8 + acAt(4 * L) * 0.8) * prior;
      if (s > bestS) { bestS = s; bestL = L; }
    }
    let bpm0 = 60 * fps / bestL;
    while (bpm0 < minBpm) bpm0 *= 2;
    while (bpm0 >= maxBpm) bpm0 /= 2;

    function tempoMag(bpm, sig) {
      sig = sig || o;
      const w = 2 * Math.PI * (bpm / 60) / fps, cw = Math.cos(w), sw = Math.sin(w);
      let c = 1, s = 0, sr_ = 0, si = 0;
      for (let n = 0; n < nFrames; n++) {
        sr_ += sig[n] * c; si -= sig[n] * s;
        const nc = c * cw - s * sw; s = c * sw + s * cw; c = nc;
        if ((n & 1023) === 0) { const m = Math.hypot(c, s); c /= m; s /= m; }
      }
      return { mag: Math.hypot(sr_, si), phase: Math.atan2(si, sr_) };
    }
    // Scelta fra tempi candidati: il grezzo può cadere su rapporti sbagliati (4/3 col dembow, 2/3 o 3/4 con
    // hi-hat in terzine o 808 irregolari). Si valutano i picchi del pettine e i rapporti del grezzo con la
    // trasformata del segnale onset su tutto il brano: il beat vero è una periodicità esatta e stabile
    // (picco stretto e alto), i rapporti spuri no.
    const fold = (b) => { while (b < minBpm) b *= 2; while (b >= maxBpm) b /= 2; return b; };
    const cands = [];
    const addC = (b) => { b = fold(b); if (!cands.some(c => Math.abs(c / b - 1) < 0.015)) cands.push(b); };
    addC(bpm0);
    for (const r of [3 / 4, 4 / 3, 2 / 3, 3 / 2]) addC(bpm0 * r);
    { const peaks = [];
      for (let L = lagMin + 1; L < lagMax; L++) {
        const sc = (k) => Math.max(ac[k], acAt(k - 0.5), acAt(k + 0.5)) + acAt(2 * k) + acAt(3 * k) * 0.8 + acAt(4 * k) * 0.8;
        const v = sc(L); if (v > sc(L - 1) && v >= sc(L + 1)) peaks.push([v, 60 * fps / L]);
      }
      peaks.sort((a, b) => b[0] - a[0]); for (const p of peaks.slice(0, 4)) addC(p[1]); }
    // la battuta si ripete: un picco a 4 beat esatti di un tempo sbagliato (3/2, 7/4, 13/8 con hi-hat e 808 fitti) non c'è.
    // Dai ritardi più forti fra 1,5 e 6 secondi (una o due battute) arrivano altri candidati.
    let mean = 0; for (let i = 0; i < nFrames; i++) mean += oc[i]; mean /= nFrames;
    let e0 = 0; for (let i = 0; i < nFrames; i++) e0 += (oc[i] - mean) * (oc[i] - mean); e0 = e0 / nFrames || 1;
    const nz = (L) => (L > 0 && L < nFrames ? (acLong[L] - mean * mean) / e0 : 0);
    const acLong = autocorr(oc, Math.min(nFrames - 1, Math.ceil(fps * 60 / minBpm * 8 * 1.02) + 4));
    { const pk = [], hi = Math.min(acLong.length - 2, Math.round(fps * 6));
      for (let L = Math.round(fps * 1.5); L < hi; L++) if (acLong[L] >= acLong[L - 1] && acLong[L] > acLong[L + 1]) pk.push([acLong[L], L]);
      pk.sort((a, b) => b[0] - a[0]); for (const x of pk.slice(0, 8)) addC(240 * fps / x[1]); }
    const rep = (x) => { const w = Math.max(1.5, x * 0.004); let v = 0; for (let L = Math.floor(x - w); L <= Math.ceil(x + w); L++) if (L < acLong.length) v = Math.max(v, nz(L)); return v; };
    // spettro del segnale di onset: forza del beat, degli ottavi (2x), dei sedicesimi (4x) e della mezza battuta (x/2)
    let NS = 1 << 18; while (NS < nFrames * 2) NS *= 2;
    const Sr = new Float64Array(NS), Si = new Float64Array(NS); for (let i = 0; i < nFrames; i++) Sr[i] = oc[i] - mean;
    fft(Sr, Si);
    const specAt = (b) => { const x = b / 60 / fps * NS, k = Math.floor(x), f = x - k; if (k + 1 >= NS / 2) return 0; return Math.hypot(Sr[k], Si[k]) * (1 - f) + Math.hypot(Sr[k + 1], Si[k + 1]) * f; };
    const harm = (b) => specAt(b) + specAt(2 * b) + 0.5 * specAt(4 * b) + 0.5 * specAt(b / 2);
    let pick = null, top = 0; const opt = [];
    for (const c of cands) {
      const m = { bpm: c, h: -1 };
      for (let b = c * 0.985; b <= c * 1.015; b += 0.02) { const h = harm(b); if (h > m.h) { m.h = h; m.bpm = b; } }
      m.h *= Math.exp(-0.5 * Math.pow(Math.log2(m.bpm / 115) / 1.5, 2)); top = Math.max(top, m.h); opt.push(m);
    }
    for (const m of opt) {
      const T = fps * 60 / m.bpm; m.score = m.h / (top || 1) + 2 * rep(4 * T) + 2 * rep(8 * T);
      if (!pick || m.score > pick.score) pick = m;
    }
    bpm0 = pick.bpm;
    // valore fine: si usano anche ottavi e sedicesimi, che restano chiari quando il kick non è su ogni beat
    const fine = (b) => tempoMag(b, oc).mag + tempoMag(2 * b, oc).mag + 0.5 * tempoMag(4 * b, oc).mag;
    let best = { bpm: bpm0, mag: -1, phase: 0 };
    for (let b = bpm0 - 0.06; b <= bpm0 + 0.06; b += 0.005) { const h = fine(b); if (h > best.mag) best = { bpm: b, mag: h, phase: 0 }; }
    // aggancia ai valori interi (o mezzi) se quasi equivalenti: la maggior parte della musica da club è a BPM intero
    const ri = Math.round(best.bpm);
    if (Math.abs(ri - best.bpm) < 0.15 && fine(ri) >= best.mag * 0.97) best.bpm = ri;
    const bpm = best.bpm;
    // Brani che cambiano tempo a metà ("beat switch"): un BPM solo sarebbe sbagliato per tutti e due i pezzi. Il brano si analizza
    // come se finisse al cambio (l'Automix esce prima) e la griglia dei beat continua col tempo nuovo.
    if (!opts._part) {
      const cut = tempoChange(oc, fps, bpm);
      if (cut) {
        const at = Math.round(cut * srIn), P = Object.assign({}, opts, { _part: true }), a = analyze(mono.subarray(0, at), srIn, P), z = analyze(mono.subarray(at), srIn, P), t0 = at / srIn;
        const beats = (r) => r.beatTimes ? Array.from(r.beatTimes) : Array.from({ length: r.nBeats }, (_, k) => r.firstBeat + k * r.beatLen);
        const one = beats(a), two = beats(z).map((t) => t + t0).filter((t) => t > one[one.length - 1] + 0.6 * z.beatLen);
        return Object.assign(a, { duration, beatTimes: Float32Array.from(one.concat(two)), tempoChange: { time: t0, bpm: z.bpm }, wave: { fps, low: norm8(wLow), mid: norm8(wMid), high: norm8(wHigh) } });
      }
    }
    { const r = tempoMag(bpm, oc); best.phase = r.phase; best.mag = r.mag; }
    const tempoConfidence = Math.max(0, Math.min(1, best.mag / (Math.sqrt(nFrames) * (Math.sqrt(ac[bestL] || 0) + 1e-9)) / 2.5));

    // Fase del beat
    const w = 2 * Math.PI * (bpm / 60) / fps;
    const P = fps * 60 / bpm;
    let n0 = (-best.phase / w) % P; if (n0 < 0) n0 += P;
    // ritardo medio del rivelatore di onset (frame centrato): calibrato sui test
    const latency = (N * 0.5 - hop * 0.5) / sr + 0.018;
    const beatLen = 60 / bpm;
    let firstBeat = n0 / fps + latency;
    firstBeat = ((firstBeat % beatLen) + beatLen) % beatLen;

    // rifinitura locale: sposta la griglia verso il kick. I rullanti in levare (dembow a 3/4 di beat) tirano la
    // fase della trasformata; il kick sul beat no. Si cerca fino a ±1/8 di beat sugli onset delle basse, poi ±20 ms
    // sul segnale completo.
    const gridSum = (sig, t0, step) => { let v = 0;
      for (let tb = t0; tb < duration; tb += beatLen * step) {
        const fi = Math.round((tb - latency) * fps);
        if (fi >= 1 && fi < nFrames - 1) v += Math.max(sig[fi], 0.6 * sig[fi - 1], 0.6 * sig[fi + 1]);
      } return v; };
    { let sl = 0, so = 0; for (let i = 0; i < nFrames; i++) { sl += olo[i]; }
      if (sl > 0) {
        const R = Math.min(0.07, beatLen / 8);
        let bestOff = 0, bestV = -1;
        for (let off = -R; off <= R + 1e-6; off += 0.003) {
          const v = gridSum(olo, firstBeat + off, 1);
          if (v > bestV * 1.0001) { bestV = v; bestOff = off; }
        }
        // accetta lo spostamento solo se il kick sul beat è davvero più forte che alla fase di partenza
        if (bestV > gridSum(olo, firstBeat, 1) * 1.08) firstBeat = ((firstBeat + bestOff) % beatLen + beatLen) % beatLen;
      } }
    const settle = () => { let bestOff = 0, bestV = -1;
      for (let off = -0.02; off <= 0.0201; off += 0.002) {
        let v = 0;
        for (let tb = firstBeat + off; tb < duration; tb += beatLen) {
          const fi = Math.round((tb - latency) * fps);
          if (fi >= 0 && fi < nFrames) v += oc[fi];
        }
        if (v > bestV) { bestV = v; bestOff = off; }
      }
      firstBeat = ((firstBeat + bestOff) % beatLen + beatLen) % beatLen; };
    settle();
    // Il quarto giusto. Nel trap, nel bounce e nel dembow i colpi seguono il 3-3-2: cadono sul beat, sull'ottavo e
    // sull'ultimo sedicesimo, e il più vuoto è il secondo sedicesimo. La trasformata da sola qui si agganciava un
    // quarto di beat prima. Si confrontano i quattro sedicesimi, con un piccolo vantaggio alla fase già trovata.
    { const cell = (sig) => { const v = [0, 0, 0, 0]; for (let j = 0; j < 4; j++) for (const e of [-1, 0, 1]) v[j] = Math.max(v[j], gridSum(sig, firstBeat + (j / 4 + e / 16) * beatLen, 1)); const t = v[0] + v[1] + v[2] + v[3] || 1; return v.map((x) => x / t); };
      const O = cell(o), K = cell(olo); let q = 0, bs = -9;
      for (let i = 0; i < 4; i++) {
        const v = O[i] + 0.6 * O[(i + 2) % 4] + 0.3 * O[(i + 3) % 4] - O[(i + 1) % 4] + 0.5 * K[i] + 0.3 * K[(i + 3) % 4] - 0.5 * K[(i + 1) % 4] + (i ? 0 : 0.1);
        if (v > bs) { bs = v; q = i; }
      }
      if (q) { firstBeat = (firstBeat + q * beatLen / 4) % beatLen; settle(); } }

    // Kick col sub lento (808): le basse arrivano 30-50 ms dopo il colpo vero e la griglia si agganciava lì, in ritardo sul resto del brano.
    // Se su tutto il brano gli attacchi a banda intera stanno molto più forti un filo prima, il beat è quello
    { let here = 0, best = -1, at = 0; for (let off = -0.009; off <= 0.0091; off += 0.003) here = Math.max(here, gridSum(o, firstBeat + off, 1)); for (let off = -0.06; off <= -0.024; off += 0.003) { const v = gridSum(o, firstBeat + off, 1); if (v > best) { best = v; at = off; } }
      if (best > here * 1.6) { firstBeat = ((firstBeat + at) % beatLen + beatLen) % beatLen; settle(); } }

    const nBeats = Math.floor((duration - firstBeat) / beatLen) + 1;
    const beatFrame = (k) => Math.round((firstBeat + k * beatLen - latency) * fps);

    // Griglia dinamica (brani suonati dal vivo, tempo che respira): si segue il beat battuta per battuta.
    // Se la griglia fissa basta (produzioni a click, quasi tutta la musica da club) non si salva niente.
    let beatTimes = null;
    { const off = new Float32Array(nBeats), wb = 2 * Math.PI / beatLen, W = 4 * beatLen;
      // fase locale del kick su 8 beat attorno a ogni beat (trasformata alla frequenza del beat), poi continuità
      let prev = 0; const mag = new Float32Array(nBeats), ph = new Float32Array(nBeats);
      for (let k = 0; k < nBeats; k++) {
        const g = firstBeat + k * beatLen; let re = 0, im = 0;
        const f0 = Math.max(0, Math.floor((g - W - latency) * fps)), f1 = Math.min(nFrames - 1, Math.ceil((g + W - latency) * fps));
        for (let f = f0; f <= f1; f++) { const v = olo[f] * 3 + oc[f] * 0.3; if (!v) continue; const x = f / fps + latency - g, h = 0.5 + 0.5 * Math.cos(Math.PI * x / W); re += v * h * Math.cos(wb * x); im += v * h * Math.sin(wb * x); }
        mag[k] = Math.hypot(re, im); ph[k] = (re || im) ? Math.atan2(im, re) / wb : 0;
      }
      // dove il kick manca (intro, break) la fase non vale: si tiene l'ultima buona
      const srt = Array.from(mag).sort((a, b) => a - b), mMed = srt[srt.length >> 1] || 0;
      const ok = new Uint8Array(nBeats);
      for (let k = 0; k < nBeats; k++) {
        ok[k] = mag[k] > mMed * 0.6 ? 1 : 0;
        let d = ok[k] ? ph[k] : prev;
        while (d - prev > beatLen / 2) d -= beatLen; while (d - prev < -beatLen / 2) d += beatLen;
        d = Math.max(-2 * beatLen, Math.min(2 * beatLen, d));
        off[k] = d; if (ok[k]) prev = d;
      }
      // dove manca il kick: interpolazione fra i tratti buoni, ai bordi si prosegue col tempo locale (pendenza)
      const good = []; for (let k = 0; k < nBeats; k++) if (ok[k]) good.push(k);
      if (good.length > 16) {
        const slope = (i0, i1) => (off[good[i1]] - off[good[i0]]) / Math.max(1, good[i1] - good[i0]);
        const sA = slope(0, Math.min(good.length - 1, 15)), sB = slope(Math.max(0, good.length - 16), good.length - 1);
        let gi = 0;
        for (let k = 0; k < nBeats; k++) {
          if (ok[k]) continue;
          while (gi < good.length && good[gi] < k) gi++;
          if (gi === 0) off[k] = off[good[0]] - sA * (good[0] - k);
          else if (gi >= good.length) off[k] = off[good[good.length - 1]] + sB * (k - good[good.length - 1]);
          else { const a = good[gi - 1], b = good[gi]; off[k] = off[a] + (off[b] - off[a]) * (k - a) / (b - a); }
          off[k] = Math.max(-2 * beatLen, Math.min(2 * beatLen, off[k]));
        }
        // senza kick restano hi-hat e accordi: la fase a mezzo beat (2x) dice dove sono i colpi a meno di mezzo
        // beat; si sceglie il candidato più vicino alla stima (così l'intro e il break seguono il tempo vero)
        // ordine di visita: dal lato dove c'è un tratto buono (l'intro si percorre all'indietro dal primo kick)
        const first = good[0], g2 = [];
        for (let k = first - 1; k >= 0; k--) g2.push(k);
        for (let k = first + 1; k < nBeats; k++) if (!ok[k]) g2.push(k);
        const fix = new Uint8Array(nBeats); let last = -1;
        for (const k of g2) {
          const nb = k < first ? k + 1 : k - 1, chain = nb === last && (ok[nb] || fix[nb]);
          const pred = chain || ok[nb] ? off[nb] : off[k];
          const g = firstBeat + k * beatLen; let re = 0, im = 0, en = 0;
          const f0 = Math.max(0, Math.floor((g - W - latency) * fps)), f1 = Math.min(nFrames - 1, Math.ceil((g + W - latency) * fps));
          for (let f = f0; f <= f1; f++) { const v = oc[f]; if (!v) continue; const x = f / fps + latency - g, h = 0.5 + 0.5 * Math.cos(Math.PI * x / W); re += v * h * Math.cos(2 * wb * x); im += v * h * Math.sin(2 * wb * x); en += v * h; }
          if (en > 0 && Math.hypot(re, im) > 0.15 * en) {
            let d = Math.atan2(im, re) / (2 * wb); const hb = beatLen / 2;
            while (d - pred > hb / 2) d -= hb; while (d - pred < -hb / 2) d += hb;
            fix[k] = 1; off[k] = Math.max(-2 * beatLen, Math.min(2 * beatLen, d));
          } else off[k] = pred;
          last = k;
        }
      }
      // mediana su 9 beat: toglie i colpi fuori posto (fill, rullate)
      const sm = new Float32Array(nBeats), win = [];
      for (let k = 0; k < nBeats; k++) { win.length = 0; for (let j = Math.max(0, k - 4); j <= Math.min(nBeats - 1, k + 4); j++) win.push(off[j]); win.sort((a, b) => a - b); sm[k] = win[win.length >> 1]; }
      // brano a click o dal vivo? Si guarda quanto varia la fase dove il kick è chiaro (una costante non conta:
      // è solo lo scarto fisso del rivelatore)
      const vk = []; for (let k = 0; k < nBeats; k++) if (ok[k]) vk.push(sm[k]); vk.sort((a, b) => a - b);
      const spread = vk.length > 32 ? vk[Math.floor(vk.length * 0.95)] - vk[Math.floor(vk.length * 0.05)] : 0;
      // la griglia dinamica si tiene solo se mette i beat sui colpi molto meglio di quella fissa
      const hit = (t) => { const f = Math.round((t - latency) * fps); return f >= 1 && f < nFrames - 1 ? Math.max(oc[f], oc[f - 1], oc[f + 1]) : 0; };
      let sF = 0, sD = 0; for (let k = 0; k < nBeats; k++) { const g = firstBeat + k * beatLen; sF += hit(g); sD += hit(g + sm[k]); }
      if (opts.dbgSpread) opts.dbgSpread(spread, sD / (sF || 1));
      if (spread > 0.045 && sD > sF * 1.2) { beatTimes = new Float32Array(nBeats); for (let k = 0; k < nBeats; k++) beatTimes[k] = firstBeat + k * beatLen + sm[k];
        for (let k = 1; k < nBeats; k++) if (beatTimes[k] <= beatTimes[k - 1] + beatLen * 0.5) beatTimes[k] = beatTimes[k - 1] + beatLen * 0.5; }
    }

    // feature per beat (media delle bande log)
    const bf = new Float32Array(nBeats * NB), bEnergy = new Float32Array(nBeats), bLow = new Float32Array(nBeats);
    for (let k = 0; k < nBeats; k++) {
      const f0 = Math.max(0, beatFrame(k)), f1 = Math.min(nFrames, beatFrame(k + 1));
      let cnt = 0, e = 0, lo = 0;
      for (let f = f0; f < f1; f++) { for (let b = 0; b < NB; b++) bf[k * NB + b] += feat[f * NB + b]; e += rms[f]; lo += wLow[f]; cnt++; }
      if (cnt) { for (let b = 0; b < NB; b++) bf[k * NB + b] /= cnt; bEnergy[k] = e / cnt; bLow[k] = lo / cnt; }
    }
    function novelty(k, W) {
      if (k - W < 0 || k + W > nBeats) return 0;
      let d = 0;
      for (let b = 0; b < NB; b++) {
        let a = 0, c = 0;
        for (let j = k - W; j < k; j++) a += bf[j * NB + b];
        for (let j = k; j < k + W; j++) c += bf[j * NB + b];
        d += Math.abs(c - a) / W;
      }
      return d;
    }
    const nov4 = new Float32Array(nBeats), nov16 = new Float32Array(nBeats);
    for (let k = 0; k < nBeats; k++) { nov4[k] = novelty(k, 4); nov16[k] = novelty(k, 16); }

    // Downbeat (posizione nella battuta): cambi di accordo (novità a 1 e 2 beat), novità a 4 beat e kick/808.
    // Nella trap il kick è irregolare: pesano di più i cambi armonici e l'attacco dell'808 sull'uno.
    const nov1 = new Float32Array(nBeats), nov2 = new Float32Array(nBeats);
    for (let k = 0; k < nBeats; k++) { nov1[k] = novelty(k, 1); nov2[k] = novelty(k, 2); }
    const nrm = (arr) => { let m = 0, c = 0; for (let k = 0; k < nBeats; k++) { m += arr[k]; c++; } m = c ? m / c : 1; return m > 0 ? m : 1; };
    const m1 = nrm(nov1), m2 = nrm(nov2), m4 = nrm(nov4);
    let lowM = 0; for (let k = 0; k < nBeats; k++) { const fi = beatFrame(k); lowM += (fi >= 0 && fi < nFrames ? onsetLow[fi] : 0); } lowM = lowM / Math.max(1, nBeats) || 1;
    const barScore = new Float32Array(4);
    for (let b = 0; b < 4; b++) {
      let s = 0, cnt = 0;
      for (let k = b; k < nBeats; k += 4) {
        const fi = beatFrame(k);
        s += nov1[k] / m1 + nov2[k] / m2 + nov4[k] / m4 + 0.5 * (fi >= 0 && fi < nFrames ? onsetLow[fi] : 0) / lowM; cnt++;
      }
      barScore[b] = s / Math.max(1, cnt);
    }
    // I brani pubblicati cominciano quasi sempre sull'1: a punteggi vicini (entro il 20%) vince il primo beat del file.
    // Su 56 brani veri confrontati con Engine e rekordbox l'1 giusto passa da 44 a 53.
    barScore[0] *= 1.2;
    let bar = 0; for (let b = 1; b < 4; b++) if (barScore[b] > barScore[bar]) bar = b;
    // Prova più forte di tutte: quando i bassi rientrano dopo almeno 2 battute quasi mute (fine intro, fine break) cadono sull'1.
    // Se i rientri sono d'accordo fra loro (almeno due, e 2/3 dei voti) decidono loro.
    { const srt = Float32Array.from(bLow).sort(), hi = srt[Math.floor(nBeats * 0.75)] || 1, v = [0, 0, 0, 0];
      for (let k = 8; k + 16 < nBeats; k++) {
        if (bLow[k] < 0.5 * hi) continue;
        let bef = 0, aft = 0; for (let j = 1; j <= 8; j++) bef = Math.max(bef, bLow[k - j]); for (let j = 0; j < 16; j++) aft += bLow[k + j] / 16;
        if (bef < 0.3 * hi && aft > 0.45 * hi) v[k % 4]++;
      }
      const t = v[0] + v[1] + v[2] + v[3], b = v.indexOf(Math.max(...v)); if (opts.dbgBar) opts.dbgBar(bar, v, barScore);
      if (v[b] >= 2 && v[b] >= t * 0.66) bar = b; }
    // Inizio frase: le sezioni cambiano ogni 16 o 32 beat. Si cerca prima l'allineamento a 16 con la novità
    // stretta (picchi netti ai confini), poi fra le due metà di 32 quella con il cambio più forte.
    // cambio di sezione: salto di bassi/energia fra le 8 battute prima e dopo (ingresso o uscita del basso, break)
    const secCh = new Float32Array(nBeats);
    { const pl = new Float64Array(nBeats + 1), pe = new Float64Array(nBeats + 1);
      for (let k = 0; k < nBeats; k++) { pl[k + 1] = pl[k] + bLow[k]; pe[k + 1] = pe[k] + bEnergy[k]; }
      let ml = pl[nBeats] / Math.max(1, nBeats) || 1, me = pe[nBeats] / Math.max(1, nBeats) || 1;
      for (let k = 8; k + 8 <= nBeats; k++)
        secCh[k] = Math.abs(pl[k + 8] - 2 * pl[k] + pl[k - 8]) / 8 / ml + Math.abs(pe[k + 8] - 2 * pe[k] + pe[k - 8]) / 8 / me; }
    const m16 = nrm(nov16), mS = nrm(secCh);
    // si contano solo i picchi (confini veri), non la media su tutte le battute: le rampe attorno a un confine
    // finirebbero sulla battuta sbagliata
    const X = new Float32Array(nBeats); let mX = 0;
    for (let k = 0; k < nBeats; k++) { X[k] = nov16[k] / m16 + secCh[k] / mS; mX += X[k]; } mX /= Math.max(1, nBeats);
    const pScore = new Float64Array(16);
    for (let k = 3; k + 3 < nBeats; k++) {
      let pk = true; for (let j = -3; j <= 3; j++) if (j && X[k + j] > X[k]) { pk = false; break; }
      if (pk && X[k] > mX) { const bk = bar + Math.round((k - bar) / 4) * 4; pScore[((bk % 16) + 16) % 16] += X[k] - mX; }
    }
    let p16 = bar, phBest = -1;
    for (let p = bar; p < 16; p += 4) {
      if (pScore[p] > phBest) { phBest = pScore[p]; p16 = p; }
    }
    let phrase = p16;
    { let a = 0, b = 0; for (let k = p16; k < nBeats; k += 32) a += nov16[k]; for (let k = p16 + 16; k < nBeats; k += 32) b += nov16[k];
      if (b > a * 1.15) phrase = p16 + 16; }

    // energia per frase e punti di mix
    let maxE = 0; for (let k = 0; k < nBeats; k++) maxE = Math.max(maxE, bEnergy[k]);
    const silence = maxE * 0.03;
    let firstSound = 0; while (firstSound < nBeats - 1 && bEnergy[firstSound] < silence) firstSound++;
    let lastSound = nBeats - 1; while (lastSound > 0 && bEnergy[lastSound] < silence) lastSound--;
    const phrases = [];
    for (let s = phrase - 32 * Math.floor(phrase / 32); s < nBeats; s += 32) {
      if (s < 0) continue;
      let e = 0, lo = 0, cnt = 0;
      for (let k = s; k < Math.min(nBeats, s + 32); k++) { e += bEnergy[k]; lo += bLow[k]; cnt++; }
      phrases.push({ beat: s, energy: cnt ? e / cnt : 0, low: cnt ? lo / cnt : 0 });
    }
    let pMax = 0, lMax = 0; phrases.forEach(p => { pMax = Math.max(pMax, p.energy); lMax = Math.max(lMax, p.low); });
    phrases.forEach(p => { p.rel = pMax ? p.energy / pMax : 0; p.lowRel = lMax ? p.low / lMax : 0; p.full = p.rel >= 0.8 && p.lowRel >= 0.7; });
    // intro: primo blocco "pieno" (energia >= 80% del massimo)
    let introEnd = phrase;
    for (const p of phrases) { if (p.full) { introEnd = p.beat; break; } }
    // outro: ultima zona dopo l'ultimo blocco pieno
    let outroStart = phrases.length ? phrases[phrases.length - 1].beat : lastSound;
    for (let i = phrases.length - 1; i >= 0; i--) { if (phrases[i].full) { outroStart = i + 1 < phrases.length ? phrases[i + 1].beat : phrases[i].beat; break; } }
    // primo downbeat con suono = punto di ingresso
    let mixIn = bar; while (mixIn + 4 < nBeats && mixIn < firstSound - 1) mixIn += 4;
    if (mixIn > firstSound) mixIn = Math.max(bar, mixIn - 4);

    // waveform a 100 fps in 3 bande, normalizzata (percentile 99)
    function norm8(a) {
      const s = Float32Array.from(a).sort(); const p = s[Math.floor(s.length * 0.995)] || 1;
      const out = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) out[i] = Math.min(255, Math.round(255 * a[i] / p)); return out;
    }
    // energia 1-10 (volume medio + densità di attacchi)
    let loud = 0, cntL = 0; for (let f = 0; f < nFrames; f++) { if (rms[f] > silence) { loud += rms[f]; cntL++; } }
    loud = cntL ? loud / cntL : 0;
    const loudDb = 20 * Math.log10(loud + 1e-9);
    let dens = 0; for (let f = 0; f < nFrames; f++) dens += o[f]; dens /= nFrames;
    const energy = Math.max(1, Math.min(10, Math.round((loudDb + 30) / 3 + dens / 6)));

    const key = detectKey(y, sr);

    return {
      version: 8, kick: 1, duration, bpm, beatLen, firstBeat, nBeats, barOffset: bar, phraseOffset: phrase, beatTimes,
      tempoConfidence, key, energy, loudDb,
      introEnd, outroStart, mixIn, firstSoundBeat: firstSound, lastSoundBeat: lastSound,
      lowBeats: (function () { const srt = Float32Array.from(bLow).sort(); const ref = srt[Math.floor(srt.length * 0.9)] || 1; const o8 = new Uint8Array(nBeats); for (let k = 0; k < nBeats; k++) o8[k] = Math.min(255, Math.round(200 * bLow[k] / ref)); return o8; })(),
      phrases: phrases.map(p => ({ beat: p.beat, rel: +p.rel.toFixed(3), low: +p.lowRel.toFixed(3) })),
      wave: { fps, low: norm8(wLow), mid: norm8(wMid), high: norm8(wHigh) }
    };
  }

  // canali sommati in uno solo. Scrive sul primo per non tenere un'altra copia del brano in memoria: chi chiama passa copie sue
  function mono(ch) { const x = ch[0]; for (let c = 1; c < ch.length; c++) { const d = ch[c]; for (let i = 0; i < x.length; i++) x[i] += d[i]; } if (ch.length > 1) for (let i = 0; i < x.length; i++) x[i] /= ch.length; return x; }

  return { analyze, mono, detectKey, camelotOf, keyName, NOTE, fft, decimate };
})();

if (typeof module !== 'undefined') module.exports = DJAnalysis;
if (typeof self !== 'undefined' && typeof window === 'undefined' && typeof module === 'undefined') {
  self.onmessage = function (e) {
    const { id, ch, sr, opts } = e.data;
    try {
      const r = DJAnalysis.analyze(DJAnalysis.mono(ch), sr, opts);
      self.postMessage({ id, result: r }, [r.wave.low.buffer, r.wave.mid.buffer, r.wave.high.buffer]);
    } catch (err) { self.postMessage({ id, error: String(err && err.stack || err) }); }
  };
}
