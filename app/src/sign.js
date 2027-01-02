// ======================= Firma e rischio: quello che la Soul sa dei gesti entra nei mix =======================
// Learn conta i gesti di chi suona (effetti, roll, scratch…) e dove li fa: durante un passaggio, prima di un drop o di un ritornello, a brano da solo.
// Qui l'Automix li rifà negli stessi posti e più o meno altrettanto spesso, a seconda del momento della serata e del genere. In più pende verso
// gli switch che somigliano a quei gesti e osa quanto osa il DJ.
//
// Vale solo con la Soul accesa. La propria entra piano (da un'ora di musica in su); quella di un amico guida subito, fusa con le abitudini proprie.
// Senza gesti conosciuti non cambia niente: nemmeno un numero a caso in più. Appena il DJ tocca qualcosa sul deck, il gesto della Soul si ferma.
// Quello che si fa da qui non si impara: la Soul non deve copiare sé stessa.
const Sign = {
  PER: 24, GAP: 35, ALONE: 12, me: false, run: null, tk: null, seen: new Set(), last: -1e9,
  // gesti che somigliano a uno switch
  LEAN: { scratch: ['scratch', 'baby', 'transformer'], roll: ['roll', 'looproll'], loop: ['looproll'], brake: ['brake', 'tapestop'], censor: ['backspin', 'spinback', 'rewind'], echo: ['echo'], 'fx:echo': ['echo'], 'fx:delay': ['echo'], 'fx:pingpong': ['echo'], 'fx:dub': ['echo'], 'fx:echoout': ['echo'], 'fx:reverb': ['reverb'], 'fx:hall': ['reverb'], 'fx:rise': ['reverb'], 'fx:wah': ['filter'], 'fx:revroll': ['backspin'], 'fx:break': ['looproll'] },
  // sopra un passaggio: solo effetti che lasciano intatto il tempo
  OVER: ['echo', 'delay', 'pingpong', 'dub', 'reverb', 'hall', 'flanger', 'phaser', 'wah', 'gate', 'crush', 'noise'],
  // a brano da solo: quanti beat dura prima di un punto forte e quanti a fine frase. 0 = lì non si fa
  LEN: { roll: [4, 2], loop: [4, 4], censor: [2, 1], scratch: [2, 2], stem: [4, 0], echo: [4, 2], 'fx:echo': [4, 2], 'fx:delay': [4, 4], 'fx:pingpong': [4, 4], 'fx:dub': [4, 2], 'fx:echoout': [2, 0], 'fx:reverb': [8, 4], 'fx:hall': [8, 4], 'fx:rise': [16, 0], 'fx:flanger': [8, 8], 'fx:phaser': [8, 8], 'fx:wah': [8, 4], 'fx:gate': [4, 4], 'fx:crush': [4, 2], 'fx:revroll': [4, 2], 'fx:break': [4, 4], 'fx:noise': [8, 0] },
  // quanto è audace ogni switch
  DARE: { slam: 1, silence: 1, scratch: 1, backspin: 1, spinback: 1, longspin: 1, baby: 1, rewind: 1, release: 1, drag: 1, transformer: 1, brake: 0.8, tapestop: 0.8, roll: 0.5, looproll: 0.2, echo: -0.2, reverb: -0.3, bassswap: -0.3, breakdown: -0.5, xfilter: -0.6, eqblend: -0.6 },
  // chi usa le mani così, a BPM lontani fa davvero lo scratch, il disco indietro e lo stop: di norma lì resta solo un loop che sfuma
  FAR: ['scratch', 'backspin', 'brake', 'tapestop'], HANDS: ['scratch', 'brake', 'censor', 'roll', 'fx:revroll'],

  // ---------- cosa si sa ----------
  // la firma che vale adesso: di ogni gesto quante volte l'ora in ognuno dei tre posti, e quanto cambia con la serata e col genere
  get list() {
    const u = Styles.src(10), on = Learn.on, m = this._l; if (u === Styles.OFF) return []; if (m && m.u === u && m.t === Styles.trial && m.on === on && m.r === Learn._rev) return m.L;
    const M = new Map(), put = (g, k) => { for (const x of g) {
      const n = x.slice(3, 6).reduce((a, b) => a + b, 0) || 1, P = x.slice(6, 9), F = x.slice(9, 13), q = M.get(x[0]) || { id: x[0], r: [0, 0, 0], p: [1, 1, 1], f: [1, 1, 1, 1] }, top = Math.max(...F, 0), w = (k * x[2]) / (x[2] + 4);
      for (let i = 0; i < 3; i++) q.r[i] += Math.min(60, x[1]) * (x[3 + i] / n) * w;
      if (!M.has(x[0])) { q.p = P.map((v) => (v >= 0 && x[1] > 0 ? clamp(v / x[1], 0.3, 2.5) : 1)); if (top && x[2] >= 8) q.f = F.map((v) => 0.35 + (0.65 * v) / top); } M.set(x[0], q);
    } };
    const g = on && u && u.soul && u.soul.g; if (g && g.length) put(g, 1);
    if (on && !Styles.trial) { const s = Learn.soul(), h = Learn.data ? Learn.data.min.reduce((a, b) => a + b, 0) : 0, k = clamp((h - 60) / 240, 0, 1); if (s && k) put(s.g.filter((x) => x[2] >= 5), k * (g && g.length ? 0.3 : 1)); }
    this._l = { u, t: Styles.trial, on, r: Learn._rev, L: [...M.values()] }; return this._l.L;
  },
  // quante volte l'ora quel gesto, in quel posto (0 passaggio, 1 prima di un punto forte, 2 altrove), adesso e con questo brano
  rate(x, w, g) { const i = Learn.GI.indexOf(Automix.family(g)); return x.r[w] * x.p[Learn.phase(Learn.minutes())] * x.f[i < 0 ? 3 : i]; },
  // quanto osa, da -1 (prudente) a 1: salti di BPM, tonalità lontane e cambi di genere rispetto a chi pesca a caso, e quanto cambia in questo momento
  bold(s, ph) {
    const A = s && s.all; if (!A || A.n < 8) return 0; const ix = ['jump', 'clash', 'other'].map((k) => Learn.TR.indexOf(k)), lg = (q) => { const f = (L) => { const p = clamp(ix.reduce((a, i) => a + L[i], 0) / (3 * q.n), 0.03, 0.97); return Math.log(p / (1 - p)); }; return f(q.y) - f(q.o); }, a = (lg(A) * A.n) / (A.n + 20), c = s['t' + ph];
    return clamp((a + (c ? ((lg(c) - lg(A)) * c.n) / (c.n + 12) : 0)) / 1.5, -1, 1);
  },
  get dare() {
    if (!Learn.on) return 0; const ph = Learn.phase(Learn.minutes()), u = Styles.src(11), m = this._d; if (u === Styles.OFF) return 0; if (m && m.u === u && m.ph === ph && m.t === Styles.trial && m.r === Learn._rev) return m.v;
    const G = u && u.soul && u.soul.n ? this.bold(u.soul.s, ph) : null, s = Styles.trial ? null : Learn.soul(), me = s && s.n >= Learn.MIN ? this.bold(s.s, ph) * clamp((s.n - Learn.MIN) / 60, 0.2, 1) : 0, v = G == null ? (u ? 0 : me) : G + 0.3 * me; this._d = { u, ph, t: Styles.trial, r: Learn._rev, v: clamp(v, -1, 1) }; return this._d.v;
  },
  // quanto la Soul spinge verso un tipo di switch. 1 = come sempre
  lean(st) {
    let r = 0; for (const x of this.list) if ((this.LEAN[x.id] || []).includes(st)) r += x.r[0] + 0.3 * (x.r[1] + x.r[2]);
    return (1 + Math.min(2, (r / this.PER) * 5)) * Math.exp(0.6 * this.dare * (this.DARE[st] || 0));
  },
  draw(L, w, g, per, top) { const W = L.map((x) => this.rate(x, w, g) * (w ? 1 + 0.3 * this.dare : 1)), s = W.reduce((a, b) => a + b, 0); if (!(s > 0)) return null; let r = (Math.random() * s) / Math.min(top, s / per); for (let i = 0; i < L.length; i++) { r -= W[i]; if (r < 0) return L[i].id; } return null; },

  // ---------- durante un passaggio ----------
  // cosa ci mette la Soul: { fx } un effetto sul brano che esce, { hand: 1 } il gesto vero a BPM lontani, dove di norma resta solo un loop che sfuma
  pass(O, I, q) {
    const L = this.list; if (!L.length || Jam.on || O.remote || I.remote || !['random', 'auto'].includes(q.sel) || q.L < 8) return null;
    if (q.far && !q.cont && this.FAR.includes(q.style) && L.some((x) => this.HANDS.includes(x.id) && x.r[0] + x.r[1] + x.r[2] > 1)) return { hand: 1 };
    if (['hook', 'weave', 'vocalswap', 'silence', 'brake', 'tapestop'].includes(q.style) || Vinyl.is(q.style) || q.cont) return null;
    const id = this.draw(L.filter((x) => (x.id === 'echo' || (x.id.startsWith('fx:') && this.OVER.includes(x.id.slice(3)))) && !(this.LEAN[x.id] || []).includes(q.style)), 0, q.genre, this.PER, 0.75); return id ? { fx: id === 'echo' ? id : id.slice(3) } : null;
  },
  // l'effetto va sul canale del vecchio ma a tempo col nuovo, che è al suo BPM e non si muove. Si chiude, coda compresa, prima del drop
  over(x) {
    const { O, I, p, tB, L } = x; this.stop(); if (!this.free(O)) return; const k0 = Math.max(2, L / 2 - 4), k1 = Math.min(L - 2, k0 + 8);
    this.run = { d: O, id: 'fx:' + p.sg.fx, t: O.track, x, at: tB(k0), end: tB(k1), cut: 0.75 * x.u, go: () => this.fx(O, p.sg.fx, Object.create(I, { ch: { value: O.ch }, id: { value: O.id } })) }; this.watch();
  },

  // ---------- a brano da solo ----------
  free(d) { const h = Hands.S[d.id]; return !!h && !h.fx.on && !d._roll && !d.scr && !d._brk && !d._cen && !d._slice && !d._back && !d.loop && !d._jogBase && !d._nudgeBase; },
  can(id, d, w) { const n = this.LEN[id]; if (!n || !n[w - 1]) return false; return id !== 'stem' || (Stems.ready(d) && d.ch.stemV === 1 && d.ch.stemI === 1); },
  // chiamata dall'Automix mentre il brano in onda suona da solo: guarda se arriva un punto adatto e, ogni tanto, ci mette un gesto
  solo(O, p) {
    if (this.run) return; const L = this.list; if (!L.length || Jam.on || document.hidden || ctx.currentTime - this.last < this.GAP) return;
    if (this.tk !== O.track) { this.tk = O.track; this.seen = new Set(); } const a = O.a, b = O.beatOf(O.pos), from = O._amFrom || 0, max = p.m - p.R - 8; if (b < from + 24 || b > max) return;
    const s = this._nx && this._nx.a === a && this._nx.k > b + 0.5 && b >= this._nx.b ? this._nx.k : Learn.next(a, b); this._nx = s == null ? null : { a, k: s, b };
    const ph = a.phraseOffset + Math.ceil((b + 0.5 - a.phraseOffset) / 16) * 16, g = Automix.genreOf(a, O.track);
    const go = (k, w) => {
      this.seen.add(k); if (k > max || !this.free(O)) return; const room = k - b - 0.3, C = L.filter((x) => this.can(x.id, O, w) && this.LEN[x.id][w - 1] <= room), id = this.draw(C, w, g, w === 1 ? this.PER : 1800 / (16 * a.beatLen), w === 1 ? 0.7 : 0.15); if (!id) return;
      const n = this.LEN[id][w - 1]; if (id === 'stem' && !(Stems.voiceIn(O, O.posOfBeat(k - n), O.posOfBeat(k)) > 0.5)) return; this.play(O, id, k - n, k, w);
    };
    if (s != null && s - b <= 17 && !this.seen.has(s)) go(s, 1); else if (ph - b <= 9 && !this.seen.has(ph) && (s == null || s - ph >= 16 || s < ph - 1)) go(ph, 2);
  },
  play(d, id, k0, k1, w) {
    const at = d.timeAtPos(d.posOfBeat(k0)), end = d.timeAtPos(d.posOfBeat(k1)), bl = d.a.beatLen / d.rate, f = id.replace('fx:', ''), H = Hands, own = (g) => { this.me = true; try { g(); } finally { this.me = false; } };
    const r = (this.run = { d, id, t: d.track, k1, at, end, cut: w === 1 ? 0.5 * bl : 2 * bl });
    if (id === 'roll' || id === 'loop') { r.go = () => own(() => { const s = H.safe; H.safe = true; try { H.rollStart(d, id === 'loop' ? 1 : 0.5); } finally { H.safe = s; } if (d._roll) d._roll.end = k1; }); r.off = () => { if (d._roll) H.rollEnd(d); }; r.end += 0.15; if (id === 'roll' && k1 - k0 >= 4) r.mid = { at: end - 2 * bl, go: () => own(() => { if (d._roll) { const s = H.safe; H.safe = true; try { H.rollSize(d, 0.25); } finally { H.safe = s; } d._roll.end = k1; } }) }; }
    else if (id === 'censor') { r.go = () => own(() => H.censor(d, true)); r.off = () => { if (d._cen) H.censor(d, false); }; }
    else if (id === 'stem') { r.go = () => d.ch.setStems(1, 0); r.off = () => d.ch.setStems(1, 1); }
    else if (id === 'scratch') { r.go = () => this.scratch(r, bl); r.at -= 0.12; r.off = () => this.quiet(r); r.end += 0.03; }
    else r.go = () => this.fx(d, f, d);
    this.watch();
  },
  // stesse unità effetti dei tasti, ma a parte: la scelta, la quantità e i ricordi del DJ non si toccano
  fx(d, id, view) {
    const h = Hands.S[d.id].fx, s = SongFx.fx(d, id, true), f = Object.create(HandFx.prototype); Object.assign(f, { d: view, on: true, cur: null, sel: 0, beat: 1, amt: 0.5, song: s, dry: h.dry });
    if (s) { f.amt = s.amt; f.beat = s.beat; } if (id === 'gate') { f.song = null; f.beat = 0.5; }
    const u = (f.cur = f.build(id)); if (u.poll) f.tm = setInterval(() => (f.on ? u.poll() : clearInterval(f.tm)), 40); f.lock(); f.apply(); return f;
  },
  // due beat di scratch sull'ultimo mezzo beat sentito: il brano intanto va avanti in silenzio, quindi resta a tempo
  scratch(r, bl) {
    const d = r.d, g = d.ch.gate.gain, t0 = r.at + 0.12, seg = d.a.beatLen * 0.6, P = d.posOfBeat(r.k1 - 2) - seg, was = Automix.bits; if (P < 0) return; const rb = Automix.reversed(d, P + seg, seg), n = 6, dur = (2 * bl) / 8; Automix.bits = r.bits = [];
    try { this.cuts(d.ch, d.buffer, P, rb, seg, t0, dur, 8); } finally { Automix.bits = was; } g.setValueAtTime(1, t0 - 0.004); g.linearRampToValueAtTime(0, t0 + 0.002); g.setValueAtTime(0, r.end - 0.004); g.linearRampToValueAtTime(1, r.end + 0.002); r.n = n;
  },
  cuts(co, buf, P, rb, seg, t0, dur, n, vol = 1) { for (let q = 0; q < n; q++) { const t = t0 + q * dur, s = q % 2 ? Automix.piece(co, rb, t, 0, 0.01, t + dur, vol) : Automix.piece(co, buf, t, P, 0.01, t + dur, vol), c = new Float32Array(32), top = Math.min(3, (1.76 * seg) / dur / 1.27); for (let k = 0; k < 32; k++) c[k] = 0.05 + top * Math.sin((Math.PI * k) / 31); s.playbackRate.setValueCurveAtTime(c, t, dur * 0.98); } },
  quiet(r) { const now = ctx.currentTime, g = r.d.ch.gate.gain; if (now >= r.end) return; g.cancelScheduledValues(now); g.setTargetAtTime(1, now, 0.004); for (const { s, g: v } of r.bits || []) { try { v.gain.cancelScheduledValues(now); v.gain.setTargetAtTime(0, now, 0.004); s.stop(now + 0.03); } catch (e) { } } },
  // A BPM lontani, l'ultimo pezzo del passaggio fatto con le mani sul loop del vecchio: scratch, disco tirato indietro o fermato. from: beat in cui comincia
  FROM(p) { return p.L - (p.style === 'scratch' || p.style === 'tapestop' ? 4 : 2); },
  far(x, buf, off, per) {
    const { p, tB, tD, L, u, co } = x, k0 = this.FROM(p), t0 = tB(k0), O = { buffer: buf }, AM = Automix, V = 1.6; // senza bassi il vecchio è molto più piano: il gesto deve stare sopra il nuovo
    if (p.style === 'scratch') { const seg = per * 0.6, rb = AM.reversed(O, off + seg, seg); this.cuts(co, buf, off, rb, seg, t0, u / 2, 4, V); this.cuts(co, buf, off, rb, seg, t0 + 2 * u, u / 4, 7, V); }
    else if (p.style === 'backspin') { const s = AM.piece(co, AM.reversed(O, off + 2 * per, 2 * per), t0, 0, 3, tD - 0.02, V); s.playbackRate.setValueAtTime(2.4, t0); s.playbackRate.exponentialRampToValueAtTime(0.25, tD - 0.02); }
    else { const s = AM.piece(co, buf, t0, off, p.rO, tD - 0.02, V), n = 24, c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = Math.max(0.02, p.rO * (1 - i / (n - 1)) ** (p.style === 'brake' ? 1 : 1.6)); s.playbackRate.setValueCurveAtTime(c, t0, tD - 0.03 - t0); }
  },

  // le fasce che il vecchio aveva lasciato al nuovo gli tornano per la durata del gesto
  clear(x) { const t = x.tB(this.FROM(x.p) - 0.5); for (const s of x.co.shares) { s.cancelScheduledValues(t); s.setTargetAtTime(0, t, 0.06); } },

  // ---------- accendere e spegnere ----------
  watch() { clearInterval(this.tm); this.tm = setInterval(() => this.tick(), 25); },
  tick() {
    const r = this.run; if (!r) return clearInterval(this.tm); const now = ctx.currentTime, d = r.d;
    if (d.track !== r.t || !d.playing || !Automix.on || !Learn.on || document.hidden || (r.x ? r.x.dead || !Automix.trans || Automix.trans.x !== r.x : !!Automix.trans)) return this.stop();
    if (!r.on) { if (now < r.at - 0.02) return; if (!this.free(d)) { this.run = null; return; } r.on = true; try { r.f = r.go(); } catch (e) { console.warn('firma', e); return this.stop(); } this.last = r.x ? this.last : now; const e = $('#amBy canvas'); if (e) Soul.rush(e); return; }
    if (r.mid && now >= r.mid.at - 0.02) { r.mid.go(); r.mid = null; } if (r.f && r.f.on) r.f.tick(); if (now >= r.end - 0.02) this.stop();
  },
  stop(d) {
    const r = this.run; if (!r || (d && r.d !== d)) return; this.run = null; clearInterval(this.tm); if (!r.on) return; if (r.off) { this.me = true; try { r.off(); } finally { this.me = false; } }
    const f = r.f; if (f && f.on) { const u = f.cur, g = u.out.gain, now = ctx.currentTime; f.stop(); if (u.tail >= 1) { g.setTargetAtTime(0, now + r.cut / 2, r.cut / 4); u.set = () => { }; } }
  },
  // quello che si sta facendo, a parole: compare nel riquadro dell'Automix
  get say() { const r = this.run; return r && r.on ? Learn.names()[r.id] || '' : ''; },
};
