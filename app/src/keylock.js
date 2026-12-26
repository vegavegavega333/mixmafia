// ======================= Keylock: cambi il tempo, la tonalità resta =======================
// Il deck suona come sempre (d.src con playbackRate): tempo, loop e posizione li decide ancora lui, al campione.
// Con il lucchetto chiuso il suo suono tace e al suo posto suona un processore audio, che riceve il brano a pezzi, com'è nel file, un paio
// di secondi in anticipo. Lui lo rilegge a finestre (tools/keylock-dsp.c): le note proseguono senza salti, ruotate quanto basta per combaciare;
// i colpi, trovati prima di suonarli, escono a velocità originale, identici al file e a tempo col deck.
// Spento, o con il brano al suo BPM, non lavora nessuno: il suono è quello di sempre.
const KEYLOCK_SRC = `
class KeylockCore {
  // dsp: file WebAssembly. Senza un brano da suonare il processore resta da parte e si riusa
  constructor(sr, dsp) {
    this.sr = sr; this.N = sr > 70000 ? 8192 : 4096; this.bits = sr > 70000 ? 19 : 18; this.M = (1 << this.bits) - 1;
    this.X = new WebAssembly.Instance(new WebAssembly.Module(dsp), {}).exports; this.X.init(this.N, sr, this.bits); const m = this.X.memory.buffer;
    this.ring = [0, 1, 2, 3].map(c => new Float32Array(m, this.X.ringp(c), this.M + 1)); this.blk = [0, 1, 2, 3].map(c => new Float32Array(m, this.X.outp(c), 1024));
    this.ramp = Math.round(0.0015 * sr); this.B = [0, 1].map(q => ({ q, N: this.N >> q, h: this.N >> (q + 1), H: this.N >> (q + 2) })); this.clean = true; this.clear();
  }
  clear() { if (!this.clean) this.X.reset(); this.clean = true; this.id = 0; this.at = null; this.ev = []; this.hits = []; this.end = -1e9; this.v = 0; this.homed = this.asked = this.on1 = false; for (const b of this.B) { b.o = null; b.z = null; b.a = 0; b.last = -1e9; b.calm = 0; } }
  // on: { id, f, from, rate } dal campione f in uscita si legge dal punto from (campioni di brano, i giri dei loop si contano di seguito)
  on(e) { this.clear(); this.clean = false; this.id = e.id; this.at = Math.round(e.f); this.ev = [{ f: e.f, u: e.from, rate: e.rate }]; }
  // out: { f, u, rate } dal campione f il deck va a questa velocità
  out(e) { while (this.ev.length && this.ev[this.ev.length - 1].f >= e.f) this.ev.pop(); this.ev.push(e); if (this.ev.length > 64) this.ev.splice(0, 32); }
  // un pezzo di brano: { u: da dove, x: canali, hits: colpi { t, s: [bassi, medi, alti] }, cut: butta quello che c'era dopo u }
  data(e) {
    const n = e.x[0].length, M = this.M, p = e.u & M, k = Math.min(n, M + 1 - p); for (let c = 0; c < 4; c++) { const r = this.ring[c], x = e.x[c]; if (x) { r.set(k < n ? x.subarray(0, k) : x, p); if (k < n) r.set(x.subarray(k), 0); } else if (this.v) { r.fill(0, p, p + k); if (k < n) r.fill(0, 0, n - k); } }
    if (e.x.length > 2) this.v = 1; if (e.cut) this.hits = this.hits.filter(h => h.t < e.u); else while (this.hits.length && this.hits[0].t < e.u - 4 * this.sr) this.hits.shift();
    for (const h of e.hits) if (!this.hits.length || h.t > this.hits[this.hits.length - 1].t) this.hits.push(h); this.end = e.cut || !this.asked ? e.u + n : Math.max(this.end, e.u + n); this.asked = false;
  }
  now(f) { let e = this.ev[0]; for (const x of this.ev) if (x.f <= f) e = x; return e; }
  deck(f) { const e = this.now(f); return e.u + (f - e.f) * e.rate; }
  // quanto conta un colpo in una fascia
  force(h, q) { const s = h.s, m = q ? s[2] : Math.max(s[0], s[1]), t = Math.max(s[0], s[1], q ? s[2] : 0), v = m + 0.35 * t; return Math.max(m, q ? s[1] : 0) < 4 && v < 5 ? 0 : v; }
  // fra due colpi c'è lo spazio per rimettersi in pari col deck?
  room(gap, r, N) { const fo = gap / r - N, fs = gap - N; return fo > N * 0.12 && fs / fo > 0.35 && fs / fo < 2.6; }
  // prossimo colpo attorno a cui leggere a velocità originale: raggiungibile da qui, e non troppo vicino a uno più forte
  pick(b, T, o, r) {
    const H = this.hits, n = H.length; for (let i = 0; i < n; i++) {
      const c = H[i]; if (c.t <= b.last || c.t < T) continue; const v = this.force(c, b.q); if (!v) continue; const oh = o + (c.t - T) / r, dx = oh - b.h - (o - b.H); if (dx > b.N * 4) return null; if (dx <= 0) continue;
      const st = (c.t - b.h - b.a) / dx; if (dx < b.H * 8 && (st < 0.35 || st > 2.6)) continue;
      let beat = false; for (let j = i + 1; j < n && H[j].t < c.t + 2.2 * b.N * Math.max(1, r); j++) if (this.force(H[j], b.q) > v && !this.room(H[j].t - c.t, r, b.N)) { beat = true; break; } if (beat) continue;
      return { t: c.t, o: Math.round(oh) };
    }
    return null;
  }
  frame(b) {
    const o = b.o, h = b.h, H = b.H, ev = this.now(o), r = ev.rate, T = this.deck(o); let a, mode = 0, t = 0, ce = 1, se = 0;
    if (b.z && o >= b.z.o + h) b.z = null;
    if (b.z) { a = b.z.t + o - b.z.o; mode = b.z.raw ? 1 : 3; t = b.z.t; }
    else {
      const go = b.a + H * r, c = this.homed ? null : this.pick(b, T, o, r);
      if (c && o >= c.o - h) { b.z = c; b.last = c.t; a = c.t + o - c.o; mode = 2; t = c.t; }
      else if (Math.abs(b.a + H * r - T) > 0.06 * this.sr) a = T;
      else if (c) { const dx = c.o - h - (o - H); a = dx < H * 8 ? b.a + (c.t - h - b.a) * H / dx : go + (T - go) / 8; }
      else a = go + (T - go) / 8;
      // brano tornato al suo BPM: si torna piano identici al file, poi si avvisa e il processore si toglie
      if (r === 1 && !mode) { ce = 0.985; se = 0.1725; const d = T - go; if (Math.abs(d) < 1.5) a = Math.round(T); }
    }
    a = Math.round(a); b.a = a; const need = a + h + (mode === 2 ? b.N : 0); if (need > this.end) this.dry(need);
    const far = this.X.frame(b.q, a, o, mode, t, this.v, ce, se, this.ramp); if (mode === 0 && r === 1 && !far && a === Math.round(T)) b.calm++; else if (mode !== 3 || r !== 1) b.calm = 0; b.o += H;
  }
  // il brano non è arrivato in tempo (pagina bloccata): silenzio, mai il suono di prima
  dry(u) { for (let i = this.end; i < u; i++) for (const r of this.ring) r[i & this.M] = 0; this.end = u; this.late = (this.late || 0) + 1; }
  // un blocco in uscita. Torna 'need' quando serve altro brano, 'home' quando il suono è di nuovo identico al file
  block(O, f) {
    if (this.at == null) return null; const n = O[0].length, s = this.at;
    // la partenza si prepara un po' per volta nei blocchi prima
    for (const b of this.B) {
      if (b.o == null) { if (this.end < this.ev[0].u + this.N) { if (f + n <= s) continue; } b.o = Math.floor((s - b.h) / b.H + 1) * b.H; b.a = Math.round(this.ev[0].u) + b.o - b.H - s; b.z = { t: Math.round(this.ev[0].u), o: s, raw: true }; b.last = b.z.t; }
      let left = 2; while (b.o < f + n + b.h && (f + n > s || left-- > 0)) this.frame(b);
    }
    if (f + n <= s) return null; if (!this.on1) { this.on1 = true; for (let i = f - this.N - 1024; i < f; i += 1024) this.X.take(i, Math.min(1024, f - i)); } // la coda scritta prima della partenza non deve tornare al giro dopo
    this.X.take(f, n); const i0 = Math.max(0, s - f), nc = Math.min(this.v ? 4 : 2, O.length); for (let c = 0; c < nc; c++) { const x = this.blk[c], y = O[c]; if (i0) for (let i = i0; i < n; i++) y[i] = x[i]; else for (let i = 0; i < n; i++) y[i] = x[i]; }
    if (!this.asked && this.end - this.deck(f) < 2.2 * this.sr) { this.asked = true; return 'need'; }
    if (this.B[0].calm > 5 && this.B[1].calm > 10) { if (!this.homed) { this.homed = true; return 'home'; } } else this.homed = false; return null;
  }
}
class MMKeylock extends AudioWorkletProcessor {
  constructor(opt) {
    super(); this.k = new KeylockCore(sampleRate, opt.processorOptions.dsp); this.at = null; this.off = 0; this.live = true;
    this.port.onmessage = ({ data: e }) => { if (e.k === 'end') this.live = false; else if (e.k === 'on') { this.k.on(e); this.k.data(e); } else if (e.id === this.k.id) { if (e.k === 'off') this.k.clear(); else this.k[e.k](e); } };
  }
  // currentFrame ogni tanto resta indietro di un blocco e poi ne salta due (Chrome): si conta qui, e ci si riallinea solo se la differenza resta
  process(I, O) {
    if (!this.live) return false; const n = O[0][0].length;
    if (this.at == null || this.k.at == null) this.at = currentFrame; else if (!this.k.on1) this.at = Math.max(this.at + n, currentFrame); else { this.at += n; if (this.at === currentFrame) this.off = 0; else if (++this.off >= 4) { this.at = currentFrame; this.off = 0; } }
    const m = this.k.block(O[0], this.at); if (m) this.port.postMessage({ k: m, id: this.k.id }); return true;
  }
}
registerProcessor('mm-keylock', MMKeylock);`;

// Colpi del brano, cercati un secondo per volta e tenuti da parte: { t: campione, s: [forza nei bassi, medi, alti] in dB }
const KeylockHits = {
  memo: new WeakMap(),
  tile(buf, i) {
    let m = this.memo.get(buf); if (!m) this.memo.set(buf, m = new Map()); let h = m.get(i); if (h) return h;
    const sr = buf.sampleRate, pad = Math.round(0.15 * sr / 64) * 64, L = buf.getChannelData(0), R = buf.getChannelData(1 % buf.numberOfChannels), a = i * sr, from = Math.max(0, a - pad), to = Math.min(L.length, a + sr + pad);
    h = to - from > 4096 ? this.find(L.subarray(from, to), R.subarray(from, to), sr).map(x => ({ t: x.t + from, s: x.s })).filter(x => x.t >= a && x.t < a + sr) : []; m.set(i, h); return h;
  },
  // colpi fra i campioni a e b
  span(buf, a, b) { const sr = buf.sampleRate, o = []; for (let i = Math.max(0, Math.floor(a / sr)); i * sr < b && i * sr < buf.length; i++) for (const h of this.tile(buf, i)) if (h.t >= a && h.t < b) o.push(h); return o; },
  // un colpo è dove l'energia di una fascia, pochi millesimi dopo, supera quella di pochi millesimi prima
  find(L, R, sr) {
    const H = 64, F = Math.floor(L.length / H), E = [0, 1, 2].map(() => new Float32Array(F)), a1 = 1 - Math.exp(-2 * Math.PI * 220 / sr), a2 = 1 - Math.exp(-2 * Math.PI * 3500 / sr); let l1 = 0, l1b = 0, l2 = 0, l2b = 0;
    for (let f = 0, i = 0; f < F; f++) { let x = 0, y = 0, z = 0; for (const e = i + H; i < e; i++) { const v = (L[i] + R[i]) / 2; l1 += a1 * (v - l1); l1b += a1 * (l1 - l1b); l2 += a2 * (v - l2); l2b += a2 * (l2 - l2b); const m = l2b - l1b, h = v - l2b; x += l1b * l1b; y += m * m; z += h * h; } E[0][f] = x / H; E[1][f] = y / H; E[2][f] = z / H; }
    const c = [0, 1, 2].map(b => {
      const e = E[b], w1 = Math.round([0.012, 0.006, 0.004][b] * sr / H), w0 = Math.round([0.024, 0.012, 0.010][b] * sr / H), S = new Float64Array(F + 1), d = new Float32Array(F); for (let f = 0; f < F; f++) S[f + 1] = S[f] + e[f];
      const lev = S[F] / F * 0.01 + 1e-9; for (let f = w0; f + w1 < F; f++) d[f] = 10 * Math.log10(((S[f + w1] - S[f]) / w1 + lev) / ((S[f] - S[f - w0]) / w0 + lev)); return d;
    }), T = [5, 5, 6], G = Math.round(0.02 * sr / H), cand = [], out = [];
    for (let b = 0; b < 3; b++) { const d = c[b]; for (let f = 1; f < F - 1; f++) { if (d[f] < T[b] || d[f] < d[f - 1] || d[f] <= d[f + 1]) continue; let top = true; for (let k = Math.max(0, f - G); k <= Math.min(F - 1, f + G); k++) if (d[k] > d[f]) { top = false; break; } if (top) cand.push({ f, b, v: d[f] }); } }
    cand.sort((x, y) => x.f - y.f);
    // la stessa botta sentita in più fasce è un colpo solo
    for (let i = 0; i < cand.length;) { let j = i, best = cand[i]; const s = [0, 0, 0]; while (j < cand.length && cand[j].f - cand[i].f <= 0.012 * sr / H) { const q = cand[j++]; s[q.b] = Math.max(s[q.b], q.v); if (q.b > best.b) best = q; } out.push({ t: best.f * H, s }); i = j; }
    return out;
  }
};

const Keylock = {
  MIN: 0.6, MAX: 1.6, on: { A: false, B: false }, ok: false, auto: 0, pool: [], n: 0,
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
  // processore pronto: uno fermo da prima, oppure nuovo
  node() {
    const n = this.pool.pop(); if (n) return n; if (!this.dsp) { const s = atob(KEYLOCK_DSP); this.dsp = Uint8Array.from(s, x => x.charCodeAt(0)); }
    return new AudioWorkletNode(ctx, 'mm-keylock', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [4], processorOptions: { dsp: this.dsp } });
  },
  // punto del deck all'istante t, contando di seguito i giri dei loop (secondi)
  uAt(k, t) { let e = k.ev[0]; for (const x of k.ev) if (x.t <= t) e = x; return e.u + (t - e.t) * e.rate; },
  // brano da u0 a u1 (campioni), con i loop già srotolati
  piece(k, u0, u1, more) {
    const b = k.buf, sr = b.sampleRate, nc = b.numberOfChannels, x = Array.from({ length: Math.max(2, nc) }, () => new Float32Array(u1 - u0)), S = Array.from(x, (_, c) => b.getChannelData(c % nc)), hits = [];
    for (let u = u0; u < u1;) {
      let i = k.map.length - 1; while (i > 0 && k.map[i].u > u) i--; const m = k.map[i], L = m.loop, stop = i + 1 < k.map.length ? Math.min(u1, k.map[i + 1].u) : u1; let p = m.pos * sr + (u - m.u), n = stop - u;
      if (L && m.pos <= L.end + 1e-4) { const e = L.end * sr, l = (L.end - L.start) * sr; if (p >= e - 0.5) p = L.start * sr + (p - e) % l; n = Math.min(n, Math.max(1, Math.round(e - p))); }
      const a = Math.round(p), s = Math.max(0, a), z = Math.min(b.length, a + n); if (z > s) { for (let c = 0; c < x.length; c++) x[c].set(S[c].subarray(s, z), u - u0 + s - a); for (const h of KeylockHits.span(b, s, z)) hits.push({ t: h.t - a + u, s: h.s }); } u += n;
    }
    return { id: k.id, u: u0, x, hits, ...more };
  },
  send(k, m) { k.sent = m.u + m.x[0].length; k.n.port.postMessage(m, m.x.map(x => x.buffer)); },
  feed(k, to) { while (!k.dead && k.sent < to) this.send(k, this.piece(k, k.sent, Math.min(to, k.sent + Math.round(k.sr / 2)), { k: 'data' })); },
  attach(d) {
    const s = d.src, now = ctx ? ctx.currentTime : 0; if (!s || !d.playing || !this.holds(d)) return;
    if (!this.ok) { this.ready().then(() => this.ok && this.attach(d)); return; }
    const later = d.segs.filter(x => x.t > now); if (d.rateAt(now) === 1 && later.every(x => x.rate === 1) && !s._kl) return; // al suo BPM non serve
    if (later.some(x => !this.inRange(x.rate))) return this.detach(d);
    this.wire(d, s); const old = s._kl && !s._kl.dead ? s._kl : null, st = d.segs[0].t, sr = ctx.sampleRate;
    // 30 ms di margine: con il PC carico i comandi arrivano al motore audio un po' dopo. at: da qui suona la tonalità bloccata
    const at = Math.max(now + 0.03, st, old ? old.at + 0.012 : 0), fresh = at <= st + 1e-4, start = !fresh && !old && st >= now - 0.002; let P = d.posAt(at), u = P, base = P; const D = s._dry.gain;
    if (start || fresh) { D.cancelScheduledValues(now); D.setValueAtTime(0, now); } // prima di tutto il resto: preparare il processore può richiedere qualche millesimo
    // premuto play adesso: finché il processore non è pronto suona un pezzetto a velocità originale, così la tonalità è giusta da subito
    if (start) {
      const t0 = Math.max(st, now + 0.012), p0 = base = d.posAt(t0), pre = ctx.createBufferSource(), g = this.gain(1); u = p0 + at - t0; P = p0 + (at - t0) * d.rateAt(t0);
      pre.buffer = d.buffer; if (d.loop) { pre.loop = true; pre.loopStart = d.loop.start; pre.loopEnd = d.loop.end; } pre.connect(g); g.connect(s._g); pre.start(t0, p0); pre.stop(at + 0.012); pre.onended = () => { pre.disconnect(); g.disconnect(); }; g.gain.setValueAtTime(1, at); g.gain.linearRampToValueAtTime(0, at + 0.008);
    }
    const k = { id: ++this.n, n: this.node(), wet: this.gain(0), at, sr, buf: d.buffer, loop: d.loop && { ...d.loop }, map: [{ u: Math.round(base * sr), pos: base, loop: d.loop && { ...d.loop } }], ev: [{ t: at, u, rate: d.rateAt(at) }] }, N = sr > 70000 ? 8192 : 4096, u0 = Math.round(u * sr);
    // quello che il deck avrebbe suonato all'istante "at": da lì in poi il processore si rimette in pari da solo
    k.n.port.onmessage = ({ data: m }) => { if (m.id !== k.id || k.dead) return; if (m.k === 'need') this.feed(k, k.sent + Math.round(sr * 0.75)); else if (d.src && d.src._kl === k && d.rate === 1) this.detach(d); };
    this.send(k, this.piece(k, u0 - N, u0 + Math.round(sr * 0.4), { k: 'on', f: at * sr, from: u * sr, rate: k.ev[0].rate })); if (u !== P) this.post(k, { t: at + 0.0001, u: P + 0.0001 * k.ev[0].rate, rate: k.ev[0].rate });
    for (const x of later) if (x.t > at) this.rate(k, x.rate, x.t);
    this.feed(k, u0 + Math.round(sr * 2.5)); k.n.connect(k.wet); k.wet.connect(s._g);
    if (fresh) { k.wet.gain.setValueAtTime(1, now); if (old) this.kill(old); }
    else { this.fade(k.wet.gain, 0, 1, at); if (old) { this.fade(old.wet.gain, 1, 0, at); this.killAt(old, at + 0.01); } else if (!start) this.fade(D, 1, 0, at); }
    s._kl = k; this.ui(d);
  },
  post(k, e) { k.ev = k.ev.filter(x => x.t < e.t); k.ev.push(e); if (k.ev.length > 64) k.ev.splice(0, 32); k.n.port.postMessage({ k: 'out', id: k.id, f: e.t * k.sr, u: e.u * k.sr, rate: e.rate }); },
  // cambio di velocità all'istante "when"
  rate(k, r, when) { const t = Math.max(when, k.at + 0.0002), e = k.ev[k.ev.length - 1]; let u = this.uAt(k, t); if (when < t) u += (t - when) * (r - e.rate); this.post(k, { t, u, rate: r }); },
  kill(k) { if (!k || k.dead) return; k.dead = true; k.n.port.onmessage = null; k.n.port.postMessage({ k: 'off', id: k.id }); k.n.disconnect(); k.wet.disconnect(); if (this.pool.length < 3) this.pool.push(k.n); else k.n.port.postMessage({ k: 'end' }); },
  killAt(k, t) { if (!k || k.dead) return; k.leaving = true; setTimeout(() => this.kill(k), Math.max(0, (t - ctx.currentTime) * 1000) + 30); },
  // torna il suono diretto, subito o a un istante preciso
  detach(d, when) {
    const s = d.src, k = s && s._kl; this.ui(d); if (!k) return; s._kl = null; const t = Math.max(when || 0, ctx.currentTime + 0.004, k.dead ? 0 : k.at + 0.01);
    if (k.dead) { s._dry.gain.cancelScheduledValues(0); s._dry.gain.value = 1; return; }
    this.fade(k.wet.gain, 1, 0, t); this.fade(s._dry.gain, 0, 1, t); this.killAt(k, t + 0.012);
  },
  // suono diretto -> _dry -> volume della sorgente (_g); il processore entra nello stesso punto, così gli incroci di hands.js valgono per tutti e due
  wire(d, s) {
    if (s._dry) return;
    if (!s._g) { s._g = this.gain(1); s._g.connect(d.ch.gate); }
    s._dry = this.gain(1); s.disconnect(); s.connect(s._dry); s._dry.connect(s._g);
    s.addEventListener('ended', () => { const k = s._kl; if (k && !k.leaving) this.kill(k); });
    // loop acceso, spento o spostato: cambia il brano che deve ancora arrivare al processore
    const P = AudioBufferSourceNode.prototype;
    for (const n of ['loop', 'loopStart', 'loopEnd']) { const D = Object.getOwnPropertyDescriptor(P, n); Object.defineProperty(s, n, { configurable: true, get() { return D.get.call(s); }, set: (v) => { D.set.call(s, v); if (!s._re) { s._re = true; queueMicrotask(() => { s._re = false; if (d.src === s) this.reloop(d); }); } } }); }
  },
  reloop(d) {
    const k = d.src._kl; if (!k || k.dead) return; const now = ctx.currentTime, A = k.loop, B = d.loop ? { ...d.loop } : null, same = A && B && A.end === B.end && A.start === B.start; if (same || (!A && !B)) return;
    const p = d.posAt(now), u = this.uAt(k, now), reach = 0.16 * d.rate + 0.01, left = Math.min(...[A, B].map(L => L && p <= L.end + 1e-4 ? L.end - p : 1e9)); // manca meno di così: il pezzo è già in lavorazione, si riparte da capo
    if (now < k.at || left < reach || (B && B.end - B.start < reach)) return this.attach(d);
    k.loop = B; const z = Math.round(u * k.sr); k.map = k.map.filter(m => m.u < z); k.map.push({ u: z, pos: p + z / k.sr - u, loop: B }); if (k.map.length > 8) k.map.shift();
    const from = Math.min(k.sent, Math.round((u + left) * k.sr) - 64); if (from >= k.sent) return; const to = k.sent; this.send(k, this.piece(k, from, Math.min(to, from + Math.round(k.sr / 2)), { k: 'data', cut: true })); this.feed(k, to);
  },
  // stesso brano con in più la voce separata: il processore resta lui e riceve i canali nuovi
  pass(d, k) {
    const s = d.src; this.wire(d, s); s._dry.gain.setValueAtTime(0, 0); k.wet.disconnect(); k.wet.connect(s._g); s._kl = k; k.buf = d.buffer; const to = k.sent, from = Math.round(this.uAt(k, Math.max(ctx.currentTime, k.at)) * k.sr) - (k.sr > 70000 ? 8192 : 4096);
    k.sent = from; this.send(k, this.piece(k, from, Math.min(to, from + Math.round(k.sr / 2)), { k: 'data', cut: true })); this.feed(k, to);
  }
};
// ---- agganci: vengono dopo quelli di hands.js, quindi stanno all'esterno ----
{
  const P = Deck.prototype, o = { play: P.play, setRate: P.setRate, killSrc: P.killSrc, swapBuffer: P.swapBuffer };
  P.play = function (...a) { const was = this.src, r = o.play.apply(this, a); if (this.src && this.src !== was) { if (this.rateNow === 1) this._klRest = false; Keylock.attach(this); } return r; };
  P.killSrc = function () { const k = this.src && this.src._kl; if (k) Keylock.kill(k); return o.killSrc.call(this); };
  P.swapBuffer = function (nb) {
    const s = this.src, k = s && s._kl; o.swapBuffer.call(this, nb); if (!this.src || this.src === s) return;
    if (k && !k.dead) { s._kl = null; Keylock.pass(this, k); } else Keylock.attach(this);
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
  for (const m of ['commit', 'phaseLock', 'stop', 'finish', 'tick', 'undoSwitch', 'stretch']) { const f = Automix[m]; Automix[m] = function (...a) { Keylock.auto++; try { return f.apply(this, a); } finally { Keylock.auto--; } }; }
}
queueMicrotask(() => { Keylock.init(); if (window.__dj) window.__dj.Keylock = Keylock; });
