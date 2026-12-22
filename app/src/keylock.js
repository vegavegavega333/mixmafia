// ======================= Keylock: cambi il tempo, la tonalità resta =======================
// Il deck suona come sempre (d.src con playbackRate): tempo, loop e posizione li decide ancora lui, al campione.
// Accanto parte una copia dello stesso brano, LOOK secondi più avanti, che entra in un processore audio. Lui la rilegge alla
// velocità originale e ogni tanto si sposta di qualche millesimo, dove l'onda combacia, per restare al passo del deck.
// Vedendo in anticipo quello che arriva, sa dove sono i colpi: subito prima di ogni cassa o rullante si rimette in pari,
// quindi i colpi escono a tempo e interi, e tutti gli spostamenti cadono in mezzo, dove non si sentono.
// Spento, o con il brano al suo BPM, non c'è nessuna copia e nessun conto: il suono è quello di sempre.
const KEYLOCK_SRC = `
class KeylockCore {
  constructor(sr) {
    this.sr = sr; this.N = 1 << 15; this.M = this.N - 1; this.b = [0, 1, 2, 3].map(() => new Float32Array(this.N)); this.m = new Float32Array(this.N);
    this.nc = 2; this.lp = 0; this.hp = 0; this.on = false; this.r = 0; this.r2 = 0; this.f = 0; this.F = 1; this.up = 0; this.rho = 1; this.hold = 0;
    this.ins = []; this.outs = []; this.ev = []; this.hits = []; this.eLo = new Float32Array(16); this.eHi = new Float32Array(16); this.q = 0; this.last = -1e9;
    this.gA = new Float32Array(1024); this.gB = new Float32Array(1024); this.jumps = 0; this.table();
  }
  // lettura fra un campione e l'altro: 16 punti, con gli alti rialzati di quanto li attenua il ricampionamento del browser
  table() {
    const P = 256, T = 16, t = this.tab = new Float32Array((P + 1) * T), K = 64, W = 0.92;
    for (let p = 0; p <= P; p++) { let s = 0;
      for (let k = 0; k < T; k++) { const x = k - 7 - p / P; let v = 0;
        for (let j = 0; j < K; j++) { const f = (j + 0.5) / K / 2 * W, sc = Math.sin(Math.PI * f) / (Math.PI * f); v += Math.cos(2 * Math.PI * f * x) / Math.min(1, Math.max(0.6, sc * sc)); }
        const w = Math.abs(x) < 8 ? 0.5 + 0.5 * Math.cos(Math.PI * x / 8) : 0; s += t[p * T + k] = v * w; }
      for (let k = 0; k < T; k++) t[p * T + k] /= s; }
  }
  // 'in' = velocità della copia, 'out' = velocità del deck: { f: campione, pos: secondi di brano, rate }. 'on' accende la lettura,
  // dal punto in cui è arrivato il pezzo che la precede (pre: { f, pos }, suonato a velocità originale) o da quello del deck
  post(e) { if (e.k === 'in') { this.ins.push(e); if (this.ins.length > 400) this.ins.splice(0, 200); } else { this.ev.push(e); this.ev.sort((a, b) => a.f - b.f); } }
  // punto della memoria dove si trova il secondo "p" del brano
  find(p) { let s = this.ins[0]; for (let i = this.ins.length - 1; i >= 0; i--) if (this.ins[i].pos <= p) { s = this.ins[i]; break; } return s.f + (p - s.pos) / s.rate * this.sr; }
  rateAt(i) { let s = this.ins[0]; for (let j = this.ins.length - 1; j >= 0; j--) if (this.ins[j].f <= i) { s = this.ins[j]; break; } return s.rate; }
  // punto che il deck suonerebbe al campione f
  want(f) { const o = this.out; return this.find(o.pos + (f - o.f) / this.sr * o.rate); }
  sim(a, c, step, lo, hi) {
    const m = this.m, M = this.M; let xy = 0, xx = 1e-9, yy = 1e-9;
    for (let k = lo; k < hi; k += step) { const x = m[(a + k) & M], y = m[(c + k) & M]; xy += x * y; xx += x * x; yy += y * y; }
    return xy / Math.sqrt(xx * yy);
  }
  // colpi in arrivo: salto di energia, nei bassi/medi (cassa, rullante) o negli alti (piatti), su blocchi di 128 campioni
  hear(at, n, f0) {
    const m = this.m, L = this.b[0], R = this.b[1]; let lo = 0, hi = 0, h = this.hp;
    for (let i = at; i < at + n; i++) { const x = L[i] + R[i], d = x - h; h = x; lo += m[i] * m[i]; hi += d * d; } this.hp = h;
    const q = this.q++ & 15, A = this.eLo, B = this.eHi; let ma = 0, mb = 0, pa = 0, pb = 0;
    for (let k = 1; k < 16; k++) { const a = A[(q - k) & 15], b = B[(q - k) & 15]; pa = Math.max(pa, a); pb = Math.max(pb, b); if (k < 9) { ma += a / 8; mb += b / 8; } }
    A[q] = lo; B[q] = hi; const fl = n * 2e-5;
    const big = lo > fl && lo > 5 * ma && lo > 1.6 * pa || hi > fl && hi > 12 * mb && hi > 3 * pb, small = hi > fl && hi > 4 * mb && hi > 1.5 * pb;
    if (!big && !small) return; const s = this.sr;
    if (f0 - this.last < 0.045 * s) { const z = this.hits[this.hits.length - 1]; if (z && big) z.big = true; return; }
    this.last = f0; this.hits.push({ i: f0 - 32, big }); // il colpo può essere cominciato in fondo al blocco di prima
    while (this.hits.length && this.hits[0].i < f0 - 0.4 * s) this.hits.shift();
  }
  // si può passare da "a" a "c" in F campioni senza tagliare, saltare o ripetere un colpo?
  clear(a, c, F) { const s = this.sr, lo = Math.min(a, c) - 0.012 * s, hi = Math.max(a, c) + F; for (const h of this.hits) if (h.i > lo && h.i < hi) return false; return true; }
  // sceglie dove spostarsi: scarto finale tra "lo" e "hi" campioni, dove l'onda somiglia di più; "pen" = quanto costa restare fuori tempo
  best(T, lo, hi, F, now, pen, hit, mid = 0) {
    const a = Math.floor(this.r), w0 = -Math.round(0.004 * this.sr), w1 = Math.round(0.022 * this.sr); let v = -9, bc = null, bs = 0;
    const cap = now - w1 - 2; for (let c = Math.ceil(T + lo); c <= T + hi && c <= cap; c += 4) { if (Math.abs(c - a) < 24 || (hit == null && !this.clear(a, c, F))) continue; const s = this.sim(a, c, 8, w0, hit == null ? w1 : F), x = s - pen * Math.abs(c - T - mid) / this.sr; if (x > v) { v = x; bc = c; bs = s; } }
    if (bc == null) return null; let f = -9, fc = bc; for (let c = bc - 4; c <= bc + 4; c++) { const s = this.sim(a, c, 3, w0, hit == null ? w1 : F); if (s > f) { f = s; fc = c; } }
    return { c: fc + (this.r - a), s: f };
  }
  jump(c, s, F) { this.r2 = this.r; this.r = c; this.f = this.F = F; this.up = Math.min(1, Math.max(0, s)); this.jumps++; }
  steer(f, now, n) {
    const s = this.sr, ms = s / 1000, T = this.want(f), e = this.r - T; if (Math.abs(e) > 60 * ms) { this.r = Math.round(T); return; } // fuori strada (salto non previsto)
    // brano tornato al suo BPM: ci si rimette in pari al campione, così la copia si può togliere senza che si senta
    if (this.rho === 1 && this.rin === 1) {
      const c = Math.round(T); if (c === this.r) { if (!this.home) { this.home = true; if (this.onhome) this.onhome(); } return; }
      let h = null; for (const x of this.hits) if (x.big && x.i > this.r + 1.5 * ms && x.i > T) { h = x; break; }
      const v = this.sim(this.r, c, 4, -176, 970), left = h ? h.i - Math.max(this.r, T) : 1e9; if (v > 0.95) this.jump(c, v, Math.round(12 * ms)); else if (left < 8 * ms + n) this.jump(c, v, Math.max(96, Math.min(6 * ms, left - ms)) | 0); return; // dove l'onda combacia, o nascosto sotto un colpo
    }
    this.home = false;
    // prossimo colpo forte ancora da suonare
    let h = null; for (const x of this.hits) if (x.big && x.i > this.r + 1.5 * ms && x.i > T) { h = x; break; }
    const F = Math.round(6 * ms);
    if (h) { // quanti campioni mancano al momento in cui la lettura di adesso ci arriva
      const left = Math.min((h.i - this.r) / this.rho, (h.i - T) / this.rin), el = e + left * (this.rho - this.rin); // scarto che ci sarebbe sul colpo
      if (h.i !== this.did && Math.abs(el) > 1.2 * ms && left < F + n * 1.5 + 1.5 * ms) { const g = Math.min(F, Math.max(96, left - ms) | 0), p = this.best(T, -1.6 * ms, Math.min(1.6 * ms, h.i - g * this.rho - ms - T), g, now, 60, h); this.did = h.i; if (p) return this.jump(p.c, p.s, g); }
      if (left < 0.03 * s && Math.abs(e) < 16 * ms) return; // colpo vicino: si aspetta lui
    }
    const ae = Math.abs(e); if (ae < 7 * ms || (ae < 15 * ms && e * (this.rho - this.rin) <= 0)) return; // se sta già rientrando da solo, si lascia fare
    const p = this.best(T, e > 0 ? -13 * ms : -2 * ms, e > 0 ? 2 * ms : 13 * ms, Math.round(12 * ms), now, 6, null, (e > 0 ? -6 : 6) * ms); const late = Math.min(1, (ae / ms - 7) / 8);
    if (p && p.s >= 0.97 - 1.2 * late * late) return this.jump(p.c, p.s, Math.round((p.s > 0.8 ? 12 : 8) * ms));
    if (ae > 17 * ms) { const z = this.best(T, -6 * ms, 6 * ms, F, now, 6, 1); if (z) this.jump(z.c, z.s, F); }
  }
  read(b, p, o, i0, n, g) {
    const M = this.M, rho = this.rho, tab = this.tab; let q = p; const i1 = i0 + n;
    if (rho === 1 && this.rin === 1 && q === Math.floor(q)) { for (let i = i0; i < i1; i++) { const v = b[q++ & M]; o[i] = g ? o[i] + v * g[i] : v; } return; }
    for (let i = i0; i < i1; i++) {
      const j = Math.floor(q), t = (q - j) * 256, k = t | 0, u = t - k, a = k * 16, j0 = j - 7; let v = 0;
      for (let x = 0; x < 16; x++) v += b[(j0 + x) & M] * (tab[a + x] + u * (tab[a + x + 16] - tab[a + x]));
      o[i] = g ? o[i] + v * g[i] : v; q += rho;
    }
  }
  block(I, o, f0) {
    const n = o[0].length, m = this.m, at = f0 & this.M, k = 1 - Math.exp(-2 * Math.PI * 2500 / this.sr); if (I.length > 2) this.nc = Math.min(4, o.length);
    // la memoria è un multiplo del blocco: ogni blocco ci sta sempre intero
    for (let c = 0; c < 4; c++) { if (I[c]) this.b[c].set(I[c], at); else this.b[c].fill(0, at, at + n); }
    { const x = this.b[0], y = this.b[1]; let l = this.lp; for (let p = at; p < at + n; p++) { l += k * (x[p] + y[p] - l); m[p] = l; } this.lp = Math.abs(l) < 1e-15 ? 0 : l; }
    this.hear(at, n, f0);
    const now = f0 + n - 1; let i = 0;
    while (i < n) {
      const f = f0 + i;
      while (this.ev.length && this.ev[0].f <= f) { const x = this.ev.shift(); if (x.k === 'out') this.out = x; else if (!this.on && this.out) { this.on = true; this.hold = x.hold; this.r = x.pre ? this.find(x.pre.pos + (f - x.pre.f) / this.sr) : this.want(f); } }
      let z = n - i; if (this.ev.length) z = Math.min(z, Math.max(1, Math.ceil(this.ev[0].f - f)));
      if (!this.on) { i += z; continue; }
      const ri = this.rateAt(this.r); this.rin = this.out.rate / ri; this.rho = Math.abs(ri - 1) < 1e-7 ? 1 : 1 / ri; if (this.rho === 1 && this.out.rate === 1) { this.rin = 1; if (!this.f) this.r = Math.round(this.r); }
      if (!this.f && f >= this.hold) this.steer(f, now, n);
      if (this.f) {
        // onde uguali: dissolvenza lineare; onde diverse: a potenza costante, così il volume non cala
        z = Math.min(z, this.f); const A = this.gA, B = this.gB, u = this.up;
        for (let j = 0; j < z; j++) { const w = 0.5 - 0.5 * Math.cos(Math.PI * (1 - (this.f - j) / this.F)); A[i + j] = Math.sqrt(w) * (1 - u) + w * u; B[i + j] = Math.sqrt(1 - w) * (1 - u) + (1 - w) * u; }
        for (let c = 0; c < this.nc; c++) { for (let j = i; j < i + z; j++) o[c][j] = 0; this.read(this.b[c], this.r, o[c], i, z, A); this.read(this.b[c], this.r2, o[c], i, z, B); }
        this.r2 += this.rho * z; this.f -= z;
      } else for (let c = 0; c < this.nc; c++) this.read(this.b[c], this.r, o[c], i, z, null);
      this.r += this.rho * z; i += z;
    }
  }
}
class MMKeylock extends AudioWorkletProcessor {
  constructor(opt) {
    super(); this.k = new KeylockCore(sampleRate); this.live = true; this.at = null; this.off = 0; for (const e of opt.processorOptions.ev) this.k.post(e);
    this.k.onhome = () => this.port.postMessage('home'); this.port.onmessage = (e) => { if (e.data === 'stop') this.live = false; else this.k.post(e.data); };
  }
  // currentFrame ogni tanto resta indietro di un blocco e poi ne salta due (Chrome): si conta qui, e ci si riallinea solo se la differenza resta
  process(I, O) {
    if (!this.live) return false; const n = O[0][0].length;
    if (this.at == null) this.at = currentFrame; else { this.at += n; if (this.at === currentFrame) this.off = 0; else if (++this.off >= 4) { this.at = currentFrame; this.off = 0; } }
    this.k.block(I[0], O[0], this.at); return true;
  }
}
registerProcessor('mm-keylock', MMKeylock);`;

const Keylock = {
  LOOK: 0.07, MIN: 0.6, MAX: 1.6, on: { A: false, B: false }, ok: false, auto: 0,
  async load(c) { try { await c.audioWorklet.addModule(URL.createObjectURL(new Blob([KEYLOCK_SRC], { type: 'text/javascript' }))); } catch (e) { await c.audioWorklet.addModule('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(KEYLOCK_SRC)))); } },
  // il processore si carica solo quando serve la prima volta
  ready() { return this._ready || (this._ready = this.load(ctx).then(() => this.ok = true, (e) => { console.warn('Keylock non disponibile', String(e)); this._ready = null; return false; })); },
  init() {
    const m = localStorage.mmKeylock || '';
    for (const d of [decks.A, decks.B]) { this.on[d.id] = m.includes(d.id); d.el.querySelector('.kl').onclick = () => this.toggle(d); this.ui(d); }
  },
  async toggle(d, v) {
    v = v == null ? !this.on[d.id] : v; if (v === this.on[d.id]) return;
    this.on[d.id] = v; try { localStorage.mmKeylock = (this.on.A ? 'A' : '') + (this.on.B ? 'B' : ''); } catch (e) { }
    // il lucchetto risponde subito; il suono segue appena il processore è pronto
    d._klRest = false; this.ui(d, true); updateDeckUI(d); Mashup.refreshIfFollowing();
    if (!v) return this.detach(d);
    audio(); if (!await this.ready()) { this.on[d.id] = false; this.ui(d); updateDeckUI(d); toast('Qui la tonalità non si può bloccare: aggiorna il browser'); return; }
    this.attach(d);
  },
  inRange(r) { return r >= this.MIN && r <= this.MAX; },
  // la mano sul disco, lo stop vinile e gli switch dell'Automix vogliono il suono libero: il lucchetto si apre e poi si richiude
  resting(d) { return !!(d._klRest || d.scr || d._brk || d._vinyl) || !this.inRange(d.rate); },
  holds(d) { return this.on[d.id] && !this.resting(d); },
  // semitoni di cui si sposta la tonalità del brano, adesso
  semis(d) { return this.holds(d) ? 0 : 12 * Math.log2(d.rate); },
  ui(d, tap) {
    const b = d.el.querySelector('.kl'), on = this.on[d.id], rest = on && this.resting(d), st = on ? (rest ? 'rest' : 'on') : 'off'; if (b.dataset.kl === st && !tap) return;
    b.dataset.kl = st; b.setAttribute('aria-pressed', on);
    b.title = st === 'on' ? 'Tonalità bloccata: cambi il tempo e non si sposta (K)' : st === 'rest' ? 'Tonalità bloccata, per ora segue la velocità. Si richiude da sola' : 'Blocca la tonalità: cambi il tempo e non si sposta (K)';
    if (tap) { b.classList.remove('snap'); void b.offsetWidth; b.classList.add('snap'); }
  },

  // ---- audio ----
  gain(v) { const g = ctx.createGain(); g.channelCount = 4; g.channelCountMode = 'explicit'; g.channelInterpretation = 'discrete'; g.gain.value = v; return g; },
  fade(p, a, b, t, w) { p.cancelScheduledValues(t); p.setValueAtTime(a, t); p.linearRampToValueAtTime(b, t + (w || 0.008)); },
  // secondi di brano percorsi dal deck tra due istanti
  run(d, t0, t1) { let p = 0, t = t0; while (t < t1 - 1e-9) { let e = t1; for (const s of d.segs) if (s.t > t + 1e-9 && s.t < e) e = s.t; p += (e - t) * d.rateAt(t); t = e; } return p; },
  source(d, rate, t, pos) {
    const s = ctx.createBufferSource(), L = d.loop; s.buffer = d.buffer; s.playbackRate.value = rate; if (L) { s.loop = true; s.loopStart = L.start; s.loopEnd = L.end; }
    if (pos < 0) { t -= pos / rate; pos = 0; } s.start(t, Math.min(pos, d.buffer.duration - 0.001)); return s;
  },
  attach(d) {
    const s = d.src, now = ctx ? ctx.currentTime : 0; if (!s || !d.playing || !this.holds(d)) return;
    if (!this.ok) { this.ready().then(() => this.ok && this.attach(d)); return; }
    const later = d.segs.filter(x => x.t > now); if (d.rateAt(now) === 1 && later.every(x => x.rate === 1) && !s._kl) return; // al suo BPM non serve
    if (later.some(x => !this.inRange(x.rate))) return this.detach(d);
    this.wire(d, s); const old = s._kl, st = d.segs[0].t, r = d.rateAt(Math.max(now, st)), slack = r > 1 ? Math.min(0.03, (r - 1) * 0.14) + 0.003 : 0.003, G = this.LOOK + slack / r;
    // margini di 15-30 ms: con il PC carico i comandi arrivano al motore audio un po' dopo. T: parte la copia. at: può cominciare la lettura. tw: entra il suono con la tonalità bloccata
    const keep = old && !old.dead && !old.broken; // una copia appena nata finisce di entrare prima di lasciare il posto alla prossima
    const T = Math.max(now + 0.03, st - G, keep ? old.tw + 0.012 - G : 0), at = T + G, fresh = at <= st + 1e-4, tw = fresh ? st : at + 0.012, sr = ctx.sampleRate, P = d.posAt(at), pc = P - slack;
    const k = { s: this.source(d, r, T, pc), T, wet: this.gain(0), loop: d.loop && { ...d.loop }, in: { t: T, pos: pc, rate: r }, out: { t: at, pos: P, rate: d.rateAt(at) }, sr }, ev = [{ k: 'in', f: T * sr, pos: pc, rate: r }, { k: 'out', f: at * sr, pos: P, rate: k.out.rate }, { k: 'on', f: at * sr, hold: (tw + 0.01) * sr }];
    // finché la copia non è pronta suona un pezzetto a velocità originale: la tonalità è giusta da subito
    let t0 = Math.max(now + 0.015, st), pre = null; if (old && !old.dead && !keep) t0 = this.after(old, t0);
    if (!fresh && !keep) { pre = this.source(d, 1, t0, d.posAt(t0)); ev[2].pre = { f: t0 * sr, pos: P - this.run(d, t0, at) }; }
    k.n = new AudioWorkletNode(ctx, 'mm-keylock', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [4], channelCount: 4, channelCountMode: 'explicit', channelInterpretation: 'discrete', processorOptions: { ev } });
    k.n.port.onmessage = () => { if (d.src === s && s._kl === k && d.rate === 1) this.detach(d); }; // di nuovo in pari al suo BPM: la copia si toglie
    k.s.connect(k.n); k.n.connect(k.wet); k.wet.connect(s._g);
    for (const x of later) if (x.t > at) this.rate(k, x.rate, x.t);
    if (fresh) { k.wet.gain.setValueAtTime(1, now); s._dry.gain.cancelScheduledValues(now); s._dry.gain.setValueAtTime(0, now); if (old) this.kill(old); }
    else {
      this.fade(k.wet.gain, 0, 1, tw);
      if (keep) { this.fade(old.wet.gain, 1, 0, tw); this.killAt(old, tw + 0.01); if (s._dry.gain.value) { s._dry.gain.cancelScheduledValues(now); s._dry.gain.setValueAtTime(0, now); } }
      else {
        const g = this.gain(0), start = st >= now - 0.002 && !old; pre.connect(g); g.connect(s._g); pre.stop(tw + 0.012); pre.onended = () => { pre.disconnect(); g.disconnect(); };
        if (start) { g.gain.setValueAtTime(1, now); s._dry.gain.cancelScheduledValues(now); s._dry.gain.setValueAtTime(0, now); }
        else { this.fade(g.gain, 0, 1, t0 + 0.001, 0.005); if (old && !old.dead) { this.fade(this.voice(old, t0).gain, 1, 0, t0 + 0.001, 0.005); this.killAt(old, t0 + 0.01); } else this.fade(s._dry.gain, 1, 0, t0 + 0.001, 0.005); }
        k.pre = pre; k.preG = g; g.gain.setValueAtTime(1, tw); g.gain.linearRampToValueAtTime(0, tw + 0.008);
      }
    }
    k.tw = tw; k.old = keep ? old : null; s._kl = k; this.ui(d);
  },
  // cambio di velocità all'istante "when": la copia, che è più avanti, lo fa prima; se non c'è tempo cambia solo da dove si legge
  rate(k, r, when) {
    const o = k.out, i = k.in, tk = Math.max(ctx.currentTime, k.T, when - this.LOOK);
    if (when < o.t) k.out = { t: o.t, pos: o.pos + (o.t - when) * (r - o.rate), rate: r }; // la lettura non è ancora cominciata: vale da quando comincia
    else k.out = { t: when, pos: o.pos + (when - o.t) * o.rate, rate: r }; k.in = { t: tk, pos: i.pos + (tk - i.t) * i.rate, rate: r };
    k.s.playbackRate.setValueAtTime(r, tk); k.n.port.postMessage({ k: 'in', f: tk * k.sr, pos: k.in.pos, rate: r }); k.n.port.postMessage({ k: 'out', f: k.out.t * k.sr, pos: k.out.pos, rate: r });
  },
  // mai toccare i volumi a metà di un incrocio: se "t" ci cade dentro si aspetta la fine
  after(k, t) { for (let x = k; x && !x.dead; x = x.old) if (t > x.tw - 0.009 && t < x.tw + 0.01) return x.tw + 0.01; return t; },
  // volume di chi si sente davvero all'istante t: la copia o, se non è ancora entrata, quello che suona al suo posto
  voice(k, t) {
    while (t < k.tw + 0.01) {
      const p = k.old && !k.old.dead ? k.old : null; if (!p && !k.pre) break;
      k.wet.gain.cancelScheduledValues(0); k.wet.gain.setValueAtTime(0, ctx.currentTime); if (!p) return k.preG; k = p;
    }
    return k.wet;
  },
  kill(k) { if (!k || k.dead) return; k.dead = true; try { k.s.stop(); } catch (e) { } if (k.pre) { try { k.pre.stop(); } catch (e) { } } k.s.disconnect(); k.n.port.onmessage = null; k.n.port.postMessage('stop'); k.n.disconnect(); k.wet.disconnect(); },
  killAt(k, t) { if (!k || k.dead) return; k.leaving = true; setTimeout(() => this.kill(k), Math.max(0, (t - ctx.currentTime) * 1000) + 30); },
  // torna il suono diretto, subito o a un istante preciso
  detach(d, when) {
    const s = d.src, k = s && s._kl; this.ui(d); if (!k) return; s._kl = null; const t = this.after(k, Math.max(when || 0, ctx.currentTime + 0.004));
    if (k.dead) { s._dry.gain.cancelScheduledValues(0); s._dry.gain.value = 1; return; }
    this.fade(this.voice(k, t).gain, 1, 0, t); this.fade(s._dry.gain, 0, 1, t); this.killAt(k, t + 0.012);
  },
  // suono diretto -> _dry -> volume della sorgente (_g); la copia entra nello stesso punto, così gli incroci di hands.js valgono per tutti e due
  wire(d, s) {
    if (s._dry) return;
    if (!s._g) { s._g = this.gain(1); s._g.connect(d.ch.gate); }
    s._dry = this.gain(1); s.disconnect(); s.connect(s._dry); s._dry.connect(s._g);
    s.addEventListener('ended', () => { const k = s._kl; if (k && !k.leaving) this.kill(k); });
    // loop acceso, spento o spostato: la copia fa lo stesso, oppure si rifà se era già passata oltre
    const P = AudioBufferSourceNode.prototype;
    for (const n of ['loop', 'loopStart', 'loopEnd']) { const D = Object.getOwnPropertyDescriptor(P, n); Object.defineProperty(s, n, { configurable: true, get() { return D.get.call(s); }, set: (v) => { D.set.call(s, v); if (!s._re) { s._re = true; queueMicrotask(() => { s._re = false; if (d.src === s) this.reloop(d); }); } } }); }
  },
  reloop(d) {
    const k = d.src._kl; if (!k || k.dead) return; const now = ctx.currentTime, A = k.loop, B = d.loop ? { ...d.loop } : null, p = d.posAt(now), q = p + k.in.pos + (now - k.in.t) * k.in.rate - k.out.pos - (now - k.out.t) * k.out.rate + 0.02;
    const past = (L) => L && p <= L.end + 1e-4 && q > L.end, same = A && B && A.end === B.end && A.start === B.start; if (same) return;
    if (past(A) || past(B) || now < k.T) { k.broken = true; return this.attach(d); }
    k.loop = B; if (B) { k.s.loopStart = B.start; k.s.loopEnd = B.end; k.s.loop = true; } else k.s.loop = false;
  }
};
// ---- agganci: vengono dopo quelli di hands.js, quindi stanno all'esterno ----
{
  const P = Deck.prototype, o = { play: P.play, setRate: P.setRate, killSrc: P.killSrc, swapBuffer: P.swapBuffer };
  P.play = function (...a) { const was = this.src, r = o.play.apply(this, a); if (this.src && this.src !== was) { if (this.rateNow === 1) this._klRest = false; Keylock.attach(this); } return r; };
  P.killSrc = function () { const k = this.src && this.src._kl; if (k) Keylock.kill(k); return o.killSrc.call(this); };
  P.swapBuffer = function (nb) {
    const s = this.src, k = s && s._kl; o.swapBuffer.call(this, nb); if (!this.src || this.src === s) return;
    if (k && !k.dead) { k.leaving = true; Keylock.wire(this, this.src); this.src._dry.gain.setValueAtTime(0, 0); this.src._kl = k; } // la copia di prima suona ancora giusta: passa il testimone a quella nuova
    Keylock.attach(this);
  };
  P.setRate = function (r, when) {
    if (!Keylock.on[this.id]) return o.setRate.call(this, r, when);
    const t = ctx ? ctx.currentTime : 0, n = Math.max(when || 0, t), k = this.src && this.src._kl, was = this.segs[this.segs.length - 1].rate, redo = this.segs.some(s => s.t > t && s.t >= n && s.rate !== this.rateAt(t)); o.setRate.call(this, r, when);
    // tempo mosso dall'Automix: se il brano era libero resta libero, gli switch suonano come sempre
    if (Keylock.auto && !k) this._klRest = r !== 1; else if (!Keylock.auto) this._klRest = false;
    if (this.playing && this.src && !this._vinyl && !this.scr) {
      if (Keylock.auto) { if (k && !k.dead) { if (r < 0.965 * was || !Keylock.inRange(r)) { this._klRest = true; Keylock.detach(this, n); } else Keylock.rate(k, r, n); } }
      else if (!Keylock.inRange(r)) Keylock.detach(this, n); else if (!k || k.dead || redo) Keylock.attach(this); else Keylock.rate(k, r, n);
    }
    Keylock.ui(this);
  };
  // lo stop vinile deve scendere di tono
  const H = { brakeStart: Hands.brakeStart, brakeClear: Hands.brakeClear };
  Hands.brakeStart = function (d, ...a) { d._vinyl = true; Keylock.detach(d); return H.brakeStart.call(this, d, ...a); };
  Hands.brakeClear = function (d) { d._vinyl = false; return H.brakeClear.call(this, d); };
  for (const m of ['commit', 'phaseLock', 'stop', 'finish', 'tick']) { const f = Automix[m]; Automix[m] = function (...a) { Keylock.auto++; try { return f.apply(this, a); } finally { Keylock.auto--; } }; }
}
queueMicrotask(() => { Keylock.init(); if (window.__dj) window.__dj.Keylock = Keylock; });
