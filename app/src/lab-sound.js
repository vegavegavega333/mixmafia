// Ascolto di Effect Lab: lo switch calcolato per intero ogni volta che cambia un parametro, fuori dal tempo reale (OfflineAudioContext), così non tocca i deck.
// Suona su due brani di prova creati qui, oppure sui due brani caricati nei deck (real). Le curve sono quelle di Lab, le stesse che usano i deck.
// Il risultato ha quattro canali (vecchio sx/dx, nuovo sx/dx): si sommano per ascoltare, si tengono divisi per disegnare le onde.
const LabSound = {
  SR: 44100, PRE: 8, POST: 8, BPM: 100, src: null, demo: null,
  // ---------- i due brani: 16 beat che girano ----------
  // conti puri, senza audio: girano in un processo a parte (wave), sennò all'apertura fermavano la schermata per più di un secondo
  wave(which, bpm) {
    const SR = this.SR, b = 60 / bpm, N = Math.round(16 * b * SR), mk = () => [new Float32Array(N), new Float32Array(N)], inst = mk(), voc = mk(), top = mk();
    let s = which === 'a' ? 11 : 29; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, hz = (m) => 440 * 2 ** ((m - 69) / 12);
    const put = (T, beat, dur, f, g = 1, pan = 0) => { const o = Math.round(beat * b * SR), n = Math.round(dur * SR), l = g * Math.sqrt((1 - pan) / 2) * 1.41, r = g * Math.sqrt((1 + pan) / 2) * 1.41; for (let i = 0; i < n; i++) { const v = f(i / SR, i / n), k = (o + i) % N; T[0][k] += v * l; T[1][k] += v * r; } };
    const kick = (T, t, g = 0.85) => put(T, t, 0.32, (x) => Math.sin(6.283 * (46 * x + 6.5 * (1 - Math.exp(-x * 34)))) * Math.exp(-x * 9) + (x < 0.004 ? 0.35 * (rnd() - 0.5) : 0), g);
    const snare = (T, t, g = 0.4) => { let y = 0; put(T, t, 0.2, (x) => { const n = rnd() * 2 - 1; y += 0.55 * (n - y); return (n - y * 0.4) * Math.exp(-x * 22) + 0.6 * Math.sin(6.283 * 190 * x) * Math.exp(-x * 30); }, g); };
    const hat = (T, t, g = 0.13, d = 60, pan = 0.25) => { let p = 0; put(T, t, 0.12, (x) => { const n = rnd() * 2 - 1, v = n - p; p = n; return v * Math.exp(-x * d); }, g, pan); };
    const bass = (T, t, len, m, g = 0.5) => put(T, t, len * b, (x, q) => Math.tanh(1.8 * Math.sin(6.283 * hz(m) * x)) * Math.min(1, x * 200) * Math.min(1, (1 - q) * 12) * (0.55 + 0.45 * Math.exp(-x * 3)), g);
    const pluck = (T, t, m, g = 0.16, pan = 0, d = 5) => { const f = hz(m); put(T, t, 0.7, (x) => { let v = 0; for (let h = 1; h < 9; h++) v += Math.sin(6.283 * f * h * x) / h * Math.exp(-x * d * (0.6 + h * 0.5)); return v * Math.min(1, x * 400); }, g, pan); };
    const pad = (T, t, len, ms, g = 0.05) => ms.forEach((m, j) => { const f = hz(m); put(T, t, len * b, (x, q) => { let v = 0; for (let h = 1; h < 6; h++) v += (Math.sin(6.283 * f * h * x) + Math.sin(6.283 * f * h * 1.004 * x + j)) / h; return v * Math.min(1, q * 14) * Math.min(1, (1 - q) * 14); }, g, (j - 1) * 0.5); });
    // una voce finta: armoniche pesate da due formanti
    const sing = (t, len, m, vow, g = 0.2) => { const f = hz(m), F = { a: [760, 1250], e: [480, 1900], o: [470, 860], i: [310, 2250] }[vow], W = []; for (let h = 1; h * f < 4200; h++) W.push((Math.exp(-(((h * f - F[0]) / 170) ** 2)) + 0.55 * Math.exp(-(((h * f - F[1]) / 230) ** 2)) + 0.05) / Math.sqrt(h)); let ph = 0; put(voc, t, len * b, (x, q) => { ph += 6.283 * f * (1 + 0.007 * Math.sin(x * 34) * Math.min(1, x * 5)) / SR; let v = 0; for (let h = 0; h < W.length; h++) v += W[h] * Math.sin(ph * (h + 1)); return v * Math.min(1, x * 45) * Math.min(1, (1 - q) * 7); }, g); };
    if (which === 'a') { // scuro, dembow, la minore
      for (let k = 0; k < 16; k++) { kick(inst, k); snare(inst, k + 0.75, 0.3); if (k % 2) snare(inst, k + 0.5, 0.42); hat(inst, k + 0.25, 0.09); hat(inst, k + 0.5, 0.12, 40, -0.3); }
      [33, 29, 31, 28].forEach((m, q) => { bass(inst, q * 4, 1.4, m); bass(inst, q * 4 + 1.5, 1, m); bass(inst, q * 4 + 2.75, 1.1, m + (q % 2 ? 12 : 7), 0.4); pad(inst, q * 4, 4, [m + 24, m + 27 + (q === 1 || q === 2 ? 1 : 0), m + 31], 0.035); });
      [69, 72, 76, 72, 69, 71, 72, 64].forEach((m, q) => { pluck(inst, q * 2 + 0.5, m, 0.17, -0.4); pluck(inst, q * 2 + 1.25, m - 5, 0.13, 0.4); });
      [[0, .7, 69, 'e'], [.75, .5, 69, 'a'], [1.5, .9, 72, 'o'], [2.75, 1, 71, 'a'], [4, .7, 69, 'e'], [4.75, .5, 67, 'i'], [5.5, 1.6, 64, 'a'], [8, .7, 72, 'e'], [8.75, .5, 72, 'a'], [9.5, .9, 74, 'o'], [10.75, 1, 72, 'a'], [12, .6, 71, 'i'], [12.75, .6, 69, 'a'], [13.5, 1.9, 69, 'o']].forEach((q) => sing(...q));
    } else { // luminoso, più aperto; top = quello che arriva solo dal drop
      for (let k = 0; k < 16; k++) { kick(inst, k, 0.95); hat(inst, k + 0.5, 0.17, 26); hat(inst, k + 0.25, 0.07, 70, -0.4); hat(inst, k + 0.75, 0.09, 70, 0.4); if (k % 2) snare(top, k, 0.5); snare(top, k + 0.75, 0.18); }
      [33, 36, 31, 29].forEach((m, q) => { for (const t of [0, 0.75, 1.5, 2.5, 3.25]) bass(inst, q * 4 + t, 0.62, m + (t === 2.5 ? 12 : 0), 0.52); pad(inst, q * 4, 4, [m + 36, m + 40 - (q === 0 ? 1 : 0), m + 43], 0.045); });
      const r = [81, 84, 88, 84, 79, 84, 86, 84]; for (let k = 0; k < 32; k++) pluck(inst, k / 2, r[k % 8] - (k % 16 > 11 ? 2 : 0), 0.15, k % 2 ? 0.55 : -0.55, 7);
      [[0, 76], [.75, 76], [1.5, 79], [2.5, 76], [3.25, 74], [4, 72], [5.5, 74], [8, 76], [8.75, 76], [9.5, 81], [10.5, 79], [11.25, 76], [12, 74], [13.5, 72]].forEach(([t, m]) => { pluck(top, t, m, 0.2, 0, 3); pluck(top, t, m + 12, 0.1, 0.2, 4); });
      [[0, 1.3, 76, 'a'], [2, .8, 74, 'o'], [3, .9, 72, 'e'], [8, 1.3, 79, 'a'], [10, .8, 76, 'o'], [11, .9, 74, 'e']].forEach((q) => sing(...q, 0.13));
    }
    const all = [0, 1].map((c) => inst[c].map((v, i) => v + voc[c][i]));
    return { inst, voc, top, all, rev: all.map((x) => x.slice().reverse()) };
  },
  // un conto lungo in un processo a parte: k = quale (wave, blend), a = i suoi dati. Se il processo non parte si fa qui
  job(k, ...a) {
    return new Promise((ok) => {
      const here = () => ok(this[k](...a)); let w, url; const end = () => { w.terminate(); URL.revokeObjectURL(url); };
      try {
        url = URL.createObjectURL(new Blob([`const S = { SR: ${this.SR}, ${this[k]} }; onmessage = (e) => { const r = S.${k}(...e.data); postMessage(r, Object.values(r).flat().map((x) => x.buffer)); };`], { type: 'text/javascript' }));
        w = new Worker(url); w.onmessage = (e) => { end(); ok(e.data); }; w.onerror = (e) => { e.preventDefault(); end(); here(); }; w.postMessage(a);
      } catch (e) { here(); }
    });
  },
  // i quattro canali sommati per ascoltare, e quanto è forte ogni brano cinquanta volte al secondo per disegnare le onde
  blend(D, W, total) {
    const n = D[0].length, mix = [0, 1].map((q) => { const o = new Float32Array(n), x = D[q], y = D[q + 2]; for (let i = 0; i < n; i++) o[i] = Math.tanh(0.62 * (x[i] + y[i])); return o; }), h = this.SR / W;
    const env = [0, 1].map((q) => { const e = new Float32Array(Math.ceil(total * W)), x = D[q * 2]; for (let i = 0; i < e.length; i++) { let v = 0; for (let j = Math.floor(i * h), z = Math.min(n, j + h); j < z; j += 3) v += x[j] * x[j]; e[i] = Math.sqrt(v * 3 / h); } return e; });
    return { mix, env };
  },
  async song(which, bpm) {
    const T = await this.job('wave', which, bpm), o = { bpm };
    for (const k in T) { const u = (o[k] = new AudioBuffer({ length: T[k][0].length, numberOfChannels: 2, sampleRate: this.SR })); u.copyToChannel(T[k][0], 0); u.copyToChannel(T[k][1], 1); await new Promise((r) => setTimeout(r)); }
    return o;
  },
  ir() { if (this._ir) return this._ir; const n = Math.round(2.6 * this.SR), u = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: this.SR }); for (let c = 0; c < 2; c++) { const d = u.getChannelData(c); let y = 0; for (let i = 0; i < n; i++) { const x = i / this.SR; y += (0.75 - 0.6 * i / n) * (Math.random() * 2 - 1 - y); d[i] = y * Math.exp(-x * 2.4) * Math.min(1, x * 90) * 0.09; } } return (this._ir = u); },
  // i brani di prova. Liberati alla chiusura: pesano una trentina di MB
  async load() { if (!this.demo) { const [a, b] = await Promise.all(['a', 'b'].map((k) => this.song(k, this.BPM))); this.demo = { a, b, bpm: this.BPM }; } return (this.src = this.demo); },
  // i due brani dei deck: del vecchio 16 beat presi dal ritornello o dalla parte più piena, del nuovo i 16 prima del drop e i 16 dopo. Tutto al tempo del nuovo.
  // A BPM lontani qui la nota del vecchio si alza o si abbassa un po': sui deck viene corretta
  async real(A, B) {
    const bpm = B.a.bpm, u = B.a.beatLen, r = bestTempoRatio(B.a.bpm, A.a.bpm).r, drop = Automix.dropOf(B.a), len = Math.round(16 * u * this.SR);
    const cut = async (d, beat, rate, voice) => { const c = new OfflineAudioContext(2, len, this.SR), s = c.createBufferSource(), B4 = d.buffer, n = Math.ceil(16 * u * rate * B4.sampleRate) + 8, o = Math.max(0, Math.round(d.posOfBeat(beat) * B4.sampleRate)), x = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: B4.sampleRate }); for (const k of [0, 1]) { const q = B4.getChannelData(k).slice(o, o + n); if (voice) { const v = B4.getChannelData(2 + k); for (let i = 0; i < q.length; i++) q[i] = voice === 'only' ? v[o + i] || 0 : q[i] - (v[o + i] || 0); } x.copyToChannel(q, k); } s.buffer = x; s.playbackRate.value = rate; s.connect(c.destination); s.start(); return c.startRendering(); };
    const P = (A.a.phrases || []).filter((q) => q.beat >= 32 && q.beat + 24 < A.a.lastSoundBeat).sort((x, y) => y.rel - x.rel)[0], m = P ? P.beat : Math.max(0, Math.min(A.a.barOffset + 64, A.a.barOffset + Math.floor((A.a.lastSoundBeat - A.a.barOffset - 24) / 16) * 16)), v = Stems.ready(A), all = await cut(A, m, r);
    const inst = v ? await cut(A, m, r, 'off') : all, voc = v ? await cut(A, m, r, 'only') : null, pre = await cut(B, Math.max(0, drop - 16), 1), post = await cut(B, drop, 1), rev = new AudioBuffer({ length: len, numberOfChannels: 2, sampleRate: this.SR }); for (const k of [0, 1]) rev.copyToChannel(all.getChannelData(k).slice().reverse(), k);
    return (this.src = { a: { all, inst, voc, rev }, b: { pre, post }, bpm });
  },
  free() { this.src = this.demo = null; },
  async render(S) {
    const { SR, PRE, POST } = this, { a, b } = this.src, u = 60 / this.src.bpm, L = S.len, F = Lab.F(L), fs = L - F, E = Lab.end(S);
    const t0 = PRE * u, tB = (k) => t0 + Math.max(0, k) * u, total = tB(L + POST), c = new OfflineAudioContext(4, Math.ceil(total * SR), SR);
    const G = (v = 1) => { const g = c.createGain(); g.gain.value = v; return g; }, bi = (type, fr, q = 0.7, g = 0) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = fr; n.Q.value = q; n.gain.value = g; return n; }, chain = (...x) => { x.reduce((p, q) => (p.connect(q), q)); return x[x.length - 1]; };
    const mg = c.createChannelMerger(4); mg.connect(c.destination); const out = (o) => { const n = G(), sp = c.createChannelSplitter(2); n.channelCount = 2; n.channelCountMode = 'explicit'; n.connect(sp); sp.connect(mg, 0, o); sp.connect(mg, 1, o + 1); return n; }, outA = out(0), outB = out(2);
    const lin = (p, v0, k0, v1, k1) => { p.setValueAtTime(v0, tB(k0)); p.linearRampToValueAtTime(v1, Math.max(tB(k0) + 0.002, tB(k1))); }, exp = (p, v0, k0, v1, k1) => { p.setValueAtTime(v0, tB(k0)); p.exponentialRampToValueAtTime(v1, Math.max(tB(k0) + 0.002, tB(k1))); };
    // equalizzatore a tre fasce: ognuna passa di mano nel suo punto. I bassi di scatto, sull'1 di una battuta
    const eq = (old) => { const lo = bi('lowshelf', 190, 0.7), lo2 = bi('lowshelf', 120, 0.7), mi = bi('peaking', 1000, 0.45), hi = bi('highshelf', 3600, 0.7), kL = Math.round(S.low * L / 4) * 4, kM = S.mid * L, kH = S.hi * L;
      const mv = (p, k, deep, w) => { const x = Math.min(k, L), v0 = old ? 0 : -deep, v1 = old ? -deep : 0; p.value = v0; p.setValueAtTime(v0, 0); if (x - w <= 0) p.setValueAtTime(v1, tB(0)); else { p.setValueAtTime(v0, tB(x - w)); p.linearRampToValueAtTime(v1, tB(x)); } };
      mv(lo.gain, kL, 26, 0.04); mv(lo2.gain, kL, 22, 0.04); mv(mi.gain, kM, 13, 2); mv(hi.gain, kH, 18, 2); chain(lo, lo2, mi, hi); return [lo, hi]; };
    // ---------- il nuovo: entra dall'intro, sul drop è intero ----------
    const [bi0, bi1] = eq(false), bIn = G(0), bOut = G(1); chain(bi1, bIn, bOut, outB); const up = Math.min(8, Math.max(2, L / 4)); lin(bIn.gain, 0, 0, 0.92, up); lin(bIn.gain, 0.92, L - 0.05, 1, L);
    if (S.fin === 'gap') { lin(bOut.gain, 1, L - 1.03, 0, L - 1); bOut.gain.setValueAtTime(0, tB(L) - 0.006); bOut.gain.linearRampToValueAtTime(1, tB(L)); }
    const play = (buf, dest, t, off, dur, rate = 1) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.connect(dest); s.start(Math.max(0, t), ((off % buf.duration) + buf.duration) % buf.duration); if (dur) s.stop(t + dur); return s; };
    if (b.post) { play(b.pre, bi0, tB(0), 0, L * u); play(b.post, outB, tB(L), 0); } else { play(b.inst, bi0, tB(0), 0); play(b.top, outB, tB(L), 0); play(b.voc, outB, tB(L), 0); }
    if (!b.post) { const n = Math.round(1.6 * SR), cr = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: SR }), d = cr.getChannelData(0); let p = 0; for (let i = 0; i < n; i++) { const x = Math.random() * 2 - 1; d[i] = (x - p) * Math.exp(-i / SR * 3.6) * 0.16; p = x; } const s = c.createBufferSource(); s.buffer = cr; s.connect(outB); s.start(tB(L)); }
    // ---------- il vecchio ----------
    const inp = G(), [ai0, ai1] = eq(true), hp = bi('highpass', 10, 0.8), gate = G(1), lv = G(1), dry = G(1), tail = G(1), send = { echo: G(0), reverb: G(0) };
    chain(inp, ai0); chain(ai1, hp, gate); gate.connect(lv); lv.connect(dry); dry.connect(outA); gate.connect(send.echo); gate.connect(send.reverb);
    const cv = new Float32Array(256); for (let i = 0; i < 256; i++) cv[i] = Lab.level(S, i / 255 * L); cv[255] = 0; lv.gain.setValueAtTime(1, 0); lv.gain.setValueCurveAtTime(cv, tB(0) + 0.001, L * u - 0.004);
    const time = S.main === 'echo' ? [1, 0.75, 0.5, 0.25][S.rate] : 0.75, dl = c.createDelay(4), fb = G(S.main === 'echo' ? 0.62 : 0.52), eh = bi('highpass', 240), el = bi('lowpass', 5200); dl.delayTime.value = time * u; chain(send.echo, dl, eh, el, tail); chain(el, fb, dl);
    const room = c.createConvolver(); room.buffer = this.ir(); chain(send.reverb, bi('highpass', 220), room, G(1.5), tail); tail.connect(outA);
    // la coda si chiude sul drop; col finale "Coda" continua per una battuta, senza bassi e sempre più piano
    if (S.fin === 'tail') { lin(tail.gain, 1, L - 0.1, 0.55, L); lin(tail.gain, 0.55, L + 0.02, 0, L + 5); } else if (S.fin === 'gap') { lin(tail.gain, 1, L - 1.02, 0.5, L - 0.95); lin(tail.gain, 0.5, L - 0.9, 0, L - 0.03); } else lin(tail.gain, 1, L - 0.5, 0, L - 0.02);
    const wet = (n, v, k0 = fs) => { const g = send[n].gain; g.setValueAtTime(0, 0); lin(g, 0, Math.max(0, k0 - 1), v, k0 + F * 0.5); lin(g, v, E - 0.1, 0, E); }, S2 = S.sec === S.main ? 'none' : S.sec;
    if (S2 === 'echo' || S2 === 'reverb') wet(S2, S.amt * (S2 === 'echo' ? 0.85 : 1.1));
    let top = 10; const sweep = (to, q) => { hp.Q.value = q; hp.frequency.setValueAtTime(10, 0); exp(hp.frequency, 20, Math.max(0, fs - 0.5), to, E); top = to; };
    if (S2 === 'filter' && S.main !== 'filter') sweep(200 + 3200 * S.amt ** 2, 1.5 + 2 * S.amt);
    if (S2 === 'gate') for (let k = fs; k < E; k += 0.25) { const on = Math.round(k * 4) % 4 !== 3; gate.gain.setValueAtTime(1, tB(k)); gate.gain.setTargetAtTime(1 - S.amt * (on ? 0.92 : 1), tB(k + 0.12), 0.006); gate.gain.setTargetAtTime(1, tB(k + 0.245), 0.002); }
    // prima dello switch suona solo il vecchio
    play(a.all, inp, 0, 0, t0 + 0.004);
    const wrap = (k) => (k + PRE) * u, piece = (buf, k, off, len, g = 1, rate = 1) => { const e = G(0), t = tB(k), d = len * u; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.004); e.gain.setValueAtTime(g, t + Math.max(0.005, d - 0.006)); e.gain.linearRampToValueAtTime(0, t + d); e.connect(inp); return play(buf, e, t, off, d + 0.01, rate); };
    const body = (k0, k1, buf = a.all, g = 1) => { if (k1 > k0) piece(buf, k0, wrap(k0), k1 - k0, g); };
    const m = S.main === 'voice' && !a.voc ? 'loop' : S.main, dur = Math.min([4, 3, 2, 1][S.rate], F);
    if (m === 'loop' || m === 'roll') { body(0, fs); for (const [k, l] of Lab.seq(S)) if (k < E) piece(a.all, k, wrap(fs), Math.min(l, E - k)); if (S2 !== 'filter') sweep(m === 'roll' ? 900 : 380, 0.8); }
    else if (m === 'voice') { body(0, fs); for (const [k, l] of Lab.seq(S)) if (k < E) piece(a.voc, k, wrap(Math.floor(fs / 8) * 8), Math.min(l, E - k), 1.9); const g = G(0); lin(g.gain, 1, fs, 0, fs + F * 0.6); const s = play(a.inst, g, tB(fs), wrap(fs), F * 0.6 * u); g.connect(inp); void s; if (S2 !== 'echo') wet('echo', 0.3); }
    else if (m === 'echo' || m === 'reverb') { body(0, L); wet(m, m === 'echo' ? 0.95 : [2, 1.5, 1.1, 0.7][S.rate]); if (S2 !== 'filter') sweep(420, 0.8); }
    else if (m === 'filter') { body(0, L); if (S.rate === 0) sweep(3000, 3.2); else { const w = [0, 4, 2, 1][S.rate], n = 128, C = new Float32Array(n); for (let i = 0; i < n; i++) { const k = i / (n - 1) * (E - fs), p = i / (n - 1); C[i] = 40 * 60 ** (p * (0.45 + 0.55 * (0.5 - 0.5 * Math.cos(6.283 * k / w)))); } hp.Q.value = 4; hp.frequency.setValueAtTime(10, 0); hp.frequency.setValueCurveAtTime(C, tB(fs), (E - fs) * u - 0.002); } }
    else if (m === 'cut') { body(0, L); const kill = [8, 4, 2, 1][S.rate]; hp.Q.value = 0.7; if (S2 !== 'filter') { hp.frequency.setValueAtTime(10, 0); exp(hp.frequency, 20, Math.max(0, L - kill - 0.1), 260, Math.max(0.1, L - kill)); } if (S2 !== 'reverb') wet('reverb', 0.25, Math.max(0, L - kill)); }
    else if (m === 'backspin') { const k0 = E - dur; body(0, k0); const e = G(0), t = tB(k0), z = tB(E); e.gain.setValueAtTime(1.1, t); e.gain.linearRampToValueAtTime(0.5, z); e.connect(inp); const s = play(a.rev, e, t, a.rev.duration - wrap(k0), z - t); s.playbackRate.setValueAtTime(3.4, t); s.playbackRate.exponentialRampToValueAtTime(0.25, z); }
    else if (m === 'brake') { const k0 = E - dur; body(0, k0); const e = G(1), t = tB(k0), z = tB(E); e.connect(inp); const s = play(a.all, e, t, wrap(k0), z - t); s.playbackRate.setValueAtTime(1, t); s.playbackRate.linearRampToValueAtTime(0.03, z); }
    else if (m === 'scratch') { body(0, fs); const n = S.rate + 1, P = wrap(fs), seg = 0.5 * u; for (let k = fs; k < E - 0.01; k++) { if (F > 4 && (k - fs) % 4 === 0 && k < L - 2) { piece(a.all, k, wrap(k), 1); continue; } const d = 0.5 / n; for (let q = 0; q < 2 * n; q++) { if (k + (q + 1) * d > E) break; const back = q % 2, s = piece(back ? a.rev : a.all, k + q * d, back ? a.rev.duration - P - seg : P, d, 1.15), C = new Float32Array(24); for (let i = 0; i < 24; i++) C[i] = 0.08 + Math.min(3, seg / (d * u) * 1.5) * Math.sin(Math.PI * i / 23); s.playbackRate.setValueCurveAtTime(C, tB(k + q * d), d * u * 0.96); } } }
    // tasto di sicurezza: qualunque cosa succeda sopra, dal drop in poi del vecchio resta al massimo la coda
    lin(dry.gain, 1, E - 0.03, 0, E);
    const r = await c.startRendering(), D = [0, 1, 2, 3].map((q) => r.getChannelData(q)), n = r.length, W = 50, { mix: M, env } = await this.job('blend', D, W, total), mix = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: SR }); M.forEach((x, q) => mix.copyToChannel(x, q));
    return { mix, env, W, t0, u, L, total };
  }
};
