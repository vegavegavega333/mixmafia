// ======================= Comandi per mixare a mano =======================
// Piatto con copertina (scratch), effetti e roll sul deck, uscita rapida dal loop, stop tipo vinile, ritorno al BPM originale.
// Si aggancia ai metodi del Deck da fuori, così il motore in app.js resta com'è.

// ---- copertina dai tag: ID3 (MP3, WAV, AIFF), FLAC, MP4/M4A ----
const Cover = {
  async bytes(f, s, e) { return new Uint8Array(await f.slice(s, Math.min(e, f.size)).arrayBuffer()); },
  str(b, o, n) { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(b[o + i]); return s; },
  u32(b, o) { return ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0; },
  async id3(f, at) {
    const h = await this.bytes(f, at, at + 10); if (this.str(h, 0, 3) !== 'ID3') return null;
    const ver = h[3], size = (h[6] << 21) | (h[7] << 14) | (h[8] << 7) | h[9];
    let b = await this.bytes(f, at + 10, at + 10 + Math.min(size, 16e6));
    if ((h[5] & 0x80) && ver < 4) { const o = new Uint8Array(b.length); let n = 0; for (let i = 0; i < b.length; i++) { o[n++] = b[i]; if (b[i] === 0xFF && b[i + 1] === 0) i++; } b = o.subarray(0, n); }
    const old = ver === 2, hl = old ? 6 : 10; let p = 0;
    if (!old && (h[5] & 0x40)) p = ver === 4 ? (b[0] << 21) | (b[1] << 14) | (b[2] << 7) | b[3] : this.u32(b, 0) + 4;
    while (p + hl < b.length && b[p]) {
      const id = this.str(b, p, old ? 3 : 4);
      const n = old ? (b[p + 3] << 16) | (b[p + 4] << 8) | b[p + 5] : ver === 4 ? (b[p + 4] << 21) | (b[p + 5] << 14) | (b[p + 6] << 7) | b[p + 7] : this.u32(b, p + 4);
      if (n <= 0 || p + hl + n > b.length) break;
      if (id === 'APIC' || id === 'PIC') {
        // salta intestazione e descrizione cercando l'inizio vero dell'immagine
        const d = b.subarray(p + hl, p + hl + n);
        for (let i = 0; i < Math.min(d.length - 4, 1024); i++) if ((d[i] === 0xFF && d[i + 1] === 0xD8 && d[i + 2] === 0xFF) || (d[i] === 0x89 && d[i + 1] === 0x50 && d[i + 2] === 0x4E) || (this.str(d, i, 4) === 'RIFF' && this.str(d, i + 8, 4) === 'WEBP')) return d.subarray(i);
      }
      p += hl + n;
    }
    return null;
  },
  // blocco dei metadati FLAC: 6 = immagine, gli altri tornano interi (4 = scritte come titolo e genere)
  async flac(f, want = 6) {
    let p = 4;
    for (let k = 0; k < 64 && p < f.size; k++) {
      const h = await this.bytes(f, p, p + 4), n = (h[1] << 16) | (h[2] << 8) | h[3];
      if (want !== 6 && (h[0] & 127) === want) return this.bytes(f, p + 4, p + 4 + n);
      if (want === 6 && (h[0] & 127) === 6) { const b = await this.bytes(f, p + 4, p + 4 + n); let o = 4; o += 4 + this.u32(b, o); o += 4 + this.u32(b, o); o += 16; return b.subarray(o + 4, o + 4 + this.u32(b, o)); }
      if (h[0] & 128) break; p += 4 + n;
    }
    return null;
  },
  async mp4(f, atom = 'covr') {
    const find = async (s, e, path) => {
      while (s + 8 <= e) {
        const h = await this.bytes(f, s, s + 16); let n = this.u32(h, 0), hl = 8; if (n === 1) { n = this.u32(h, 8) * 4294967296 + this.u32(h, 12); hl = 16; } if (!n) n = e - s; if (n < 8) return null;
        if (this.str(h, 4, 4) === path[0]) { const a = s + hl + (path[0] === 'meta' ? 4 : 0); return path.length === 1 ? [a, s + n] : find(a, s + n, path.slice(1)); }
        s += n;
      }
      return null;
    };
    const r = await find(0, f.size, ['moov', 'udta', 'meta', 'ilst', atom, 'data']);
    return r ? this.bytes(f, r[0] + 8, r[1]) : null;
  },
  async chunks(f, le, use = (p) => this.id3(f, p), other = null) {
    let p = 12;
    for (let k = 0; k < 64 && p + 8 < f.size; k++) {
      const h = await this.bytes(f, p, p + 8), n = le ? (h[4] | (h[5] << 8) | (h[6] << 16) | (h[7] << 24)) >>> 0 : this.u32(h, 4);
      if (/^id3 $/i.test(this.str(h, 0, 4))) return use(p + 8);
      if (other) await other(this.str(h, 0, 4), p + 8, n);
      p += 8 + n + (n & 1);
    }
    return null;
  },
  // miniatura leggera (256 px): l'indirizzo resta in t.cover, null se il brano non ha copertina
  get(t) { return t._coverP || (t._coverP = this.read(t)); },
  // t.cover si scrive solo alla fine: le righe disegnate mentre si legge devono sapere che la copertina sta arrivando
  async read(t) {
    let u = null;
    try {
      const h = await this.bytes(t.file, 0, 12), s = this.str(h, 0, 4);
      const raw = s.startsWith('ID3') ? await this.id3(t.file, 0) : s === 'fLaC' ? await this.flac(t.file) : this.str(h, 4, 4) === 'ftyp' ? await this.mp4(t.file) : s === 'RIFF' ? await this.chunks(t.file, true) : s === 'FORM' ? await this.chunks(t.file, false) : null;
      if (!raw || !raw.length) return (t.cover = null);
      const im = await createImageBitmap(new Blob([raw])), S = 256, c = document.createElement('canvas'); c.width = c.height = S;
      const k = Math.min(im.width, im.height); c.getContext('2d').drawImage(im, (im.width - k) / 2, (im.height - k) / 2, k, k, 0, 0, S, S); im.close();
      const bl = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86));
      u = bl ? URL.createObjectURL(bl) : null;
    } catch (e) { /* copertina illeggibile: resta il disco liscio */ }
    return (t.cover = u);
  }
};

// ---- lettore del piatto: legge un pezzo del brano avanti e indietro seguendo la mano, come la puntina sul vinile ----
// La mano arriva a passi: un mouse 60-1000 volte al secondo e a pixel interi, una console ogni 2-4 ms, il socio in rete ogni 50. Seguire i passi
// così come sono fa tremare la velocità, e il suono gratta "a scatti". Qui ogni passo si distende sul tempo che passa fra uno e l'altro (iv) e poi si liscia.
const SCRATCH_SRC = `
const SZ = 8, SR = 256, ST = new Float32Array(SZ * SR + 2);
for (let i = 0; i <= SZ * SR; i++) { const x = i / SR; ST[i] = (x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1) * (0.5 + 0.5 * Math.cos(Math.PI * i / (SZ * SR))); }
class MMScratch extends AudioWorkletProcessor {
  constructor() { super(); this.on = 0; this.p = 0; this.v = 0; this.T = 0; this.g = 1; this.w = null; this.w0 = 190 / sampleRate; this.k = new Float32Array(260);
    this.port.onmessage = (e) => { const m = e.data;
      if (m.k === 'start') {
        this.w = m.win; this.f0 = Math.round(m.when * sampleRate); this.p = m.pos * sampleRate; this.v = m.rate; this.g = this.vol(m.rate); this.end = null; this.on = 1;
        // la mano ferma il disco: la velocità scende a zero senza rimbalzare indietro
        this.off = 2 * m.rate / this.w0; this.T = this.R = this.Q = this.p + this.off; this.dR = 0; this.nR = 0; this.iv = 0.008 * sampleRate; this.last = -1e9;
      }
      else if (m.k === 'win') this.w = m.win;
      else if (m.k === 'to') {
        const f = Math.max(currentFrame, this.f0), q = f - this.last; this.T = m.pos * sampleRate + this.off;
        if (q > 0 || this.last < 0) { if (q < 0.09 * sampleRate) this.iv += (q - this.iv) * (q < this.iv ? 0.7 : 0.1); this.last = f; this.nR = Math.max(128, Math.round(this.iv * 1.1)); }
        this.dR = (this.T - this.R) / Math.max(1, this.nR);
      }
      else if (m.k === 'stop') this.on = 0;
      else if (m.k === 'rel' && this.on) {
        // si lascia il disco: torna a girare in 70 ms. Se è stato lanciato ci mette di più, e si sente la corsa che si spegne
        const N = Math.round((0.07 + Math.min(0.35, Math.max(0, Math.abs(this.v - m.rate) - 2.5) * 0.06)) * sampleRate), C = Math.round(0.04 * sampleRate), f = Math.max(currentFrame, this.f0);
        this.end = { v0: this.v, r: m.rate, n: 0, N, last: N + C, play: m.play, f };
        const q = this.p + N * this.v + (m.rate - this.v) * (N + 1) / 2 + C * m.rate;
        this.port.postMessage({ id: m.id, when: (f + N + C) / sampleRate, pos: q / sampleRate });
      } }; }
  // più il disco va piano, più il suono è debole: sul vinile la puntina dà tanto segnale quanto corre
  vol(v) { return Math.min(1, Math.abs(v) * 1.9) ** 0.8; }
  process(_, outs) {
    const o = outs[0]; if (!this.on || !this.w) return true;
    const W = this.w, nc = W.ch.length, len = W.ch[0].length, w0 = this.w0, E = this.end, X = Math.round(0.005 * sampleRate), K = this.k, no = Math.max(2, nc);
    for (let i = 0; i < o[0].length; i++) {
      const f = currentFrame + i; if (f < this.f0) continue;
      let tg;
      if (E) {
        if (f < E.f) continue;
        if (E.n >= E.last + X) { this.on = 0; break; }
        if (E.n < E.N) this.v = E.v0 + (E.r - E.v0) * (E.n + 1) / E.N; else this.v = E.r;
        E.n++; tg = E.play ? 1 : 0;
      } else {
        if (this.nR > 0) { this.nR--; this.R += this.dR; if (!this.nR) this.R = this.T; }
        this.Q += (this.R - this.Q) / (1 + this.iv * 0.7);
        this.v += w0 * w0 * (this.Q - this.p) - 2 * w0 * this.v;
        if (this.v > 14) this.v = 14; else if (this.v < -14) this.v = -14;
        tg = this.vol(this.v);
      }
      this.g += (tg - this.g) * 0.004;
      // incrocio di 5 ms con la sorgente del deck, all'inizio e alla fine: niente click
      const xf = Math.min(1, (f - this.f0) / X) * (E && E.n > E.last ? 1 - (E.n - E.last) / X : 1);
      // quando il disco corre gli alti salgono oltre quello che si può riprodurre e tornano giù come fischi: il filtro li toglie prima (taglio = 1/velocità)
      const x = this.p - W.s0, a = Math.abs(this.v), c = a > 1.05 ? 1 / a : 1, H = SZ / c, j0 = Math.ceil(x - H), n = Math.min(259, Math.floor(x + H) - j0 + 1), G = xf * this.g;
      if (j0 >= 0 && j0 + n < len && G > 1e-5) {
        const u = c * SR; for (let j = 0; j < n; j++) { const q = Math.abs(x - j0 - j) * u, k = q | 0; K[j] = k < SZ * SR ? (ST[k] + (ST[k + 1] - ST[k]) * (q - k)) * c * G : 0; }
        for (let ch = 0; ch < no; ch++) { const b = W.ch[ch < nc ? ch : 0]; let y = 0; for (let j = 0; j < n; j++) y += b[j0 + j] * K[j]; o[ch][i] = y; }
      }
      this.p += this.v;
    }
    return true;
  }
}
registerProcessor('mm-scratch', MMScratch);
// Crush: meno campioni al secondo e meno bit, come i vecchi campionatori
class MMCrush extends AudioWorkletProcessor {
  constructor() { super(); this.h = 1; this.q = 2048; this.n = 0; this.y = [0, 0]; this.on = 1; this.port.onmessage = (e) => { if (e.data.end) this.on = 0; else { this.h = e.data.h; this.q = e.data.q; } }; }
  process(ins, outs) {
    const i = ins[0], o = outs[0]; if (!this.on) return false;
    for (let k = 0; k < o[0].length; k++) { this.n++; if (this.n >= this.h) { this.n -= this.h; for (let c = 0; c < 2; c++) { const x = i[c] || i[0]; this.y[c] = x ? Math.round(x[k] * this.q) / this.q : 0; } } for (let c = 0; c < o.length; c++) o[c][k] = this.y[c]; }
    return true;
  }
}
registerProcessor('mm-crush', MMCrush);`;

// nomi come sulle console: quasi tutti dai manuali Denon (Prime 2 e Engine DJ), Dub Echo e Noise da Pioneer DJM. Gli id non cambiano mai: ci sono salvate sopra le regolazioni
const HAND_FX = [['echo', 'Echo'], ['delay', 'Delay'], ['pingpong', 'Ping Pong'], ['dub', 'Dub Echo'], ['echoout', 'Echo Out'], ['reverb', 'Reverb'], ['hall', 'Hall'], ['rise', 'Reverb Rise'], ['flanger', 'Flanger'], ['phaser', 'Phaser'], ['wah', 'LFO Filter'], ['gate', 'Auto Gate'], ['crush', 'Crush'], ['revroll', 'Rev. Roll'], ['break', 'Beat Break'], ['noise', 'Noise']];
const HAND_FX_OLD = ['echo', 'reverb', 'flanger', 'phaser', 'gate', 'wah', 'crush']; // fino alla 0.1.7x si salvava il numero e non l'id
// Beat Break: quale mezzo beat della battuta suona in ognuno degli otto posti
const BREAKS = [[0, 1, 0, 1, 4, 5, 4, 4], [0, 0, 2, 3, 0, 0, 6, 7], [0, 1, 2, 2, 4, 1, 6, 6], [0, 3, 2, 3, 4, 4, 4, 7]];
const HAND_BEATS = [[0.25, '¼'], [0.5, '½'], [0.75, '¾'], [1, '1'], [2, '2'], [4, '4']];
const HAND_LOOPS = [[0.5, '1/2'], [1, '1'], [2, '2'], [4, '4'], [8, '8'], [16, '16'], [32, '32']];
const HAND_ROLLS = [[0.0625, '1/16'], [0.125, '1/8'], [0.25, '1/4'], [0.5, '1/2'], [1, '1'], [2, '2']];
const BRAKE_STEPS = [0, 0.5, 1, 2, 4];
const TURN = 1.8; // secondi di musica per giro, come un 33 giri

// ---- unità effetti del deck: sta dopo il volume del canale, quindi la coda dell'echo resta quando chiudi il fader ----
class HandFx {
  constructor(d) {
    this.d = d; this.on = false; this.cur = null; this.sel = 0; this.beat = 1; this.amt = 0.5; this.song = null; // song = scelta su misura del brano (SongFx)
    this.dry = ctx.createGain(); d.ch.fader.disconnect(d.ch.xf); d.ch.fader.connect(this.dry); this.dry.connect(d.ch.xf);
  }
  beatSec() { const d = this.d; return d.a ? d.a.beatLen / Math.max(0.3, d.rate) : 0.5; }
  build(id) {
    const c = ctx, inp = c.createGain(), out = c.createGain(), nodes = [inp, out], src = [], N = (n) => { nodes.push(n); return n; };
    const chain = (...a) => { for (let i = 1; i < a.length; i++) a[i - 1].connect(a[i]); return a[a.length - 1]; };
    const osc = (f, depth, param) => { const o = c.createOscillator(), g = N(c.createGain()); o.frequency.value = f; g.gain.value = depth; o.connect(g); g.connect(param); o.start(); src.push(o); return o; };
    const bi = (type, f, q) => { const b = N(c.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q == null ? 0.7 : q; return b; };
    const to = (p, v, tc) => p.setTargetAtTime(v, c.currentTime, tc || 0.015);
    // si entra in dolcezza: collegare un effetto a metà d'onda faceva uno scatto, che poi echi e flanger ripetevano
    out.gain.value = 0; inp.gain.value = 0; inp.gain.setValueAtTime(0, c.currentTime); inp.gain.linearRampToValueAtTime(1, c.currentTime + 0.012);
    const u = { id, inp, out, nodes, src, tail: 0.15, dry: () => 1, set: () => { }, lfo: null };
    const time = (m = 1) => clamp(this.beatSec() * this.beat * m, 0.03, 5.9), soft = () => { const w = N(c.createWaveShaper()), cu = new Float32Array(1025); for (let i = 0; i < 1025; i++) cu[i] = Math.tanh((i / 512 - 1) * 1.6) / 1.6; w.curve = cu; return w; }; // satura piano: le ripetizioni non scappano mai di volume
    // sinistra e destra separate, per gli effetti che si allargano
    const wide = (make) => { const sp = N(c.createChannelSplitter(2)), mg = N(c.createChannelMerger(2)), r = [0, 1].map(k => { const [a, z, more] = make(k); sp.connect(a, k); z.connect(mg, 0, k); return more; }); inp.channelCount = 2; inp.channelCountMode = 'explicit'; inp.connect(sp); mg.connect(out); return r; };
    const room = (q) => { const cv = N(c.createConvolver()); cv.buffer = SongFx.ir(this.d, q || { rt: 2, pre: 0.025, lp: 7000 }); return cv; }, song = this.song || {};
    if (id === 'echo' || id === 'dub') {
      const dub = id === 'dub', dl = N(c.createDelay(6)), fb = N(c.createGain()), hp = bi('highpass', dub ? 260 : 180), lp = bi('lowpass', dub ? 2400 : 7000);
      chain(inp, dl, hp, lp, out); chain(lp, fb, soft(), dl); u.tail = dub ? 12 : 9; dl.delayTime.value = time(); if (dub) osc(0.45, 0.0009, dl.delayTime);
      u.set = (a) => { to(out.gain, dub ? 0.5 + a * 0.6 : 0.35 + a * 0.6); to(fb.gain, dub ? 0.5 + a * 0.4 : 0.3 + a * 0.5); to(dl.delayTime, time(), 0.05); };
    } else if (id === 'delay') {
      const dl = N(c.createDelay(6)); chain(inp, dl, bi('highpass', 120), out); dl.delayTime.value = time(); u.tail = 6;
      u.set = (a) => { to(out.gain, 0.3 + a * 0.65); to(dl.delayTime, time(), 0.05); };
    } else if (id === 'pingpong') {
      const m = N(c.createGain()), l = N(c.createDelay(6)), r = N(c.createDelay(6)), fb = N(c.createGain()), mg = N(c.createChannelMerger(2)); m.channelCount = 1; m.channelCountMode = 'explicit';
      chain(inp, m, bi('highpass', 200), l, bi('lowpass', 7500), r, fb, soft(), l); l.connect(mg, 0, 0); r.connect(mg, 0, 1); mg.connect(out); l.delayTime.value = r.delayTime.value = time(); u.tail = 10;
      u.set = (a) => { to(out.gain, 0.45 + a * 0.75); to(fb.gain, 0.25 + a * 0.5); to(l.delayTime, time(), 0.05); to(r.delayTime, time(), 0.05); };
    } else if (id === 'echoout') {
      // prende l'ultimo beat, poi il brano tace e restano le ripetizioni. Rispegnendolo il brano rientra dove sarebbe arrivato
      const d = this.d, now = c.currentTime, cap = N(c.createGain()), dl = N(c.createDelay(6)), fb = N(c.createGain()); u.tail = 9;
      u.cut = d.playing && d.a && !d.loop ? d.timeAtPos(d.posOfBeat(Math.ceil(d.beatOf(d.pos) + 0.5))) : now + this.beatSec(); dl.delayTime.value = time();
      chain(inp, cap, dl, bi('highpass', 160), bi('lowpass', 8000), out); chain(dl, fb, soft(), dl); cap.gain.setTargetAtTime(0, u.cut, 0.003); this.dry.gain.cancelScheduledValues(now); this.dry.gain.setTargetAtTime(0, u.cut, 0.003);
      u.dry = () => c.currentTime < u.cut ? null : 0; u.set = (a) => { to(out.gain, 0.95); to(fb.gain, 0.5 + a * 0.42); };
    } else if (id === 'reverb') {
      chain(inp, bi('highpass', 200), room(song.ir), out); u.tail = 4;
      u.dry = (a) => 1 - a * a * 0.3; u.set = (a) => to(out.gain, a * 1.7);
    } else if (id === 'hall') {
      // ripetizioni che si sciolgono in una sala grande
      const dl = N(c.createDelay(6)), fb = N(c.createGain()), pre = N(c.createGain()); chain(inp, bi('highpass', 220), pre, room(song.ir), out); chain(pre, dl, fb, soft(), pre); dl.delayTime.value = time(); u.tail = 9;
      u.dry = (a) => 1 - a * a * 0.3; u.set = (a) => { to(out.gain, a * 1.35); to(fb.gain, 0.2 + a * 0.35); to(dl.delayTime, time(), 0.05); };
    } else if (id === 'rise') {
      // cresce e toglie i bassi fino al drop (o alla fine della frase), poi si apre di colpo
      const d = this.d, lo = N(c.createGain()), k0 = d.a ? d.beatOf(d.pos) : 0, dr = d.a ? SongFx.drop(d.a, k0 + 1, k0 + 40) : null; u.tail = 4; lo.gain.value = 0;
      chain(inp, bi('highpass', 250), room(song.ir), out); chain(inp, bi('lowpass', 180, 0.5), lo); lo.connect(d.ch.xf);
      const kE = dr != null ? dr : d.a ? d.a.phraseOffset + Math.ceil((k0 + 6 - d.a.phraseOffset) / 16) * 16 : 16; let x = 0; out.gain.value = 0;
      u.dry = (a) => 1 - a * x * 0.5; u.set = (a) => { to(out.gain, a * (2.6 - a * 0.6) * Math.pow(x, 1.4), 0.05); to(lo.gain, -Math.min(1, a * 1.3) * x, 0.05); };
      u.off = () => to(lo.gain, 0);
      u.poll = () => { if (!d.playing || !d.a) return; const k = d.beatOf(d.pos); if (k >= kE - 0.03) { u.tail = 0.4; this.stop(); return Hands.uiDeck(d); } x = clamp((k - k0) / (kE - k0), 0, 1); this.apply(); };
    } else if (id === 'flanger') {
      // i due lati si muovono in direzioni opposte
      const w = wide((k) => { const dl = N(c.createDelay(0.05)), fb = N(c.createGain()); dl.delayTime.value = 0.004; chain(dl, fb, dl); return [dl, dl, { fb, dl, k }]; });
      const os = w.map(x => osc(0.25, x.k ? -0.0032 : 0.0032, x.dl.delayTime)); u.dry = (a) => 1 - a * 0.25;
      u.set = (a) => { to(out.gain, a * 0.8); w.forEach(x => to(x.fb.gain, a * 0.72)); os.forEach(o => to(o.frequency, 1 / (this.beatSec() * this.beat * 4))); };
    } else if (id === 'phaser') {
      const w = wide((k) => { const ap = [350, 700, 1400, 2800, 4200, 5600].map(f => bi('allpass', f, 0.6)), fb = N(c.createGain()); chain(...ap); chain(ap[5], fb, ap[0]); return [ap[0], ap[5], { ap, fb, k }]; });
      const o = c.createOscillator(); o.frequency.value = 0.25; o.start(); src.push(o); w.forEach(x => { const g = N(c.createGain()); g.gain.value = x.k ? -1500 : 1500; o.connect(g); x.ap.forEach(b => g.connect(b.detune)); }); u.dry = (a) => 1 - a * 0.4;
      u.set = (a) => { to(out.gain, a * 0.65); w.forEach(x => to(x.fb.gain, a * 0.6)); to(o.frequency, 1 / (this.beatSec() * this.beat * 4)); };
    } else if (id === 'revroll' || id === 'break') this.slices(u, id, N, to);
    else if (id === 'noise') {
      // soffio che sale a tempo; passa dal fader del canale come il brano
      const n = c.createBufferSource(), b = c.createBuffer(2, c.sampleRate * 2, c.sampleRate), f = bi('bandpass', 500, 0.8), am = N(c.createGain()), dep = N(c.createGain()), da = N(c.createGain()); for (let k = 0; k < 2; k++) { const x = b.getChannelData(k); for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1; }
      n.buffer = b; n.loop = true; n.start(); src.push(n); am.gain.value = 0; dep.gain.value = 5400; da.gain.value = 1; chain(n, f, am, out); dep.connect(f.detune); dep.connect(da); da.gain.value = 1 / 5400; da.connect(am.gain); out.gain.value = 0;
      u.mul = 4; u.lfo = { to: dep, shape: (x) => x < 0.985 ? x : (1 - x) / 0.015 }; u.post = false; u.set = (a) => to(out.gain, this.d.playing ? a * 0.7 : 0); u.poll = () => u.set(this.amt);
    } else if (id === 'gate' && this.song) {
      // su misura: toglie solo sopra i 150 Hz (cassa e 808 restano) seguendo il ritmo del brano. Parte e finisce sul beat scelto
      const h = bi('highpass', 150, 0.5), g = N(c.createGain()), dep = N(c.createGain()); g.gain.value = 0; out.gain.value = 0; chain(inp, h, g, out); dep.connect(g.gain);
      Object.assign(u, SongFx.gatePoint(this.d)); const pat = this.song.pat ? SongFx.pattern(this.d, u.from).p : null; u.period = pat ? 4 : this.beat;
      u.set = (a) => to(out.gain, -Math.min(1, a * 1.25));
      const st = (this.d.a.beatLen / 4) * 1000, sm = (x, ms) => clamp(x * st / ms, 0, 1); // rampe in ms: 3 per aprire, 9 per chiudere
      u.lfo = { to: dep, shape: pat ? (x) => { const i = Math.floor(x * 16) % 16, f = x * 16 - i, on = pat[i] === 'x', pr = pat[(i + 15) % 16] === 'x'; return on ? (pr ? 0 : 1 - sm(f, 3)) : (pr ? sm(f, 9) : 1); } : (x) => 1 - (x < 0.5 ? Math.min(1, x * 60, (0.5 - x) * 60) : 0) };
    } else if (id === 'gate') {
      const g = N(c.createGain()), dep = N(c.createGain()); g.gain.value = 0; chain(inp, g, out); dep.connect(g.gain); dep.gain.value = 1;
      u.dry = (a) => 1 - Math.min(1, a * 1.25); u.set = (a) => to(out.gain, Math.min(1, a * 1.25)); u.lfo = { to: dep, shape: (x) => x < 0.5 ? Math.min(1, x * 60, (0.5 - x) * 60) : 0 };
    } else if (id === 'wah') {
      // tutto il suono passa dal filtro: la quantità dice quanto scende (fino alla nota del brano)
      const f = bi('lowpass', 12000, 6), dep = N(c.createGain()); chain(inp, f, out); dep.connect(f.detune); dep.gain.value = 0; out.gain.value = 0;
      u.dry = () => 0; u.set = (a) => { const lo = 12000 * Math.pow((song.f || 260) / 12000, Math.min(1, a * 1.25)); to(out.gain, 0.9); to(f.frequency, lo); to(dep.gain, 1200 * Math.log2(12000 / lo)); }; const sm = bi('lowpass', 40, 0); sm.connect(dep); u.lfo = { to: sm, shape: (x) => 0.5 - 0.5 * Math.cos(2 * Math.PI * x) }; // l'onda entra morbida anche se si parte a metà giro
    } else if (Hands.ok) {
      const w = N(new AudioWorkletNode(c, 'mm-crush', { outputChannelCount: [2] })), lp = bi('lowpass', 16000); chain(inp, w, lp, out); out.gain.value = 0; u.kill = () => w.port.postMessage({ end: 1 });
      u.dry = () => 0; u.set = (a) => { to(out.gain, 0.95); w.port.postMessage({ h: 1 + a * a * 14, q: Math.pow(2, 11 - 8 * a) }); to(lp.frequency, 16000 - a * 9000); };
    } else {
      const ws = N(c.createWaveShaper()), lp = bi('lowpass', 9000); chain(inp, ws, lp, out); u.dry = (a) => 1 - Math.min(1, a * 1.6);
      u.set = (a) => { to(out.gain, Math.min(1, a * 1.6) * 0.8); const st = Math.round(28 - a * 24); if (u.st !== st) { u.st = st; const cu = new Float32Array(4097); for (let i = 0; i < 4097; i++) cu[i] = Math.round((i / 2048 - 1) * st) / st; ws.curve = cu; } to(lp.frequency, 11000 - a * 7000); };
    }
    if (u.post !== false) this.d.ch.fader.connect(inp); out.connect(u.post === false ? this.d.ch.fader : this.d.ch.xf);
    return u;
  }
  // ---- Rev. Roll e Beat Break: il brano scorre in silenzio e al suo posto suonano pezzi ricomposti, sempre sulla griglia. Passano dagli stessi filtri del deck ----
  slices(u, id, N, to) {
    const d = this.d, c = ctx, bus = N(c.createGain()); bus.connect(d.ch.gate); u.post = null; u.tail = 0.1; bus.gain.value = 1;
    const level = () => Math.min(1, this.amt * 1.25), ramp = Math.round(0.003 * c.sampleRate); let q = [], k = null, t = 0, was = null, bar = 0, rev = null, revR = 1, revOf = null;
    // con la tonalità bloccata i pezzi si allungano o si accorciano prima di suonare, e poi vanno a velocità originale
    const own = () => typeof Keylock !== 'undefined' && Keylock.holds(d) ? d.rate : 1;
    // copia i pezzi [beat di partenza, lunghezza in beat] uno dietro l'altro, con bordi di 3 ms
    const make = (list, back, r = 1) => {
      const b = d.buffer, a = d.a, sr = b.sampleRate, L = list.map(x => Math.round(x[1] * a.beatLen * sr / r)), o = c.createBuffer(b.numberOfChannels, Math.max(1, L.reduce((x, y) => x + y, 0)), sr), X = [...Array(b.numberOfChannels)].map((_, ch) => b.getChannelData(ch)); let at = 0;
      list.forEach((p, i) => {
        const s0 = Math.round(gPosOfBeat(a, p[0]) * sr), n = L[i], cut = r === 1 ? [[0, s0]] : stretch(X, s0, n, r, sr), F = Math.round(0.008 * sr);
        X.forEach((s, ch) => { const y = o.getChannelData(ch); cut.forEach(([from, src], m) => { const to = m + 1 < cut.length ? cut[m + 1][0] + F : n; for (let j = from; j < to; j++) { const w = (m ? Math.min(1, (j - from) / F) : 1) * (m + 1 < cut.length ? Math.min(1, (to - j) / F) : 1); y[at + (back ? n - 1 - j : j)] += (s[src + j - from] || 0) * w * Math.min(1, j / ramp, (n - j) / ramp); } }); }); at += n;
      });
      return o;
    };
    // pezzo di n campioni da uno lungo n*r: letture a velocità originale che ogni 90 ms si rimettono in pari dove l'onda combacia
    const stretch = (X, s0, n, r, sr) => {
      const out = [[0, s0]], H = Math.round(0.09 * sr), W = Math.round(0.006 * sr), F = Math.round(0.008 * sr); let from = 0, src = s0;
      for (let j = H; j + H * 0.6 < n; j += H) {
        const go = src + j - from, want = s0 + j * r; let bc = want, bs = -9;
        for (let q = -W; q <= W; q += 3) { const z = Math.round(want + q); let xy = 0, yy = 1e-9, xx = 1e-9; for (let k = 0; k < F * 2; k += 4) { const x = X[0][go + k] || 0, y = X[0][z + k] || 0; xy += x * y; xx += x * x; yy += y * y; } const v = xy / Math.sqrt(xx * yy); if (v > bs) { bs = v; bc = z; } }
        out.push([j, Math.round(bc)]); from = j; src = Math.round(bc);
      }
      return out;
    };
    const mute = (when) => { const s = d.src; if (!s || !s._g) return; s._mute = 1 - level(); if (s !== was || when == null) s._g.gain.setTargetAtTime(s._mute, when || c.currentTime, 0.003); was = s; };
    const clear = () => { const n = c.currentTime; for (const x of q) { x.g.gain.cancelScheduledValues(n); x.g.gain.setTargetAtTime(0, n, 0.003); try { x.s.stop(n + 0.03); } catch (e) { } } q = []; k = null; };
    u.halt = clear;
    u.set = () => { if (k != null) mute(); for (const x of q) x.g.gain.setTargetAtTime(level(), c.currentTime, 0.01); };
    u.speed = (r) => { for (const x of q) x.s.playbackRate.setValueAtTime(r / x.r, c.currentTime); };
    u.poll = () => {
      const now = c.currentTime, tr = Automix.trans; if (tr && (tr.O === d || tr.I === d)) { this.stop(); return Hands.uiDeck(d); }
      if (!d.playing || !d.a || !d.src || d.scr) { if (k != null) clear(); was = null; return; }
      if (k == null) { const g = Math.min(0.5, this.beat); k = Math.ceil((d.beatOf(d.posAt(now + 0.012)) - 0.02) / g) * g; t = d.loop ? now + 0.012 : Math.max(now + 0.005, d.timeAtPos(d.posOfBeat(k))); rev = null; was = null; u.k0 = k; }
      if (d.src !== was) mute(Math.max(now, t));
      while (t < now + 0.25) {
        const r = own(); let b, len; // Rev. Roll: l'ultimo pezzo al contrario. Beat Break: la battuta rimescolata a mezzi beat
        if (id === 'revroll') { len = this.beat; if (!rev) revOf = [[k - len, len]]; if (!rev || r !== revR) { rev = make(revOf, true, r); revR = r; } b = rev; }
        else { const o = d.a.barOffset, b0 = o + Math.floor((k - o) / 4 + 1e-6) * 4, j = Math.round((k - b0) * 2), P = BREAKS[bar++ % BREAKS.length]; len = 4 - j / 2; b = make(P.slice(j).map(x => [b0 + x / 2, 0.5]), false, r); }
        const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = d.rate / r; g.gain.value = level(); s.connect(g); g.connect(bus); s.start(t); const x = { s, g, r }; q.push(x); s.onended = () => { q = q.filter(y => y !== x); s.disconnect(); setTimeout(() => g.disconnect(), 50); };
        k += len; t = d.loop ? t + len * d.a.beatLen / d.rate : d.timeAtPos(d.posOfBeat(k));
      }
    };
    d._slice = true;
    u.off = () => { d._slice = false; clear(); const s = d.src; if (s && s._g) { s._mute = null; s._g.gain.cancelScheduledValues(c.currentTime); s._g.gain.setTargetAtTime(1, c.currentTime, 0.004); } };
  }
  // onda a tempo: scritta in "secondi di brano", così basta seguirne la velocità e resta sul beat
  lock(resume) {
    const u = this.cur, d = this.d; if (u && u.halt) { if (d.src) d.src._mute = 1 - Math.min(1, this.amt * 1.25); u.halt(); u.poll(); return; } if (!u || !u.lfo) return;
    let when = ctx.currentTime + 0.01; const T = u.period || this.beat * (u.mul || 1);
    if (u.lfoSrc) { try { u.lfoSrc.stop(); } catch (e) { } u.lfoSrc.disconnect(); u.lfoSrc = null; }
    if (u.period) {
      u.stopAt = null; if (!d.playing || !d.a) return;
      if (resume) Object.assign(u, u.from == null ? { end: SongFx.gatePoint(d).end } : SongFx.gatePoint(d)); // il brano è saltato altrove: punto ricalcolato
      if (u.from != null) { const at = d.loop ? 0 : d.timeAtPos(d.posOfBeat(u.from)); if (at - when > 0.2) return; when = Math.max(when, at); u.from = null; }
    }
    const sr = ctx.sampleRate, P = (d.a ? d.a.beatLen : 0.5) * T, n = Math.max(64, Math.round(P * sr)), b = ctx.createBuffer(1, n, sr), x = b.getChannelData(0);
    for (let i = 0; i < n; i++) x[i] = u.lfo.shape(i / n);
    const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(u.lfo.to);
    const k = d.a ? (d.beatOf(d.posAt(when)) - (T >= 4 ? d.a.barOffset : 0)) / T : 0; s.playbackRate.value = Math.max(0.05, d.rate); s.start(when, (k - Math.floor(k)) * P); u.lfoSrc = s; u.lfoRate = d.rate;
  }
  apply() { const u = this.cur; if (!u) return; u.set(this.amt); const y = u.dry(this.amt); if (y != null) this.dry.gain.setTargetAtTime(y, ctx.currentTime, 0.012); }
  // gate su misura: attacca quando arriva il punto scelto e si apre esattamente sul drop
  watch() {
    const u = this.cur, d = this.d; if (!u || !u.period || !d.playing || !d.a) return;
    if (u.from != null) return this.lock();
    if (u.end == null || d.loop) return; const at = d.timeAtPos(d.posOfBeat(u.end)), now = ctx.currentTime;
    if (at < now - 0.03) { this.stop(); Hands.uiDeck(d); } else if (at - now < 0.15 && !u.stopAt && u.lfoSrc) { u.stopAt = at; u.lfoSrc.stop(Math.max(now, at - 0.004)); }
  }
  get armed() { return !!(this.cur && this.cur.from != null); }
  now() { const u = this.cur, d = this.d; if (this.armed && d.playing) { u.from = Math.ceil(d.beatOf(d.pos) * 2 + 0.1) / 2; this.lock(); } } // tenuto premuto: subito, sul prossimo mezzo beat
  start() {
    if (this.on) return; this.fit(); this.on = true; const u = this.cur = this.build(HAND_FX[this.sel][0]); if (u.poll || (this.song && u.id === 'gate')) this.tm = setInterval(() => u.poll ? u.poll() : this.watch(), 40); this.lock(); this.apply(); SetMemory.note(this.d.id, 'echo');
  }
  stop() {
    if (!this.on) return; this.on = false; clearInterval(this.tm); const u = this.cur, now = ctx.currentTime; this.cur = null; if (u.off) u.off();
    this.dry.gain.cancelScheduledValues(now); this.dry.gain.setTargetAtTime(1, now, 0.012); u.inp.gain.setTargetAtTime(0, now, 0.01);
    if (u.tail < 1) u.out.gain.setTargetAtTime(0, now, 0.012);
    setTimeout(() => { if (u.kill) u.kill(); for (const s of u.src) { try { s.stop(); } catch (e) { } s.disconnect(); } if (u.lfoSrc) { try { u.lfoSrc.stop(); } catch (e) { } u.lfoSrc.disconnect(); } try { this.d.ch.fader.disconnect(u.inp); } catch (e) { } u.nodes.forEach(n => n.disconnect()); }, u.tail * 1000 + 100);
  }
  // prende tempo, quantità e carattere consigliati per il brano (o quelli lasciati a mano l'ultima volta)
  fit(idle) {
    const s = Hands.auto ? SongFx.fx(this.d, HAND_FX[this.sel][0], idle) : null; this.song = s;
    if (s) { this.amt = s.amt; this.beat = s.beat; } else { const m = Hands.S[this.d.id].man; this.amt = m.amt; this.beat = m.beat; }
  }
  halt() { if (this.cur && this.cur.halt) this.cur.halt(); }
  change(fn) { const was = this.on; if (was) this.stop(); fn(); if (was) this.start(); }
  tick() { const u = this.cur; if (!u) return; const r = this.d.rate; if (Math.abs(r - (u.rate || 0)) > 0.002) { u.rate = r; u.set(this.amt); if (u.speed) u.speed(r); } if (u.lfoSrc && r !== u.lfoRate) { u.lfoRate = r; u.lfoSrc.playbackRate.setValueAtTime(Math.max(0.05, r), ctx.currentTime); } }
}

const Hands = {
  ready: null, S: {}, K: 'mmHands', auto: true, safe: true, // auto = effetti su misura del brano, safe = roll protetti
  save() { const o = { auto: this.auto, safe: this.safe }; for (const id of ['A', 'B']) { const h = this.S[id]; o[id] = { fx: HAND_FX[h.fx.sel][0], beat: h.man.beat, amt: h.man.amt, roll: h.roll, loop: h.loop, brake: h.brake }; } try { localStorage.setItem(this.K, JSON.stringify(o)); } catch (e) { } },
  busy(d) { const tr = Automix.trans; if (tr && (tr.O === d || tr.I === d)) { toast('Aspetta la fine dello switch'); return true; } return false; },
  loadWorklet() {
    if (this.ready) return this.ready;
    return this.ready = (async () => {
      try { try { await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([SCRATCH_SRC], { type: 'text/javascript' }))); } catch (e) { await ctx.audioWorklet.addModule('data:text/javascript;base64,' + btoa(SCRATCH_SRC)); } return this.ok = true; }
      catch (e) { console.warn('Scratch non disponibile', String(e)); return false; }
    })();
  },
  // cambia sorgente senza buchi: la vecchia suona fino all'istante in cui parte la nuova
  fadeSrc(s, when) { if (!s) return; s.onended = () => { if (typeof Deck._dropSrc === 'function') Deck._dropSrc(s); else s.disconnect(); }; if (s._g) { s._g.gain.setValueAtTime(s._mute == null ? 1 : s._mute, when); s._g.gain.linearRampToValueAtTime(0, when + 0.005); } try { s.stop(when + 0.006); } catch (e) { } },
  swap(d, when, pos) {
    if (d._cen) this.censor(d, false);
    this.fadeSrc(d.src, when); d.src = null;
    d.rateNow = d.rate; this._mine = true; try { d.play(when, pos); } finally { this._mine = false; }
    if (d.src && d.src._g) { d.src._g.gain.setValueAtTime(0, when); d.src._g.gain.linearRampToValueAtTime(d.src._mute == null ? 1 : d.src._mute, when + 0.005); }
  },

  // ---- scratch ----
  win(d, pos) {
    const b = d.buffer, sr = b.sampleRate, s0 = Math.max(0, Math.floor((pos - 6) * sr)), s1 = Math.min(b.length, Math.ceil((pos + 6) * sr)), ch = [];
    for (let c = 0; c < Math.min(4, b.numberOfChannels); c++) ch.push(b.getChannelData(c).slice(s0, s1));
    d.scr.lo = s0 ? s0 / sr : -1e9; d.scr.hi = s1 < b.length ? s1 / sr : 1e9;
    return { s0, ch };
  },
  post(d, m) { this.S[d.id].node.port.postMessage(m, m.win ? m.win.ch.map(x => x.buffer) : []); },
  scratchStart(d) {
    if (!d.buffer || d.scr || !this.ok || this.busy(d)) return false;
    if (d._cen) this.censor(d, false);
    if (d._brk) this.brakeCancel(d); if (d._roll) this.rollEnd(d);
    const h = this.S[d.id];
    if (!h.node) { h.node = new AudioWorkletNode(ctx, 'mm-scratch', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [4] }); h.node.connect(d.ch.entry); h.node.port.onmessage = (e) => this.scratchLanded(d, e.data); }
    const when = ctx.currentTime + 0.02, play = d.playing, pos = d.posAt(when), rate = play ? d.rateAt(when) : 0, old = d.src;
    d.scr = { T: pos, play, id: (this._id = (this._id || 0) + 1) };
    this.post(d, { k: 'start', when, pos, rate, win: this.win(d, pos) });
    if (old) { d.src = null; this.fadeSrc(old, when); }
    h.disc.classList.add('grab'); SetMemory.note(d.id, 'fx:scratch'); return true;
  },
  scratchMove(d, dt) {
    const s = d.scr; if (!s || s.rel) return; s.T = clamp(s.T + dt, 0, d.buffer.duration - 0.06);
    if (s.T < s.lo + 2 || s.T > s.hi - 2) this.post(d, { k: 'win', win: this.win(d, s.T) });
    this.post(d, { k: 'to', pos: s.T });
  },
  scratchEnd(d) { const s = d.scr; if (!s || s.rel) return; s.rel = true; this.S[d.id].disc.classList.remove('grab'); this.post(d, { k: 'rel', id: s.id, rate: s.play ? d.rate : 0, play: s.play }); },
  scratchLanded(d, m) {
    const s = d.scr; if (!s || s.id !== m.id) return; d.scr = null;
    let pos = clamp(m.pos, 0, d.buffer.duration - 0.05); const o = d.other;
    if (!s.play) { d.pausedPos = pos; updateDeckUI(d); return; }
    if (d.loop && (pos < d.loop.start || pos > d.loop.end)) d.loop = null;
    // con SYNC acceso si torna subito a tempo con l'altro deck
    if (d.syncOn && d.a && o.playing && o.a) pos = d.alignedPos(pos, m.when);
    this.swap(d, Math.max(m.when, ctx.currentTime + 0.005), pos);
  },
  scratchAbort(d) { if (!d.scr) return; const s = d.scr; d.pausedPos = s.T; if (d.playing) d.segs = [{ t: ctx.currentTime, pos: s.T, rate: d.rate }]; d.scr = null; this.S[d.id].disc.classList.remove('grab'); this.post(d, { k: 'stop' }); },

  // ---- roll: loop corto finché tieni premuto, poi il brano riprende dove sarebbe arrivato ----
  slipPos(d, t) {
    const r = d._roll; let p = r.p0, a = r.t0;
    const L = d.segs.filter(s => s.t > r.t0 && s.t < t); let rate = r.rate;
    for (const s of L) { p += (s.t - a) * rate; a = s.t; rate = s.rate; }
    return p + (t - a) * rate;
  },
  rollStart(d, beats) {
    if (d._slice) { this.S[d.id].fx.stop(); this.uiDeck(d); } // Rev. Roll e Beat Break lasciano il posto al roll
    if (!d.playing || !d.a || !d.src || d.scr || this.busy(d)) return;
    if (d._roll) return this.rollSize(d, beats);
    const now = ctx.currentTime, p = d.posAt(now), rate = d.rate;
    if (this.safe) {
      const kb = SongFx.rollStart(d, beats), start = d.posOfBeat(kb), len = beats * d.a.beatLen, prev = d.loop, at = now + 0.012, p1 = d.posAt(at), q = start + ((p1 - start) % len + len) % len;
      d.loop = { start, end: start + len, beats, roll: true };
      if (Math.abs(q - p1) > 0.002) this.swap(d, at, q); else { d.segs = d.segs.filter(x => x.t < now); d.segs.push({ t: now, pos: p, rate }); d.src.loopStart = start; d.src.loopEnd = start + len; d.src.loop = true; }
      d._roll = Math.abs(q - p1) > 0.002 ? { t0: at, p0: p1, rate, prev } : { t0: now, p0: p, rate, prev }; this.rollGuard(d, beats);
      SetMemory.note(d.id, 'loop'); updateDeckUI(d); return;
    }
    const start = $('#quantize').checked ? d.posOfBeat(Math.floor(d.beatOf(p) / beats + 1e-3) * beats) : p, end = start + beats * d.a.beatLen;
    d._roll = { t0: now, p0: p, rate, prev: d.loop };
    d.segs = d.segs.filter(x => x.t < now); d.segs.push({ t: now, pos: p, rate });
    d.loop = { start, end, beats, roll: true }; d.src.loopStart = start; d.src.loopEnd = end; d.src.loop = true;
    SetMemory.note(d.id, 'loop'); updateDeckUI(d);
  },
  rollSize(d, beats) {
    const now = ctx.currentTime + 0.012, L = d.loop; if (!L || !d.src) return;
    const p = d.posAt(now), len = beats * d.a.beatLen, keep = d._roll, sl = this.slipPos(d, now), rate = d.rate;
    d.loop = { start: L.start, end: L.start + len, beats, roll: true };
    this.swap(d, now, L.start + ((p - L.start) % len + len) % len);
    d._roll = { t0: now, p0: sl, rate, prev: keep.prev }; if (this.safe) this.rollGuard(d, beats); updateDeckUI(d);
  },
  // roll protetto: quando finisce (rilascio, drop o durata massima) cade sempre sul beat
  rollGuard(d, beats) {
    const r = d._roll; r.end = r.prev ? null : SongFx.rollLimit(d, beats, d.beatOf(this.slipPos(d, ctx.currentTime)));
    clearInterval(d._rollTm); d._rollTm = setInterval(() => {
      const q = d._roll; if (!q) return clearInterval(d._rollTm); if (q.end == null) return;
      const now = ctx.currentTime, at = now + (d.posOfBeat(q.end) - this.slipPos(d, now)) / d.rate; if (at - now < 0.06) this.rollEnd(d, at);
    }, 20);
  },
  rollRelease(d) {
    const r = d._roll; if (!r) return; if (!this.safe) return this.rollEnd(d);
    const k = Math.ceil(d.beatOf(this.slipPos(d, ctx.currentTime + 0.012)) * 4 - 0.02) / 4; r.end = r.end == null ? k : Math.min(r.end, k);
  },
  rollEnd(d, at) {
    const r = d._roll; if (!r) return; clearInterval(d._rollTm); const when = Math.max(at || 0, ctx.currentTime + 0.012); let p = this.slipPos(d, when); d._roll = null; d.loop = r.prev;
    if (r.prev && p > r.prev.end) { const l = r.prev.end - r.prev.start; p = r.prev.start + (p - r.prev.end) % l; }
    if (d.playing) this.swap(d, when, p); else d.pausedPos = p;
    updateDeckUI(d);
  },
  loopOff(d) { if (d._roll) { d._roll.prev = null; this.rollEnd(d); } else if (d.loop) { d.exitLoop(); } updateDeckUI(d); },

  // ---- loop: una misura scelta con le frecce, al centro acceso/spento; le frecce con il loop acceso lo stringono o allargano a tempo ----
  loopBtn(d) { if (d._roll || d.loop) return this.loopOff(d); if (!d.buffer || !d.a) return; SetMemory.note(d.id, 'loop'); d.setLoop(HAND_LOOPS[this.S[d.id].loop][0]); },
  // LOOP IN e LOOP OUT: il loop va da un punto all'altro, arrotondato alla misura più vicina che esiste, così resta sempre a tempo
  loopIn(d) { if (!d.buffer || !d.a || d.loop || d.scr) return; d._in = { a: d.a, p: d.snap(d.pos) }; toast(`Deck ${d.id}: inizio del loop segnato, premi LOOP OUT per chiuderlo`, 2200); },
  loopOut(d) {
    const q = d._in; d._in = null; if (d.loop || d._roll || !q || q.a !== d.a || !d.a) return this.loopOff(d);
    const len = d.beatOf(d.pos) - d.beatOf(q.p); if (len < 0.2) return;
    const b = HAND_LOOPS.map(x => x[0]).reduce((x, y) => Math.abs(Math.log2(y / len)) < Math.abs(Math.log2(x / len)) ? y : x);
    d.loop = { start: q.p, raw: q.p, end: d.buffer.duration, beats: -1 }; this.loopSize(d, b); SetMemory.note(d.id, 'loop');
  },
  // CENSOR: finché tieni premuto il brano gira al contrario, poi riprende dove sarebbe arrivato. Sotto continua a scorrere in silenzio, quindi resta a tempo
  censor(d, on) {
    const x = d._cen, now = ctx.currentTime;
    if (!on) { if (!x) return; d._cen = null; x.g.gain.cancelScheduledValues(now); x.g.gain.setTargetAtTime(0, now, 0.003); try { x.s.stop(now + 0.03); } catch (e) { } if (x.src._g) { x.src._mute = null; x.src._g.gain.cancelScheduledValues(now); x.src._g.gain.setTargetAtTime(1, now, 0.003); } return; }
    if (x || !d.playing || !d.src || !d.src._g || d.scr || d.loop || d._slice || d._brk || this.busy(d)) return;
    const b = d.buffer, sr = b.sampleRate, e = Math.round(d.posAt(now) * sr), n = Math.min(e, Math.round(8 * sr)); if (n < sr / 10) return;
    const o = ctx.createBuffer(b.numberOfChannels, n, sr); for (let c = 0; c < b.numberOfChannels; c++) o.getChannelData(c).set(b.getChannelData(c).slice(e - n, e).reverse());
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = o; s.playbackRate.value = d.rate; g.gain.value = 0; g.gain.setTargetAtTime(1, now, 0.003); s.connect(g); g.connect(d.ch.gate); s.start(now);
    const m = d._cen = { s, g, src: d.src }; d.src._mute = 0; d.src._g.gain.setTargetAtTime(0, now, 0.003);
    s.onended = () => { if (d._cen === m) this.censor(d, false); s.disconnect(); setTimeout(() => g.disconnect(), 50); };
  },
  setLoopLen(d, i) {
    const h = this.S[d.id], v = clamp(i, 0, HAND_LOOPS.length - 1), dir = v > h.loop ? 1 : -1; if (v === h.loop) return; h.loop = v;
    if (d.loop && !d._roll) this.loopSize(d, HAND_LOOPS[v][0]); this.uiDeck(d, dir, 'loop'); this.save();
  },
  loopSize(d, beats) {
    const L = d.loop, len = beats * d.a.beatLen, now = ctx.currentTime + 0.012, p = d.posAt(now);
    // più corto e la testina è già oltre: rientra nello stesso punto del beat, così resta a tempo con l'altro deck
    if (d.playing && d.src && p > L.start + len) { d.loop = { start: L.start, end: L.start + len, beats }; this.swap(d, now, L.start + (p - L.start) % len); updateDeckUI(d); }
    else d.setLoop(beats);
  },

  // ---- stop tipo vinile ----
  brakeStart(d, done) {
    const secs = this.S[d.id].brake, r0 = d.rate, t0 = ctx.currentTime + 0.01, n = 30, g = d.ch.entry.gain;
    for (let k = 0; k < n; k++) d.setRate(Math.max(0.02, r0 * (1 - (k + 1) / n)), t0 + k * secs / n);
    d.rateNow = r0; const tEnd = t0 + secs;
    g.cancelScheduledValues(t0); g.setValueAtTime(1, tEnd - secs * 0.12); g.linearRampToValueAtTime(0, tEnd);
    d.el.classList.add('braking');
    d._brk = { r0, timer: setTimeout(() => { const p = d.posAt(tEnd); this.brakeClear(d); done(); if (!d.playing) d.pausedPos = p; d.rateNow = r0; d.setRate(r0); updateDeckUI(d); }, (tEnd - ctx.currentTime) * 1000 + 15) };
  },
  brakeClear(d) { clearTimeout(d._brk.timer); d._brk = null; d.el.classList.remove('braking'); const g = d.ch.entry.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(1, t + 0.02, 0.004); },
  brakeCancel(d) { const r = d._brk.r0; this.brakeClear(d); d.rateNow = r; d.setRate(r); updateDeckUI(d); },
  setBrake(d, v) { const h = this.S[d.id]; h.brake = Math.round(clamp(v, 0, 6) * 10) / 10; if (h.brake < 0.2) h.brake = 0; this.uiDeck(d); this.save(); },
  brakeStep(d) { const v = this.S[d.id].brake; const n = BRAKE_STEPS.find(x => x > v + 0.05); this.setBrake(d, n == null ? 0 : n); },

  // ---- ritorno al BPM originale: pochi secondi, sempre finito prima del drop e mai dentro ----
  // quanto dura: 2 beat per ogni 1% di differenza, da 4 a 16. Più svelto si sentirebbe la tonalità che scivola
  backLen(r) { return clamp(Math.ceil(Math.abs(r - 1) * 50 - 0.01) * 4, 4, 16); },
  // parte subito se c'è posto prima del prossimo drop, anche stringendo fino alla metà; se no aspetta che il drop sia passato
  backPlan(d) {
    const a = d.a, cur = d.beatOf(d.pos), len = this.backLen(d.rate); if (d.loop) return { len };
    // il drop dura finché reggono i bassi, 32 beat al massimo
    const end = (k) => { const hi = SongFx.lowAt(a, k) || 1; let e = k + 8; while (e < k + 32 && e < a.nBeats && [0, 1, 2, 3].reduce((s, j) => s + SongFx.lowAt(a, e + j) / 4, 0) > hi * 0.5) e += 4; return e; };
    for (let k = SongFx.drop(a, cur - 32, cur); k != null; k = SongFx.drop(a, k + 4, cur)) if (cur < end(k) - 0.1) return { len, wait: end(k) };
    const k = SongFx.drop(a, cur, cur + len + 2); if (k == null) return { len };
    const room = k - 1 - cur; return room >= len ? { len } : room >= Math.max(2, len / 2) ? { len: room } : { len, wait: end(k) };
  },
  bpmBack(d) {
    if (!d.a) return; if (d._back) { this.backStop(d); return; } if (this.busy(d)) return;
    if (Math.abs(d.rate - 1) < 0.0005) { toast('È già al suo BPM originale'); return; }
    if (!d.playing) { d.syncOn = false; d.rateNow = 1; d.setRate(1); updateDeckUI(d); return; }
    if (d.other._back) this.backStop(d.other);
    const p = this.backPlan(d); d.syncOn = false; d._back = { last: d.rateNow, timer: setInterval(() => this.backTick(d), 40) };
    if (p.wait != null) d._back.wait = p.wait; else this.backGo(d, p.len);
    toast(`BPM originale (${d.a.bpm.toFixed(1)}) ${p.wait != null ? 'subito dopo il drop' : 'tra ' + Math.max(1, Math.round(p.len * d.a.beatLen / d.rate)) + ' s'}`); updateDeckUI(d);
  },
  backGo(d, len) {
    const b = d._back, o = d.other, mult = o.playing && o.a ? bestTempoRatio(d.effBpm(), o.a.bpm) : null;
    // se l'altro deck sta suonando a tempo, lo accompagna: i due restano insieme
    const pair = mult && Math.abs(mult.r / o.rate - 1) < 0.004;
    Object.assign(b, { wait: null, len, n: 0, t: ctx.currentTime, r0: d.rate, o: pair ? { d: o, r0: o.rate } : null });
  },
  backSet(d, r) { if (d._jogBase) d._jogBase = r; else if (d._nudgeBase) d._nudgeBase = r; else { d.rateNow = r; d.setRate(r, ctx.currentTime + 0.01); } },
  backTick(d) {
    const b = d._back; if (!b) return; if (d.scr || d._brk) return;
    const tr = Automix.trans; if (!d.playing || !d.a || (tr && (tr.O === d || tr.I === d)) || (!d._jogBase && !d._nudgeBase && Math.abs(d.rateNow - b.last) > 1e-6)) return this.backStop(d);
    if (b.wait != null) { const p = d.loop || d.beatOf(d.pos) >= b.wait - 0.05 || d.beatOf(d.pos) < b.wait - 80 ? this.backPlan(d) : null; if (p && p.wait == null) this.backGo(d, p.len); else if (p) b.wait = p.wait; return; }
    const now = ctx.currentTime; b.n += (now - b.t) * d.rate / d.a.beatLen; b.t = now; // beat suonati davvero: vale anche dentro un loop
    const x = clamp(b.n / b.len, 0, 1), k = 0.5 - 0.5 * Math.cos(Math.PI * x), r = x >= 1 ? 1 : b.r0 + (1 - b.r0) * k;
    this.backSet(d, r); b.last = d._jogBase || d._nudgeBase ? b.last : r; if (d._jogBase || d._nudgeBase) d.rateNow = b.last;
    if (b.o && b.o.d.playing) this.backSet(b.o.d, b.o.r0 * r / b.r0);
    b.x = x; if (x >= 1) { this.backStop(d); updateDeckUI(d); }
  },
  backStop(d) { if (!d._back) return; clearInterval(d._back.timer); d._back = null; },

  // ---- interfaccia ----
  setFx(d, i) { const f = this.S[d.id].fx, n = HAND_FX.length, dir = i > f.sel ? 1 : -1; i = (i % n + n) % n; if (i !== f.sel) { f.change(() => { f.sel = i; }); if (!f.on) f.fit(); } this.uiDeck(d, dir, 'fx'); FxPop.peek(d, 'fx'); this.save(); },
  setRoll(d, i) { const h = this.S[d.id], v = clamp(i, 0, HAND_ROLLS.length - 1), dir = v > h.roll ? 1 : -1; if (v === h.roll) return; h.roll = v; if (d._roll) this.rollSize(d, HAND_ROLLS[v][0]); this.uiDeck(d, dir, 'roll'); FxPop.peek(d, 'roll'); this.save(); },
  // con "su misura" acceso la regolazione a mano vale per quell'effetto su quel brano, altrimenti per tutti
  mine(d, v) { const h = this.S[d.id], f = h.fx; if (f.song) { f.song.mine = true; SongFx.keep(d.track, HAND_FX[f.sel][0], v.amt != null ? { a: f.amt } : { b: f.beat }); } else { Object.assign(h.man, v); this.save(); } },
  setAmt(d, v) { const f = this.S[d.id].fx; f.amt = clamp(v, 0, 1); f.apply(); this.uiDeck(d); this.mine(d, { amt: f.amt }); },
  resetFx(d) { const f = this.S[d.id].fx; if (!f.song) return this.setAmt(d, 0.5); SongFx.keep(d.track, HAND_FX[f.sel][0], null); f.change(() => { }); f.fit(); f.apply(); this.uiDeck(d); },
  setMode(k, on) { this[k] = on; if (k === 'auto') for (const id of ['A', 'B']) { const f = this.S[id].fx; f.change(() => { }); if (!f.on) f.fit(); this.uiDeck(decks[id]); } this.save(); },
  setBeat(d, k = 1) { const n = HAND_BEATS.length, f = this.S[d.id].fx, i = f.song && f.song.pat ? 0 : HAND_BEATS.findIndex(x => x[0] === f.beat); f.beat = HAND_BEATS[(i + k + n) % n][0]; this.mine(d, { beat: f.beat }); if (f.on && f.song && f.cur.period) f.change(() => { }); else if (f.on) { f.lock(); f.apply(); } else f.fit(); this.uiDeck(d); },
  fxDown(d) { const h = this.S[d.id]; if (!h.fx.on && /revroll|break/.test(HAND_FX[h.fx.sel][0]) && this.busy(d)) return; h.t = performance.now(); if (h.fx.on) { h.fx.stop(); h.t = 0; } else { h.fx.start(); clearTimeout(h.ht); h.ht = setTimeout(() => { if (h.t) h.fx.now(); }, 400); } this.uiDeck(d); },
  fxUp(d) { const h = this.S[d.id]; if (h.t && performance.now() - h.t > 400) h.fx.stop(); h.t = 0; this.uiDeck(d); },
  roll(d, on) { if (on) this.rollStart(d, HAND_ROLLS[this.S[d.id].roll][0]); else this.rollRelease(d); },
  uiDeck(d, dir, what) {
    const h = this.S[d.id], q = h.q; if (!q) return;
    const name = (el, t, move) => { if (el._t === t) return; el._t = t; el.textContent = t; if (move && !Motion.still) { if (el._an) el._an.cancel(); el._an = el.animate([{ transform: `translateX(${dir > 0 ? 26 : -26}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' }); } }; // senza rimisurare la pagina: girando una rotella si perdevano 15 ms a scatto
    const n = HAND_FX.length, f = h.fx, R = (i) => HAND_ROLLS[i] ? HAND_ROLLS[i][1] : '';
    name(q.fxN, HAND_FX[f.sel][1], what === 'fx'); name(q.rollN, HAND_ROLLS[h.roll][1], what === 'roll'); const Z = (i) => HAND_LOOPS[i] ? HAND_LOOPS[i][1] : ''; name(q.loopN, Z(h.loop), what === 'loop'); name(q.loopP, Z(h.loop - 1), what === 'loop'); name(q.loopX, Z(h.loop + 1), what === 'loop');
    name(q.fxP, HAND_FX[(f.sel + n - 1) % n][1], what === 'fx'); name(q.fxX, HAND_FX[(f.sel + 1) % n][1], what === 'fx'); name(q.rollP, R(h.roll - 1), what === 'roll'); name(q.rollX, R(h.roll + 1), what === 'roll');
    q.beat.classList.toggle('song', !!(f.song && !f.song.mine)); q.amt.classList.toggle('song', !!(f.song && !f.song.mine)); FxPop.sync(d);
    q.fx.classList.toggle('on', h.fx.on); q.fx.setAttribute('aria-pressed', h.fx.on); q.beat.textContent = f.song && f.song.pat ? '✱' : (HAND_BEATS.find(x => x[0] === h.fx.beat) || ['', String(h.fx.beat)])[1];
    q.beat.classList.toggle('na', /^(reverb|rise|crush|break)$/.test(HAND_FX[h.fx.sel][0]));
    q.amt.dataset.v = h.fx.amt; knobRender(q.amt);
    q.brk.classList.toggle('on', h.brake > 0); q.brk.style.setProperty('--f', Math.min(1, Math.sqrt(h.brake / 4)) * 100 + '%'); q.brkV.textContent = h.brake ? String(h.brake).replace('.', ',') + 's' : 'off';
  },
  // una volta per fotogramma, insieme alle waveform: scrive solo ciò che cambia
  tick() {
    for (const id of ['A', 'B']) {
      const d = decks[id], h = this.S[id]; if (!h) continue;
      if (h.track !== d.track && !Motion.holds(id)) { const t = h.track = d.track; h.art.style.backgroundImage = ''; h.disc.classList.toggle('nodisc', !t); h.disc.classList.remove('art'); if (t) Cover.get(t).then(u => { if (u && h.track === t) { h.art.style.backgroundImage = `url("${u}")`; h.disc.classList.add('art'); } }); }
      const a = Math.round((d.pos / TURN % 1) * 720) / 2; if (h.a !== a) { h.a = a; h.spin.style.transform = `rotate(${a}deg)`; }
      const lp = d.loop && !d._roll ? d.loop.beats : 0; if (h.lp !== lp) { h.lp = lp; h.q.loop.classList.toggle('on', lp > 0); h.q.loop.setAttribute('aria-pressed', lp > 0); const i = HAND_LOOPS.findIndex(x => x[0] === lp); if (i >= 0 && i !== h.loop) { h.loop = i; this.uiDeck(d); } }
      const rl = !!d._roll; if (h.rl !== rl) { h.rl = rl; h.q.roll.classList.toggle('on', rl); }
      const bk = d._back ? Math.round((d._back.x || 0) * 50) * 2 : -1; if (h.bk !== bk) { h.bk = bk; h.q.back.classList.toggle('on', bk >= 0); h.q.back.style.setProperty('--f', Math.max(0, bk) + '%'); }
      // conto alla rovescia del gate e consigli che seguono il brano (solo a effetto spento, una volta al secondo)
      const f = h.fx, w = f.armed && d.playing && d.a ? Math.max(1, Math.ceil(f.cur.from - d.beatOf(d.pos))) : 0; if (h.wt !== w) { h.wt = w; h.q.fx.classList.toggle('arm', w > 0); h.q.wait.textContent = w || ''; }
      if (h.sa !== d.a || (d.playing && !f.on && this.auto && performance.now() - (h.st || 0) > 1000)) { h.sa = d.a; h.st = performance.now(); if (!f.on) { const a0 = f.amt, b0 = f.beat, s0 = !!f.song; f.fit(true); if (f.song && f.song.ir) SongFx.ir(d, f.song.ir); if (a0 !== f.amt || b0 !== f.beat || s0 !== !!f.song) this.uiDeck(d); } }
      f.tick();
    }
  },
  bind(d) {
    const el = d.el, h = this.S[d.id], $q = (s) => el.querySelector(s);
    h.disc = $q('.disc'); h.spin = $q('.disc-spin'); h.art = $q('.disc-art');
    const q = h.q = { fx: $q('.fxcar .hsel'), fxN: $q('.fxcar .hn'), roll: $q('.rollcar .hsel'), rollN: $q('.rollcar .hn'), fxP: $q('.fxcar .hprev span'), fxX: $q('.fxcar .hnext span'), rollP: $q('.rollcar .hprev span'), rollX: $q('.rollcar .hnext span'), wait: $q('.fxcar .hwait'), beat: $q('.hbeat'), amt: $q('.hamt'), brk: $q('.brk'), brkV: $q('.brk b'), loop: $q('.loopcar .hsel'), loopN: $q('.loopcar .hn'), loopP: $q('.loopcar .hprev span'), loopX: $q('.loopcar .hnext span'), back: $q('.bpmback') };
    // disco: si trascina girando attorno al centro, come un vinile
    const D = h.disc, ang = (e) => { const r = D.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; return Math.hypot(x, y) < 8 ? null : Math.atan2(y, x); };
    let last = null, id = null;
    D.addEventListener('pointerdown', (e) => { if (e.button || id != null) return; resumeAudio(); if (!this.scratchStart(d)) return; e.preventDefault(); id = e.pointerId; D.setPointerCapture(id); last = ang(e); });
    // ogni passo appena arriva (anche 1000 al secondo), non uno per fotogramma: così la mano si sente liscia anche col PC occupato
    const fast = 'onpointerrawupdate' in window; D.addEventListener(fast ? 'pointerrawupdate' : 'pointermove', (e) => { if (e.pointerId !== id) return; const a = ang(e); if (a == null) { last = null; return; } if (last != null) { let k = a - last; if (k > Math.PI) k -= 2 * Math.PI; if (k < -Math.PI) k += 2 * Math.PI; if (k) this.scratchMove(d, k / (2 * Math.PI) * TURN); } last = a; });
    const up = (e) => { if (e.pointerId !== id) return; id = null; last = null; this.scratchEnd(d); };
    D.addEventListener('pointerup', up); D.addEventListener('pointercancel', up); D.addEventListener('lostpointercapture', up);
    // tasti tenuti premuti
    const hold = (b, dn, u) => { let on = false; b.addEventListener('pointerdown', (e) => { if (e.button) return; b.setPointerCapture(e.pointerId); on = true; dn(); }); const f = () => { if (on) { on = false; u(); } }; b.addEventListener('pointerup', f); b.addEventListener('pointercancel', f); b.addEventListener('lostpointercapture', f); b.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); on = true; dn(); } }); b.addEventListener('keyup', (e) => { if (e.key === 'Enter') f(); }); b.addEventListener('blur', f); };
    hold(q.fx, () => this.fxDown(d), () => this.fxUp(d)); hold(q.roll, () => this.roll(d, true), () => this.roll(d, false));
    const wheel = (n, f) => { let acc = 0; n.addEventListener('wheel', (e) => { e.preventDefault(); acc += e.deltaY * (e.deltaMode ? 30 : 1); if (Math.abs(acc) >= 30) { f(acc > 0 ? 1 : -1); acc = 0; } }, { passive: false }); };
    const fxS = (k) => this.setFx(d, h.fx.sel + k), rS = (k) => this.setRoll(d, h.roll + k), lS = (k) => this.setLoopLen(d, h.loop + k);
    wheel($q('.fxcar'), fxS); wheel($q('.rollcar'), rS); wheel($q('.loopcar'), lS); wheel(q.brk, (k) => this.setBrake(d, h.brake - k * 0.2)); wheel(q.amt, (k) => this.setAmt(d, h.fx.amt - k * 0.05));
    $q('.fxcar .hprev').onclick = () => fxS(-1); $q('.fxcar .hnext').onclick = () => fxS(1); $q('.rollcar .hprev').onclick = () => rS(-1); $q('.rollcar .hnext').onclick = () => rS(1); $q('.loopcar .hprev').onclick = () => lS(-1); $q('.loopcar .hnext').onclick = () => lS(1);
    q.beat.onclick = () => this.setBeat(d); q.brk.onclick = () => this.brakeStep(d); q.loop.onclick = () => this.loopBtn(d); q.back.onclick = () => this.bpmBack(d);
    let y0 = 0, v0 = 0; q.amt.addEventListener('pointerdown', (e) => { q.amt.setPointerCapture(e.pointerId); y0 = e.clientY; v0 = h.fx.amt; }); q.amt.addEventListener('pointermove', (e) => { if (q.amt.hasPointerCapture(e.pointerId)) this.setAmt(d, v0 - (e.clientY - y0) / 120); }); q.amt.ondblclick = () => this.resetFx(d); FxPop.bind(d, $q('.fxcar'), 'fx'); FxPop.bind(d, $q('.rollcar'), 'roll');
    this.uiDeck(d);
  },
  init() {
    let sv = {}; try { sv = JSON.parse(localStorage.getItem(this.K)) || {}; } catch (e) { }
    this.auto = sv.auto !== false; this.safe = sv.safe !== false;
    for (const id of ['A', 'B']) {
      const d = decks[id], s = sv[id] || {}, h = this.S[id] = { man: { beat: HAND_BEATS.some(x => x[0] === s.beat) ? s.beat : 1, amt: s.amt >= 0 ? clamp(s.amt, 0, 1) : 0.5 }, fx: new HandFx(d), roll: HAND_ROLLS[s.roll] ? s.roll : 3, loop: HAND_LOOPS[s.loop] ? s.loop : 3, brake: s.brake > 0 ? clamp(s.brake, 0, 6) : 0 };
      h.fx.sel = Math.max(0, HAND_FX.findIndex(x => x[0] === (typeof s.fx === 'number' ? HAND_FX_OLD[s.fx] : s.fx))); h.fx.fit();
      this.bind(d);
    }
    this.loadWorklet();
    document.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('input[type=search],input[type=text],input:not([type]),select,textarea')) return;
      const k = (e.key || '').toLowerCase();
      const far = Jam.deck(focusDeck.id); if (far.remote) { const x = { l: 'loopoff', r: 'bpmback', k: 'keylock' }[k]; if (x) Jam.far(far, x); return; }
      if (k === 'l') this.loopOff(focusDeck.loop || !focusDeck.other.loop ? focusDeck : focusDeck.other); else if (k === 'r') this.bpmBack(focusDeck); else if (k === 'k') Keylock.toggle(focusDeck);
    });
  }
};

// ---- elenco completo di effetti o roll: passandoci sopra, o per un attimo mentre giri la rotella ----
const FxPop = {
  el: null, d: null, what: '', t: 0, over: false,
  bind(d, car, what) {
    // l'elenco si apre se il mouse ci va, non se è il deck a spostarsi sotto il mouse fermo (in B2B i deck si aprono e si chiudono)
    const enter = (e) => { if (e.pointerType === 'touch' || this.in === car || (e.clientX === this.mx && e.clientY === this.my)) return; this.in = car; this.over = true; clearTimeout(this.t); this.t = setTimeout(() => this.open(d, what), this.d ? 0 : 110); };
    if (!this.mt) { this.mt = true; for (const v of ['pointermove', 'pointerdown', 'pointerup']) document.addEventListener(v, (e) => { this.mx = e.clientX; this.my = e.clientY; }, { passive: true }); } // dopo "enter", che sente il mouse prima di qui
    car.addEventListener('pointerenter', enter); car.addEventListener('pointermove', enter);
    car.addEventListener('pointerleave', (e) => { if (this.in === car) this.in = null; else return; if (e.pointerType !== 'touch') this.leave(); });
    car.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !Phone.on) this.peek(d, what, 3500); });
  },
  leave() { this.over = false; clearTimeout(this.t); this.t = setTimeout(() => this.close(), 240); },
  // il selettore si vede? Lo dice l'osservatore: chiederlo alla pagina a ogni scatto della rotella la farebbe rimisurare tutta
  shown(d, what) {
    const c = d.el.querySelector(what === 'fx' ? '.fxcar' : '.rollcar'); if (c._w != null) return c._w > 0;
    (this.ro = this.ro || new ResizeObserver((es) => { for (const e of es) e.target._w = e.contentRect.width; })).observe(c); return (c._w = c.offsetWidth) > 0;
  },
  peek(d, what, ms = 1500) { if (Phone.on) return this.sync(d); if (this.over || document.hidden || !this.shown(d, what)) return; clearTimeout(this.t); this.open(d, what); this.t = setTimeout(() => this.close(), ms); },
  close() { if (this.el) this.el.hidden = true; this.d = null; },
  // dalla console: mentre giri la rotella l'elenco resta aperto, premendola si conferma e si chiude subito (da chiuso, premerla lo apre)
  hold(d) { if (this.d !== d || this.what !== 'fx' || this.over) return; clearTimeout(this.t); this.t = setTimeout(() => this.close(), 6000); },
  confirm(d) {
    if (this.d !== d || this.what !== 'fx' || !this.el || this.el.hidden) { this.over = false; this.peek(d, 'fx', 6000); return; }
    clearTimeout(this.t); this.over = false; this.close();
    const c = d.el.querySelector('.fxcar'); if (this.shown(d, 'fx') && !Motion.still) c.animate([{ transform: 'none' }, { transform: 'scale(1.07)' }, { transform: 'none' }], { duration: 220, easing: 'ease-out' });
  },
  open(d, what) {
    let el = this.el;
    if (!el) {
      el = this.el = document.createElement('div'); el.className = 'fxpop'; el.hidden = true; document.body.appendChild(el);
      // col dito non arriva mai il "fuori": si chiude a tempo, sul telefono toccando altrove
      el.addEventListener('pointerenter', (e) => { clearTimeout(this.t); if (e.pointerType !== 'touch') this.over = true; else if (!Phone.on) this.t = setTimeout(() => this.close(), 6000); });
      if (Phone.on) {
        let down = false; addEventListener('pointerdown', (e) => { down = !el.hidden && el.contains(e.target); if (!el.hidden && !down) this.close(); }, true);
        el.addEventListener('click', (e) => { if (!down) { e.preventDefault(); e.stopPropagation(); } }, true); // il clic in ritardo del tocco che l'ha aperto non sceglie nulla
      }
      // aperto dalla rotella resta lì 6 secondi: se intanto clicchi altrove si chiude subito, sennò coprirebbe i riquadri che si spostano
      else document.addEventListener('pointerdown', (e) => { if (!el.hidden && !el.contains(e.target) && !e.target.closest('.fxcar,.rollcar')) { clearTimeout(this.t); this.over = false; this.close(); } }, true);
      el.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') this.leave(); });
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b || !this.d) return; if (this.d.remote) Jam.pick(this.d, this.what, +b.dataset.i); else if (this.what === 'fx') Hands.setFx(this.d, +b.dataset.i); else Hands.setRoll(this.d, +b.dataset.i); if (Phone.on) this.close(); });
      el.addEventListener('change', (e) => { Hands.setMode(this.what === 'fx' ? 'auto' : 'safe', e.target.checked); this.open(this.d, this.what); });
      window.addEventListener('resize', () => this.close()); document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.close(); });
    }
    if (this.d === d && this.what === what && !el.hidden && el._auto === (what === 'fx' ? Hands.auto : Hands.safe) && el._a === d.a) return this.sync(d);
    this.d = d; this.what = what; const fx = what === 'fx', on = el._auto = fx ? Hands.auto : Hands.safe, song = d.remote ? null : SongFx.of(d); el._a = d.a;
    const best = !on || !song ? [] : fx ? SongFx.best(d) : [SongFx.rollBest(d)];
    const rows = (fx ? HAND_FX : HAND_ROLLS).map(([id, n], i) => `<button data-i="${i}"${best.includes(id) ? ' class="best" title="Adatto a questo momento del brano"' : ''}><i>✱</i><b>${n}</b></button>`).join('');
    el.classList.toggle('two', fx); el.innerHTML = `<div class="fxpop-l">${rows}</div>${d.remote ? '' : `<label class="toggle"><input type="checkbox"${on ? ' checked' : ''}><span class="sw"></span><span>${fx ? 'Su misura per il brano' : 'Roll protetti'}</span></label>`}`;
    el.style.setProperty('--dc', getComputedStyle(d.el).getPropertyValue('--dc')); el.hidden = false; this.sync(d);
    if (Phone.on) return Phone.list(el, d);
    const r = d.el.querySelector(fx ? '.fxcar' : '.rollcar').getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, up = r.bottom + 6 + h > innerHeight && r.top - 6 - h > 0;
    el.style.left = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8) + 'px'; el.style.top = (up ? r.top - 6 - h : Math.min(r.bottom + 6, innerHeight - h - 8)) + 'px';
  },
  sync(d) { if (!this.d || this.d !== d || this.el.hidden) return; const h = Hands.S[d.id], fx = this.what === 'fx', k = fx ? h.fx.sel : h.roll; this.el.querySelectorAll('[data-i]').forEach((b, i) => { b.classList.toggle('sel', i === k); b.classList.toggle('on', i === k && (fx ? h.fx.on : d.remote ? h.rl : !!d._roll)); }); }
};

// ---- agganci al Deck e all'Automix ----
{
  const P = Deck.prototype, o = { posAt: P.posAt, play: P.play, pause: P.pause, toggle: P.toggle, seek: P.seek, setLoop: P.setLoop, exitLoop: P.exitLoop, swapBuffer: P.swapBuffer };
  const own = (d, s) => { const g = s._g = ctx.createGain(); s.disconnect(); s.connect(g); g.connect(d.ch.gate); }; // volume della singola sorgente, per gli incroci
  P.posAt = function (t) { return this.scr ? this.scr.T : o.posAt.call(this, t); };
  const drop = (d) => { if (d._cen) Hands.censor(d, false); if (d.scr) Hands.scratchAbort(d); if (d._brk) Hands.brakeCancel(d); if (d._roll) { const p = Hands.slipPos(d, ctx.currentTime), r = d._roll; d._roll = null; d.loop = r.prev; if (!r.prev) d.segs = [{ t: ctx.currentTime, pos: p, rate: d.rate }]; } };
  P.play = function (...a) { if (!Hands._mine) drop(this); const was = this.src, r = o.play.apply(this, a), h = Hands.S[this.id], s = this.src;
    if (s && s !== was) own(this, s);
    if (h) h.fx.lock(!Hands._mine); return r; };
  // anche la copia con la voce separata, che arriva a brano avviato: senza il suo volume CENSOR e incroci non funzionavano fino al Play dopo
  P.swapBuffer = function (nb) { const was = this.src; o.swapBuffer.call(this, nb); const s = this.src; if (s && s !== was && !s._g) own(this, s); };
  P.pause = function (...a) { drop(this); const h = Hands.S[this.id]; if (h) h.fx.halt(); return o.pause.apply(this, a); };
  P.seek = function (...a) { drop(this); return o.seek.apply(this, a); };
  P.setLoop = function (...a) { if (this.scr) return; if (this._roll) Hands.rollEnd(this); return o.setLoop.apply(this, a); };
  P.exitLoop = function (...a) { if (this.scr) { this.loop = null; return; } return o.exitLoop.apply(this, a); };
  P.toggle = function (...a) {
    const h = Hands.S[this.id], tr = Automix.trans;
    if (this._brk) { Hands.brakeCancel(this); return; } // secondo tocco durante la frenata: riparte
    if (this.playing && !Hold.on && h && h.brake && !this.scr && !(tr && (tr.O === this || tr.I === this))) { if (this._roll) Hands.rollEnd(this); if (this._back) Hands.backStop(this); Hands.brakeStart(this, () => o.toggle.apply(this, a)); return; }
    return o.toggle.apply(this, a);
  };
  // mentre la mano è sul disco (o c'è un roll/una frenata) l'Automix aspetta
  const tk = Automix.tick; Automix.tick = function () { const O = this.lead; if (this.on && !this.trans && O && (O.scr || O._roll || O._brk || O._slice)) return; return tk.call(this); };
}
