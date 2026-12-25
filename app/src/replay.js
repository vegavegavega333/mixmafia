// ======================= Ultimi minuti =======================
// Anche con Rec spento l'app tiene in memoria gli ultimi minuti di quello che esce. Un tocco e si salvano: l'ultimo switch pronto da mandare,
// gli ultimi 5 minuti, tutto, oppure si comincia a registrare da lì, come se Rec fosse stato premuto prima (stessa fonte, nessun buco).
// Usa lo stesso ascoltatore di Rec ('mm-rec'): un pezzo ogni mezzo secondo, ogni 10 s i pezzi diventano un Blob, che il browser tiene fuori
// dalla memoria della pagina. 10 minuti sono circa 110 MB. Sul telefono non c'è: la memoria serve ai brani.
const Replay = {
  IDLE: 600, PRE: 12, POST: 12,
  live: null, busy: false, sink: null, sw: null, heard: 0,
  get min() { const v = Settings.s ? +Settings.s.replay : 10; return Phone.on || !PLAN.has('record') ? 0 : isFinite(v) ? v : 10; },
  // ---------- ascolto ----------
  tick() {
    if (!ctx) return; const now = performance.now(), on = !Hold.on && (decks.A.playing || decks.B.playing); if (on) this.heard = now;
    if (this.live && !this.sink && (!this.min || now - this.heard > this.IDLE * 1000)) return this.stop(!this.min);
    if (on && !this.live && !this.busy && this.min && ctx.state === 'running') this.start();
    // lo switch appena sentito: chi esce, chi entra, da quando a quando (orologio audio)
    const tr = Automix.trans; if (tr && tr !== this._tr && tr.O.track && tr.I.track) { this._tr = tr; this._sw = { a: tr.O.track.title, b: tr.I.track.title, t0: tr.tStart, t1: tr.tEnd }; }
    if (this._sw && ctx.currentTime > this._sw.t1) { this.sw = this._sw; this._sw = null; }
  },
  async start() {
    this.busy = true;
    try {
      await Rec.worklet(); const n = new AudioWorkletNode(ctx, 'mm-rec', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' });
      const L = this.live = { n, sr: ctx.sampleRate, t0: null, parts: [], raw: 0, from: 0, to: 0, cut: null }; // from/to: campioni dall'inizio dell'ascolto
      n.port.onmessage = (e) => { const d = e.data; if (d && d.t0 != null) L.t0 = d.t0; else if (d === 'cut') { const f = L.cut; L.cut = null; if (f) f(); } else if (d && d.byteLength) this.push(L, d); };
      outBus.connect(n);
    } catch (e) { console.warn('Ultimi minuti:', e); this.live = null; this.no = true; } finally { this.busy = !!this.no; }
  },
  // drop = butta anche quello che c'è; altrimenti resta da salvare finché non riparte la musica
  stop(drop) { const L = this.live; if (!L) return; try { outBus.disconnect(L.n); } catch (e) { } L.n.port.postMessage(0); this.live = null; this.old = drop ? null : L; },
  push(L, b) {
    if (this.sink) this.sink(b);
    L.parts.push({ b, n: b.byteLength / 4 }); L.to += b.byteLength / 4;
    if (++L.raw >= 20) { const x = L.parts.splice(-L.raw); L.raw = 0; L.parts.push({ b: new Blob(x.map((p) => p.b)), n: x.reduce((s, p) => s + p.n, 0) }); }
    const max = this.min * 60 * L.sr; while (L.parts.length > 1 && L.to - L.from - L.parts[0].n > max) L.from += L.parts.shift().n;
  },
  get src() { return this.live || this.old || null; },
  get secs() { const L = this.src; return L ? (L.to - L.from) / L.sr : 0; },
  // quello che è ancora nell'ascoltatore (meno di mezzo secondo) arriva subito
  cut() { const L = this.live; if (!L || ctx.state !== 'running') return Promise.resolve(); return new Promise((ok) => { const t = setTimeout(ok, 700); L.cut = () => { clearTimeout(t); ok(); }; L.n.port.postMessage('cut'); }); },
  // pezzi tra due campioni
  slice(L, a, z) {
    const out = []; let p = L.from; a = Math.max(L.from, Math.round(a)); z = Math.min(L.to, Math.round(z));
    for (const x of L.parts) { const s = Math.max(0, a - p), e = Math.min(x.n, z - p); if (e > s) out.push(x.b.slice(s * 4, e * 4)); p += x.n; } return out;
  },
  // un WAV con entrata e uscita morbide
  async wav(L, a, z, fi, fo) {
    const b = await new Blob(this.slice(L, a, z)).arrayBuffer(), s = new Int16Array(b), n = s.length / 2, i1 = Math.min(n, Math.round(fi * L.sr)), o1 = Math.min(n, Math.round(fo * L.sr));
    for (let i = 0; i < i1; i++) { const g = i / i1; s[i * 2] *= g; s[i * 2 + 1] *= g; }
    for (let i = 0; i < o1; i++) { const g = i / o1, k = (n - 1 - i) * 2; s[k] *= g; s[k + 1] *= g; }
    return new Blob([Rec.header(b.byteLength, L.sr), b], { type: 'audio/wav' });
  },
  // l'ultimo switch, se è ancora tutto in memoria: qualche secondo prima e dopo
  range() {
    const L = this.src, w = this.sw; if (!L || !w || L.t0 == null) return null; const a = (w.t0 - this.PRE - L.t0) * L.sr, z = (w.t1 + this.POST - L.t0) * L.sr;
    if ((w.t0 - L.t0) * L.sr < L.from || (w.t1 - L.t0) * L.sr > L.to) return null; return [Math.max(a, L.from), Math.min(z, L.to)];
  },
  name(s) { return s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60); },
  async save(k) {
    if (this._sv) return; this._sv = true;
    try {
      await this.cut(); const L = this.src; if (!L) return; let a = L.from, z = L.to, f, fi = 0.02, fo = 0.02;
      if (k === 'sw') { const r = this.range(); if (!r) { toast('Lo switch non è più in memoria'); return; } [a, z] = r; f = `${this.name(this.sw.a)} x ${this.name(this.sw.b)}.wav`; fi = 0.5; fo = 2; }
      else { if (k !== 'all') a = Math.max(a, z - k * 60 * L.sr); f = Rec.fname({ start: Date.now() - (z - a) / L.sr * 1000, part: 1, ext: 'wav' }); }
      await saveFile(f, await this.wav(L, a, z, fi, fo), k === 'sw' ? 'Switch salvato' : 'Salvato');
    } catch (e) { console.warn('Ultimi minuti:', e); toast('Non riesco a salvare gli ultimi minuti'); } finally { this._sv = false; }
  },
  // Rec che parte da prima: prende tutto quello che c'è e da lì in poi ogni pezzo nuovo, nello stesso ordine
  async feed(put) {
    const L = this.live; if (!L || this.sink) return null; await this.cut(); if (this.live !== L) return null;
    const secs = (L.to - L.from) / L.sr; for (const b of this.slice(L, L.from, L.to)) put(b, b.byteLength || b.size);
    this.sink = (b) => put(b, b.byteLength); return { secs, end: () => this.cut().then(() => { this.sink = null; }) };
  },
  // ---------- tasto accanto a Rec ----------
  init() {
    const b = this.btn = document.createElement('button'); b.id = 'replayBtn'; b.className = 'icon round-sm'; b.title = 'Ultimi minuti: salva quello che è appena uscito, anche con Rec spento'; b.setAttribute('aria-label', 'Ultimi minuti'); b.setAttribute('aria-haspopup', 'listbox');
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9"/><path d="M4 4v4.4h4.4"/><path d="M12 8v4.3l2.8 1.7"/></svg>';
    $('#rec').after(b); b.onclick = () => this.open(); setInterval(() => { try { this.tick(); this.paint(); } catch (e) { } }, 500); this.paint();
  },
  paint() { const h = !this.min; if (this.btn.hidden !== h) this.btn.hidden = h; },
  open() {
    if (!requirePro('record')) return; const s = this.secs, t = SetHistory.ts;
    if (s < 5) { toast(this.no ? 'Non disponibile in questo browser' : `Da quando parte la musica tengo sempre gli ultimi ${this.min} minuti`); return; }
    const r = this.range(), L = [];
    if (r) L.push(['sw', `Salva l'ultimo switch · ${t((r[1] - r[0]) / this.src.sr)}`]);
    if (s > 330) L.push(['5', 'Salva gli ultimi 5 minuti']);
    L.push(['all', `Salva gli ultimi ${t(s)}`]);
    if (this.live && !Rec.on && !Rec.small()) L.push(['rec', `Registra partendo da ${t(s)} fa`]);
    AutomixUI.pop(this.btn, 'Ultimi minuti', L, null, (k) => { if (k === 'rec') Rec.start(1, true); else this.save(k === '5' ? 5 : k); });
  }
};
