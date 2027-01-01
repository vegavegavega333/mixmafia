// ======================= La Soul impara mentre il DJ suona =======================
// Niente da registrare e niente da esportare: qui si guarda in diretta cosa fa chi mixa e, a ogni passaggio finito, si segna la scelta insieme al suo
// contesto. Da lì escono le sei parti dell'anima: selezione, momento, energia della serata, mani, firma, rischio.
// Si impara solo da chi suona. Con l'Automix acceso contano i brani messi da lui e le sue correzioni (tolto dalla coda, cambiato al volo, "Mixa ora"),
// mai le scelte dell'Automix, che altrimenti copierebbe sé stesso. In back to back si sta fermi: i comandi dei due DJ si mescolano.
//
// Il registro resta su questo computer (IndexedDB meta '__learn'). Di ogni brano ci sono solo numeri (BPM, tonalità, genere, carica), mai titoli.
// Nella scheda per gli amici (Styles) va soul(): regole e somme.
//
// Selezione. Per ogni scelta si segnano anche alcuni brani che si potevano mettere e non sono stati messi. Le regole W sono i pesi che spiegano meglio
// perché è stato scelto quello e non gli altri (logit condizionale); partono da zero, cioè dal percorso di sempre, e si spostano solo se le scelte lo chiedono.
// Valgono per il proprio Automix solo se, su scelte tenute da parte, indovinano meglio del percorso di sempre (test).
const Learn = {
  V: 1, K: 'mmSoulSeen', CAP: 500, ALT: 16, HEARD: 20, TRY: 8000, GONE: 1500, GAP: 3 * 3600e3, BETA: 5, MIN: 30, NF: 34,
  data: null, c: null, lead: null, ev: null, W: null, test: null, rej: [], pick: new Set(), _rev: 0,
  GI: ['club', 'trap', 'reggaeton', 'open'], PH: ['in apertura', 'a metà serata', 'dopo un\'ora e 40'],
  fresh() { return { v: this.V, P: [], g: {}, min: [0, 0, 0] }; },
  get on() { return SetMemory.on; }, // un interruttore solo: "La tua Soul"

  // ---------- memoria ----------
  load() { return (this.ready = (async () => { try { this.data = this.merge(this.valid(await DB.get('meta', '__learn')), this.data); } catch (e) { this.data = this.data || this.fresh(); } this.changed(); })()); },
  async save() { await this.ready; DB.put('meta', '__learn', this.data); },
  reset() { this.data = this.fresh(); this.W = this.test = this.c = null; this.rej = []; this.save(); this.changed(); },
  changed() { this._rev++; this._s = null; clearTimeout(this._ft); this._ft = setTimeout(() => this.fit(), 1500); Styles.paint(); },
  // letto dal disco o da un backup: solo numeri, ognuno nei suoi limiti
  valid(d) {
    const o = this.fresh(); if (!d || typeof d !== 'object' || d.v !== this.V) return o; const n = (x, a, b, z = 0) => (typeof x === 'number' && isFinite(x) ? clamp(x, a, b) : z), F = (f) => (Array.isArray(f) && f.length >= 9 ? [n(f[0], 40, 260, 120), n(f[1], 1, 12, 1), f[2] ? 1 : 0, n(f[3], 0, 3), n(f[4], 0, 1), n(f[5], 0, 999), f[6] ? 1 : 0, f[7] ? 1 : 0, n(f[8], -9, 9)] : null);
    const nums = (x, K) => { if (!x || typeof x !== 'object') return null; const r = {}; for (const k of K) if (typeof x[k] === 'number' && isFinite(x[k])) r[k] = clamp(x[k], -999, 9999); return r; };
    for (const p of Array.isArray(d.P) ? d.P : []) {
      if (!p || typeof p !== 'object') continue; const a = F(p.a), C = (Array.isArray(p.C) ? p.C : []).slice(0, this.ALT + 5).map(F); if (!a || C.length < 1 || C.includes(null)) continue;
      o.P.push({ t: n(p.t, 0, 4e12), e: n(p.e, 0, 4e12), m: n(p.m, 0, 1440), by: ['h', 'x', 'q'].includes(p.by) ? p.by : 'q', k: ['r', 'm'].includes(p.k) ? p.k : 'c', s: (Array.isArray(p.s) ? p.s : []).slice(0, 3).map((x) => n(x, 0, 99)), a, C, mo: nums(p.mo, ['air', 'out', 'aft', 'lead', 'cho', 'phr']), ha: nums(p.ha, ['beats', 'inn', 'out', 'bass', 'spd', 'eq', 'filt']) });
    }
    o.P = o.P.slice(-this.CAP); for (const k of Object.keys(d.g || {}).slice(0, 40)) { const g = d.g[k], L = (x, m) => Array.from({ length: m }, (_, i) => Math.round(n(x && x[i], 0, 1e6))); if (/^[a-z:]{2,14}$/.test(k) && g) o.g[k] = { n: Math.round(n(g.n, 0, 1e6)), w: L(g.w, 3), f: L(g.f, 4), p: L(g.p, 3) }; }
    o.min = [0, 1, 2].map((i) => n(d.min && d.min[i], 0, 1e7)); return o;
  },
  // due registri (backup e questo computer): le scelte si uniscono, dei gesti resta il conto più lungo
  merge(x, y) { if (!y || !y.P.length) return x.P.length || !y ? x : y; const M = new Map(); for (const p of [...x.P, ...y.P]) M.set(p.t, p); const t = (d) => d.min.reduce((a, b) => a + b, 0), b = t(x) > t(y) ? x : y; return { v: this.V, P: [...M.values()].sort((p, q) => p.t - q.t).slice(-this.CAP), g: b.g, min: b.min }; },
  get mine() { return this.data ? this.data.P.filter((p) => p.k === 'c') : []; },
  get n() { return this.data ? this.data.P.reduce((s, p) => s + (p.k === 'c'), 0) : 0; },

  // ---------- un brano in numeri ----------
  // quanto è carico rispetto ai brani dello stesso genere, da 0 a 1. Le classifiche si rifanno solo quando cambia la libreria
  rank(f) {
    const n = lib.tracks.length; if (this._rn !== n) { this._rn = n; this._rk = null; }
    if (!this._rk) { const by = { all: [] }, L = lib.tracks, st = Math.max(1, Math.floor(L.length / 600)); let k = 0; for (let i = 0; i < L.length; i += st) if (L[i].a) { const q = SetPath.feat(L[i]); (by[q.g] = by[q.g] || []).push(q.x); by.all.push(q.x); k++; } for (const g in by) by[g].sort((a, b) => a - b); if (k >= 20) this._rk = by; else return this.pos(by.all, f.x); }
    const L = this._rk[f.g]; return this.pos(L && L.length >= 8 ? L : this._rk.all, f.x);
  },
  pos(L, x) { if (L.length < 2) return 0.5; let a = 0, b = L.length; while (a < b) { const m = (a + b) >> 1; if (L[m] < x) a = m + 1; else b = m; } return clamp(a / (L.length - 1), 0, 1); },
  // quante serate fa l'ha già suonato: i cavalli di battaglia
  plays(t) {
    const H = SetHistory.data, k = H.length; if (this._pk !== k) { this._pk = k; this._pl = new Map(); for (const s of H.slice(0, -1)) for (const id of new Set(s.items.map((x) => Votes.id(x.key)))) this._pl.set(id, (this._pl.get(id) || 0) + 1); }
    return this._pl.get(t._vid || (t._vid = Votes.id(t.key))) || 0;
  },
  // [BPM, numero e lettera della tonalità, genere, carica, serate in cui è già passato, aggiunto da poco, stesso artista, voto del percorso di sempre]
  num(t, a, q = 0) { const f = SetPath.feat(t), g = this.GI.indexOf(Automix.family(f.g)); return [+f.bpm.toFixed(2), f.num, f.let === 'A' ? 1 : 0, g < 0 ? 3 : g, +this.rank(f).toFixed(2), this.plays(t), t.added && Date.now() - t.added < 30 * 864e5 ? 1 : 0, a && a.art && a.art === f.art ? 1 : 0, +q.toFixed(3)]; },
  phase(m) { return m < 30 ? 0 : m < 100 ? 1 : 2; },

  // ---------- perché quello e non un altro ----------
  // rapporto tra due brani: [passo di BPM, metà o doppio tempo, quanto stanno bene le tonalità]
  rel(a, b) { const t = bestTempoRatio(b[0], a[0]); return [t.r - 1, t.mult !== 1, SetPath.key({ num: a[1], let: a[2] ? 'A' : 'B' }, { num: b[1], let: b[2] ? 'A' : 'B' }, 1 / t.r)]; },
  // i motivi possibili di una scelta. ph: momento della serata, cy: brani dall'ultimo respiro, pk: brani dall'ultimo picco
  phi(a, b, ph, cy, pk, x = new Float64Array(this.NF)) {
    const [s, half, key] = this.rel(a, b), A = Math.abs(s), d = b[4] - a[4], one = (v) => (v ? 1 : 0), up = one(!half && s > 0.01 && s <= 0.05), jump = one(!half && A > 0.1), same = one(a[3] === b[3]), dn = one(d < -0.15), hit = Math.min(1, Math.log2(1 + b[5]) / 3), still = one(!half && A <= 0.01);
    x.fill(0); x[0] = still; x[1] = up; x[2] = one(!half && s < -0.01 && s >= -0.05); x[3] = one(!half && A > 0.05 && A <= 0.1); x[4] = jump; x[5] = one(half); x[6] = key; x[7] = same; x[8] = one(d > 0.15); x[9] = dn; x[10] = b[4] - 0.5; x[11] = b[7]; x[12] = hit; x[13] = b[6];
    if (b[3] < 3) x[14 + b[3]] = 1; x[17 + ph] = b[4] - 0.5; x[20 + ph] = up; x[23] = dn * one(a[4] >= 0.8); x[24] = one(b[4] >= 0.8 && pk >= 3); x[25] = dn * one(cy >= 4); x[26] = jump * one(a[3] === 1 || a[3] === 2); x[27] = key * one(a[3] === 0); x[28] = same * one(ph === 2); x[29] = up * one(a[3] === 0); x[30] = one(half && a[0] >= 150); x[31] = hit * one(ph === 2);
    x[32] = (a[4] - 0.5) * (b[4] - 0.5) * 4; x[33] = (b[4] - 0.5) ** 2 * 4; return x; // tiene il livello o cerca il contrasto; estremi o via di mezzo
  },
  dot(w, x) { let s = 0; for (let i = 0; i < x.length; i++) s += w[i] * x[i]; return s; },
  rows(P) { return P.filter((p) => p.C.length > 1).map((p) => ({ w: p.k === 'r' ? 0.5 : 1, q: p.C.map((c) => c[8] * this.BETA), X: p.C.map((c) => this.phi(p.a, c, this.phase(p.m), p.s[1] || 0, p.s[2] || 0)) })); },
  // pesi che rendono più probabili le scelte fatte (Newton, con un freno verso zero: con poche scelte si spostano poco)
  *solve(R) {
    const n = this.NF, w = new Float64Array(n); if (!R.length) return w;
    for (let it = 0; it < 9; it++) {
      const g = new Float64Array(n), H = Array.from({ length: n }, () => new Float64Array(n)); for (let i = 0; i < n; i++) { g[i] = -2 * w[i]; H[i][i] = 2; }
      for (let r = 0; r < R.length; r++) {
        const { X, q, w: k } = R[r], u = X.map((x, i) => q[i] + this.dot(w, x)), top = Math.max(...u), e = u.map((v) => Math.exp(v - top)), z = e.reduce((a, b) => a + b, 0), m = new Float64Array(n);
        X.forEach((x, j) => { const p = e[j] / z; for (let i = 0; i < n; i++) m[i] += p * x[i]; }); for (let i = 0; i < n; i++) g[i] += k * (X[0][i] - m[i]);
        X.forEach((x, j) => { const p = (k * e[j]) / z; if (p < 1e-5) return; for (let a = 0; a < n; a++) { const da = (x[a] - m[a]) * p; if (da) for (let b = 0; b <= a; b++) H[a][b] += da * (x[b] - m[b]); } }); if (r % 8 === 7) yield;
      }
      // H·s = g, per eliminazione: H è simmetrica e il freno la tiene lontana da zero
      for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) H[a][b] = H[b][a]; const s = g.slice(); for (let a = 0; a < n; a++) for (let r = a + 1; r < n; r++) { const f = H[r][a] / H[a][a]; if (!f) continue; for (let b = a; b < n; b++) H[r][b] -= f * H[a][b]; s[r] -= f * s[a]; }
      let big = 0; for (let a = n - 1; a >= 0; a--) { for (let b = a + 1; b < n; b++) s[a] -= H[a][b] * s[b]; s[a] /= H[a][a]; } for (let i = 0; i < n; i++) { const d = clamp(s[i], -1, 1); w[i] = clamp(w[i] + d, -6, 6); big = Math.max(big, Math.abs(d)); } if (big < 0.01) break; yield;
    }
    return w;
  },
  // su scelte mai viste: posto del brano scelto davvero tra quelli possibili. mrr = 1 se è sempre il primo, top = quante volte è tra i primi tre
  score(R, w) { let mrr = 0, top = 0; for (const { X, q } of R) { const u = X.map((x, i) => q[i] + (w ? this.dot(w, x) : 0)), k = 1 + u.filter((v, i) => i && v >= u[0]).length; mrr += 1 / k; if (k <= 3) top++; } return { mrr: mrr / R.length, top }; },
  // un giro a pezzetti di pochi millesimi: chi suona non se ne accorge. Prova: si impara dalla prima parte e si indovina l'ultima, mai vista
  async fit() {
    const run = (this._fr = (this._fr || 0) + 1), P = this.data ? this.data.P : [], mine = P.filter((p) => p.k === 'c' && p.C.length > 4); if (mine.length < 10) { this.W = this.test = null; return; }
    let test = null; if (mine.length >= this.MIN) { const h = Math.max(8, Math.round(mine.length * 0.25)), cut = mine[mine.length - h].t, A = await SetPath.drive(this.solve(this.rows(P.filter((p) => p.t < cut)))); if (run !== this._fr) return; const R = this.rows(mine.slice(-h)), a = this.score(R, A), b = this.score(R, null); test = { n: h, of: Math.round(R.reduce((s, r) => s + r.X.length, 0) / h), top: a.top, base: b.top, good: a.mrr > b.mrr + 0.02 && a.top >= b.top && a.top > R.reduce((s, r) => s + 3 / r.X.length, 0) * 1.25 }; }
    const w = await SetPath.drive(this.solve(this.rows(P))); if (run !== this._fr) return; this.W = w; this.test = test; this._s = null; this._mix = null; Styles.paint();
  },
  // le regole che valgono adesso. Con una Soul ricevuta guida lei; quello che manca, e le abitudini nette di chi la usa, vengono da chi suona.
  // Senza, le proprie: solo se hanno indovinato meglio del percorso di sempre, e un po' alla volta
  rules() {
    const u = Styles.src(6), v = Styles.src(8), m = this._mix, on = this.on; if (m && m.u === u && m.v === v && m.t === Styles.trial && m.on === on && m.W === this.W && m.ok === this.test && m.r === this._rev) return m.w;
    const own = this.on && !Styles.trial && this.W && this.test && this.test.good ? this.W : null, k = this.n / (this.n + 40), get = (s) => { const g = s && s.soul; return { off: s === Styles.OFF, G: g && g.w ? g.w.map((x) => x / 100) : null, c: g && g.w ? g.n / (g.n + 12) : 0 }; }, S = [get(u), get(v)]; // due nodi: scelta dei brani ed energia della serata
    let w = null; if (own || S[0].G || S[1].G) { w = new Float64Array(this.NF); for (let i = 0; i < w.length; i++) { const { off, G, c } = S[+this.NRG.has(i)]; if (!off) w[i] = (G ? G[i] * c : 0) + (own ? own[i] * k * (1 - 0.7 * c) : 0); } }
    this._mix = { w, u, v, t: Styles.trial, on, W: this.W, ok: this.test, r: this._rev }; return w;
  },
  // spinta della Soul sul brano b dopo a, nella stessa misura dei punti del percorso (setpath.js). ahead: quanti brani più avanti nella serata
  NRG: new Set([8, 9, 10, 17, 18, 19, 23, 24, 25, 32, 33]), // i motivi che parlano di quanto è carico un brano
  pull(a, b, cy = 0, pk = 0, ahead = 0) {
    const w = this.rules(); if (!w) return 0; const F = (f) => { const v = (f._ln = f._ln || {}), n = this._rn + '|' + this._pk; if (v.n !== n) { v.n = n; v.x = this.num(f.t); } return v.x; }, x = F(a), y = F(b), m = this.minutes() + ahead * 2.5; y[7] = a.art && a.art === b.art ? 1 : 0;
    return clamp(this.dot(w, this.phi(x, y, this.phase(m), cy, pk, this._x || (this._x = new Float64Array(this.NF)))) / this.BETA, -0.8, 0.8);
  },

  // ---------- la serata ----------
  minutes() { return this.ev && Date.now() - this.ev.last < this.GAP ? (Date.now() - this.ev.t0) / 60000 : 0; },
  evening() {
    const now = Date.now(); if (!this.ev || now - this.ev.last > this.GAP) { const L = this.data.P[this.data.P.length - 1]; this.ev = L && now - L.t < this.GAP ? { t0: L.e, last: now, st: null } : { t0: now, last: now, st: null }; }
    this.ev.last = now; return this.ev;
  },

  // ---------- ascolto ----------
  get off() { return !this.on || !this.data || !ctx || Hold.on || Jam.on; },
  init() {
    this.load(); const me = this, wrap = (o, k, f) => { const was = o[k]; o[k] = function (...a) { return f.call(this, () => was.apply(this, a), ...a); }; }, safe = (f) => { try { f(); } catch (e) { console.warn('soul', e); } };
    // brani scelti da lui: caricati a mano (schermo, console, telefono) o messi in coda; quelli presi dall'Automix sono segnati in _auto
    wrap(Deck.prototype, 'load', function (go, t) { const auto = this._auto === t, old = this.track, heard = this._lh; this._auto = null; safe(() => { if (t && !auto && !me.off) { me.pick.add(t.id); if (old && old !== t && old.a && !heard) me.no(old); } }); this._lh = false; return go(); });
    wrap(Automix, 'add', function (go, t) { const r = go(); if (r !== false && t) me.pick.add(t.id); return r; });
    wrap(Automix, 'next', async function (go, t) { const r = await go(); if (r && t) me.pick.add(t.id); return r; });
    wrap(Automix, 'addMany', (go, L) => { if (L.length <= 3) for (const t of L) me.pick.add(t.id); return go(); });
    wrap(Automix, 'moveTo', function (go, i, j) { const t = this.queue[i]; if (t && j < i) me.pick.add(t.id); return go(); });
    wrap(Automix, 'remove', function (go, i) { const t = this.queue[i]; if (t) { me.pick.delete(t.id); me.no(t); } return go(); });
    wrap(Automix, 'mixNow', function (go) { const O = this.on && this.lead; if (O && !this.trans && this.plan) me.now = O.track; return go(); });
    // gesti: gli stessi da schermo, tastiera, console e telefono. L'Automix non passa da qui
    wrap(HandFx.prototype, 'start', function (go) { if (!this.on) me.gest(this.d, 'fx:' + HAND_FX[this.sel][0]); return go(); });
    wrap(Hands, 'scratchStart', (go, d) => { const r = go(); if (r) me.gest(d, 'scratch'); return r; });
    wrap(Hands, 'rollStart', (go, d) => { me.gest(d, 'roll'); return go(); }); wrap(Hands, 'brakeStart', (go, d) => { me.gest(d, 'brake'); return go(); }); wrap(Hands, 'censor', (go, d, on) => { if (on) me.gest(d, 'censor'); return go(); });
    wrap(Deck.prototype, 'setLoop', function (go) { if (!this.loop) me.gest(this, 'loop'); return go(); }); wrap(Deck.prototype, 'beatJump', function (go) { me.gest(this, 'jump'); return go(); }); wrap(Deck.prototype, 'hotCue', function (go, i, del) { if (!del && this.hot[i] != null) me.gest(this, 'cue'); return go(); });
    setInterval(() => safe(() => this.tick()), 250);
  },
  no(t) { if (t && t.a && !t.wasPlayed && !this.off) { this.rej = this.rej.filter((x) => x !== t).concat(t).slice(-4); } },
  level(d) { return Guard.level(d); },
  hear(d) { return !!d.a && !!d.track && !d.remote && !d.track.peer && this.level(d) > 0.05; },
  gest(d, id) {
    if (Sign.me) return; Sign.stop(d); // un gesto della Soul non si impara, e lascia il posto a chi suona
    if (this.off || d.remote || !this.hear(d)) return; const now = performance.now(), k = d.id + id, L = this._g || (this._g = {}); const near = now - (L[k] || -1e9) < 1500; L[k] = now; if (near) return;
    const g = (this.data.g[id] = this.data.g[id] || { n: 0, w: [0, 0, 0], f: [0, 0, 0, 0], p: [0, 0, 0] }), b = d.beatOf(d.pos), nx = this.next(d.a, b); g.n++; g.w[this.hear(d.other) ? 0 : nx != null && nx - b <= 16 ? 1 : 2]++; const f = this.GI.indexOf(Automix.family(Automix.genreOf(d.a, d.track))); g.f[f < 0 ? 3 : f]++; g.p[this.phase(this.minutes())]++; this._dirty = true;
  },
  // prossimo punto forte dopo il beat b: il drop o l'inizio di un ritornello
  next(a, b) { const dr = Automix.dropOf(a), L = (a.sec || []).filter((x) => x.to === 'ritornello').map((x) => x.beat); if (dr > b) L.push(dr); let m = null; for (const x of L) if (x > b + 0.5 && (m == null || x < m)) m = x; return m; },
  tick() {
    const now = performance.now(), dt = Math.min(1, (now - (this._t || now)) / 1000); this._t = now; if (this.off) { this.c = this.lead = null; return; }
    const { A, B } = decks; if (!A.playing && !B.playing && !this.lead) return; const on = { A: this.hear(A), B: this.hear(B) }; for (const d of [A, B]) if (on[d.id]) d._lh = true;
    if (on.A || on.B) { this.evening(); this.data.min[this.phase(this.minutes())] += dt / 60; }
    let L = this.lead, c = this.c; if (L && L.d.track !== L.t && !(c && c.O === L.d)) L = this.lead = null;
    if (!L) { const d = on.A ? A : on.B ? B : null; if (d) this.lead = { d, t: d.track, s: 0, b0: d.beatOf(d.pos), quiet: 0 }; return; }
    const O = L.d, I = O.other; if (on[O.id] && O.track === L.t) { L.s += dt; L.quiet = 0; } else L.quiet += dt;
    if (!c) {
      if (on[I.id] && I.track !== L.t) { if (L.s >= this.HEARD) this.begin(L, O, I, now); else if (L.quiet > 0) this.lead = { d: I, t: I.track, s: 0, b0: I.beatOf(I.pos), quiet: 0 }; }
      else if (L.quiet > 15) { this.lead = null; if (this._dirty) this.flush(); } return;
    }
    if (c.I.track !== c.tI) { this.c = null; return; }
    if (on[I.id]) { c.quiet = 0; c.heard += dt * 1000; } else if ((c.quiet += dt * 1000) > this.GONE) { this.c = null; return; } // era una prova
    const out = !on[O.id] || O.track !== c.tO; if (!out) { c.gone = 0; c.pO = O.pos; this.watch(c); } else if (!c.gone) c.gone = now;
    if (c.gone && now - c.gone > this.GONE && c.heard > this.TRY) this.done(c);
  },
  begin(L, O, I, now) {
    const pO = O.pos, k = O.beatOf(pO), kI = I.beatOf(I.pos), a = O.a, ch = this.next(a, k);
    this.c = { O, I, tO: L.t, tI: I.track, aO: a, aI: I.a, t0: now, gone: 0, quiet: 0, heard: 0, pO, dur: O.buffer ? O.buffer.duration : a.duration, S: [], bl: a.beatLen / Math.max(0.3, O.rate), by: Automix.on && !Automix.oneShot ? 'q' : Automix.trans ? 'x' : 'h',
      mo: { air: Math.round(L.s), aft: Math.round(k - Automix.dropOf(a)), lead: Math.round(Automix.dropOf(I.a) - kI), phr: Math.abs(((k - a.phraseOffset) % 16 + 24) % 16 - 8) <= 1 ? 1 : 0, cho: 0 }, dj: this.pick.has(I.track.id), now: this.now === L.t }; this.now = null;
  },
  // le mani durante il passaggio, quattro volte al secondo: volumi, bassi, EQ e filtri dei due deck
  watch(c) {
    if (c.by !== 'h' || c.S.length > 600) return; const m = (d) => mixerState[d.id] || {}, x = m(c.O), y = m(c.I);
    c.S.push([(performance.now() - c.t0) / 1000 / c.bl, this.level(c.O), this.level(c.I), x.low || 0, y.low || 0]); if (Math.max(...[x.mid, x.hi, y.mid, y.hi].map((v) => Math.abs(v || 0))) > 0.3) c.eq = 1; if (Math.max(Math.abs(x.filter || 0), Math.abs(y.filter || 0)) > 0.3) c.filt = 1;
  },
  hands(c) {
    const S = c.S, beats = (c.gone - c.t0) / 1000 / c.bl; if (beats > 200) return null; const h = { beats: +beats.toFixed(1), eq: c.eq ? 1 : 0, filt: c.filt ? 1 : 0 }; if (beats < 6 || S.length < 8) return h;
    const r = (b) => +clamp(b / beats, 0, 1).toFixed(2), tI = Math.max(...S.map((s) => s[2])), tO = Math.max(...S.map((s) => s[1])), i = S.find((s) => s[2] >= tI * 0.5); if (i) h.inn = r(i[0]);
    let p = 0; S.forEach((s, j) => { if (s[1] >= tO * 0.95) p = j; }); const o = S.slice(p).find((s) => s[1] < tO * 0.8), z = S.slice(p).find((s) => s[1] < tO * 0.2); h.out = o ? r(o[0]) : 1; h.spd = o ? +Math.max(0, (z ? z[0] : beats) - o[0]).toFixed(1) : 0;
    const b = S.find((s, j) => s[3] < -0.5 || (j && S[j - 1][4] < -0.5 && s[4] > -0.3)); if (b) h.bass = r(b[0]); return h;
  },
  done(c) {
    this.c = null; this.pick.delete(c.tI.id); const E = this.evening(), I = c.I; this.lead = { d: I, t: c.tI, s: c.heard / 1000, b0: 0, quiet: 0 }; if (!c.tO.a || !c.tI.a) return;
    const sp = (t) => { const f = SetPath.feat(t); return { ...f, p: this.rank(f) }; }, fa = sp(c.tO), fb = sp(c.tI), st = E.st && E.st.f.t === c.tO ? E.st : SetPath.start(fa), mode = $('#amEnergy').value, m = (Date.now() - E.t0) / 60000;
    // voto del percorso di sempre, senza il pizzico di caso e senza i voti ai passaggi: serve da confronto
    const Q = (f) => { const tr = bestTempoRatio(f.bpm, fa.bpm), e = { f, step: tr.r - 1, mult: tr.mult }, x = fa.mood, y = f.mood, k = SetPath.kind(st, e); return 0.3 * SetPath.key(fa, f, 1 / tr.r) + 0.12 * (x && y ? 1 - Math.min(1, Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / 0.3) : 0.5) - (Automix.family(fa.g) !== Automix.family(f.g) ? 0.12 : 0) - (fa.art && fa.art === f.art ? 0.2 : 0) + 0.55 * SetPath.tempo(st, e, mode) + SetPath.shape(st, e, k, mode); };
    const rej = this.rej.filter((t) => t !== c.tI && t !== c.tO && t.a); this.rej = [];
    if (c.dj || rej.length || c.now) {
      // cosa si poteva mettere: un po' di brani a caso della libreria, non ancora passati, più quelli che ha scartato
      const L = Usb.pool(), alt = new Set(rej), want = c.dj ? this.ALT : 0; for (let i = 0; i < want * 12 && alt.size < want + rej.length && L.length; i++) { const t = L[(Math.random() * L.length) | 0]; if (t.a && !t.wasPlayed && t !== c.tI && t !== c.tO && t.status !== 'errore') alt.add(t); }
      const F = (t) => { const f = sp(t); return this.num(t, fa, Q(f)); }, mo = c.by !== 'q' || c.now ? c.mo : null; if (mo) { const pO = c.pO, k = gBeatOf(c.aO, pO), n = this.next(c.aO, k); mo.out = +clamp(pO / c.dur, 0, 1).toFixed(2); mo.cho = n != null && n - k <= 8 ? 1 : 0; }
      const p = { t: Date.now(), e: E.t0, m: +m.toFixed(1), by: c.by, k: c.dj ? 'c' : rej.length ? 'r' : 'm', s: [st.hold, st.cyc, st.peak].map((x) => Math.min(99, x)), a: this.num(c.tO, null), C: [F(c.tI), ...[...alt].map(F)], mo, ha: c.by === 'h' ? this.hands(c) : null };
      this.data.P.push(p); if (this.data.P.length > this.CAP) this.data.P.shift(); this.flush(); this.felt();
    }
    const tr = bestTempoRatio(fb.bpm, fa.bpm), e = { f: fb, step: tr.r - 1, mult: tr.mult }; E.st = SetPath.after(st, e, SetPath.kind(st, e));
  },
  flush() { this._dirty = false; this.save(); this.changed(); },
  // ha imparato: il cervellino accanto a "Mixa ora" si accende un attimo. La prima volta lo dice a parole
  felt() { const e = $('#amBy canvas'); if (e) Soul.rush(e); if (localStorage.getItem(this.K)) return; try { localStorage.setItem(this.K, '1'); } catch (x) { } toast('La tua Soul impara da come mixi. Resta su questo computer, la spegni in Impostazioni, Switch', 6000); },

  // ---------- le sei parti, come viaggiano nella scheda: solo somme e mediane ----------
  // tratti di una scelta: quante volte ci sono nei brani scelti e quante ce ne sarebbero stati pescando a caso tra quelli che poteva mettere
  TR: ['still', 'up', 'down', 'jump', 'half', 'key', 'clash', 'same', 'other', 'artist', 'hit', 'gem', 'new', 'rise', 'calm', 'peak'],
  traits(a, b) {
    const [s, half, key] = this.rel(a, b), A = Math.abs(s), d = b[4] - a[4];
    return [!half && A <= 0.01, !half && s > 0.01 && s <= 0.08, !half && s < -0.01 && s >= -0.08, !half && A > 0.08, half, key >= 0.8, key < 0.4, a[3] === b[3], a[3] !== b[3], b[7], b[5] >= 3, b[5] === 0, b[6], d > 0.15, d < -0.15, b[4] >= 0.8].map((v) => (v ? 1 : 0));
  },
  med(L, min = 1) { L = L.filter((x) => typeof x === 'number').sort((x, y) => x - y); return L.length >= min ? L[L.length >> 1] : null; },
  beats(m) { return m == null ? 0 : m >= 48 ? 64 : m >= 20 ? 32 : m >= 12 ? 16 : 8; },
  soul() {
    if (this._s) return this._s; if (!this.data) return null; const C = this.mine, M = this.data.P.filter((p) => p.mo), H = this.data.P.filter((p) => p.ha), r2 = (x) => (x == null ? null : +x.toFixed(2)); if (C.length < 8 && H.length < 3) return null;
    // selezione: i tratti in tutto e per situazione. t* = momento della serata, g* = genere di chi usciva, pk = dopo un brano molto carico
    const s = {}, put = (k, y, o) => { const q = (s[k] = s[k] || { n: 0, y: y.map(() => 0), o: y.map(() => 0) }); q.n++; y.forEach((v, i) => { q.y[i] += v; q.o[i] += o[i]; }); };
    for (const p of C) { const L = p.C.slice(1), y = this.traits(p.a, p.C[0]), o = y.map(() => 0); if (!L.length) continue; for (const c of L) this.traits(p.a, c).forEach((v, i) => (o[i] += v / L.length)); put('all', y, o); put('t' + this.phase(p.m), y, o); if (p.a[3] < 3) put('g' + p.a[3], y, o); if (p.a[4] >= 0.8) put('pk', y, o); }
    for (const k in s) s[k].o = s[k].o.map((x) => +x.toFixed(1));
    const by = (L, f, min) => [0, 1, 2].map((i) => L.filter((p) => p.a[3] === i)).map((Q) => this.med(Q.map(f), min) || 0), ph = (L, f, min) => [0, 1, 2].map((i) => L.filter((p) => this.phase(p.m) === i)).map((Q) => this.med(Q.map(f), min) || 0), share = (L, f) => (L.length ? r2(L.reduce((n, p) => n + (f(p) ? 1 : 0), 0) / L.length) : null), air = (p) => (p.mo.air >= 20 && p.mo.air <= 480 ? p.mo.air : null), A = M.filter((p) => air(p));
    const m = M.length >= 5 ? { n: M.length, air: this.med(A.map(air), 5) || 0, g: by(A, air, 5), p: ph(A, air, 5), out: r2(this.med(M.map((p) => p.mo.out))), aft: this.med(M.map((p) => p.mo.aft)), lead: this.med(M.map((p) => p.mo.lead)), wait: share(M, (p) => p.mo.lead >= 4 && p.mo.lead <= 72), cho: share(M, (p) => p.mo.cho), phr: share(M, (p) => p.mo.phr) } : null;
    // energia: quanto erano carichi i brani scelti, ogni 20 minuti di serata; ogni quanti brani respira e quando mette il primo colpo grosso
    const e = { n: C.length, c: Array.from({ length: 9 }, (_, i) => { const Q = C.filter((p) => Math.min(8, Math.floor(p.m / 20)) === i); return Q.length >= 2 ? r2(Q.reduce((x, p) => x + p.C[0][4], 0) / Q.length) : -1; }), br: 0, pk: 0, at: 0 }, ev = new Map(); for (const p of C) (ev.get(p.e) || ev.set(p.e, []).get(p.e)).push(p);
    const br = C.filter((p) => p.C[0][4] - p.a[4] <= -0.2).length, pk = C.filter((p) => p.C[0][4] >= 0.8).length; e.br = br >= 2 ? Math.round((C.length / br) * 10) / 10 : 0; e.pk = pk >= 2 ? Math.round((C.length / pk) * 10) / 10 : 0; e.at = Math.round(this.med([...ev.values()].filter((L) => L.length >= 5).map((L) => { const x = L.find((p) => p.C[0][4] >= 0.8); return x ? x.m : null; })) || 0);
    const B = H.filter((p) => p.ha.beats >= 6), h = H.length >= 3 ? { n: H.length, len: by(B, (p) => p.ha.beats, 3).map((x) => (x ? this.beats(x) : 0)), all: this.beats(this.med(B.map((p) => p.ha.beats), 3)), inn: r2(this.med(B.map((p) => p.ha.inn), 3)), out: r2(this.med(B.map((p) => p.ha.out), 3)), bass: r2(this.med(B.map((p) => p.ha.bass), 3)), spd: this.med(B.map((p) => p.ha.spd), 3), cut: share(H, (p) => p.ha.beats < 3), eq: share(H, (p) => p.ha.eq), filt: share(H, (p) => p.ha.filt), low: share(B, (p) => p.ha.bass != null) } : null;
    // firma: quante volte ogni gesto torna in un'ora, e dove
    const hr = this.data.min.reduce((a, b) => a + b, 0) / 60, g = hr >= 0.3 ? Object.entries(this.data.g).filter(([, x]) => x.n >= 3).sort((x, y) => y[1].n - x[1].n).slice(0, 8).map(([k, x]) => [k, Math.min(999, +(x.n / hr).toFixed(1)), x.n, ...x.w, ...x.p.map((v, i) => (this.data.min[i] >= 10 ? +((v / this.data.min[i]) * 60).toFixed(1) : -1)), ...x.f]) : [];
    return (this._s = { n: C.length, ev: ev.size, w: this.W ? [...this.W].map((x) => Math.round(x * 100)) : null, s, m, e, h, g });
  },
  // arrivata da fuori: si rifà con i soli campi conosciuti, ogni numero nei suoi limiti. null = non c'è
  card(o) {
    if (!o || typeof o !== 'object') return null; const n = (x, a, b, z = 0) => (typeof x === 'number' && isFinite(x) ? clamp(x, a, b) : z), nul = (x, a, b) => n(x, a, b, null), L = (x, k, a, b, z = 0) => Array.from({ length: k }, (_, i) => n(Array.isArray(x) ? x[i] : 0, a, b, z)), len = (x) => ([8, 16, 32, 64].includes(x) ? x : 0), T = this.TR.length, s = {};
    for (const k of ['all', 't0', 't1', 't2', 'g0', 'g1', 'g2', 'pk']) { const q = o.s && typeof o.s === 'object' && Object.hasOwn(o.s, k) && o.s[k]; if (q && q.n > 0) { const c = Math.round(n(q.n, 1, 9999)); s[k] = { n: c, y: L(q.y, T, 0, c), o: L(q.o, T, 0, c) }; } }
    const m = o.m && typeof o.m === 'object' ? { n: n(o.m.n, 1, 9999, 1), air: n(o.m.air, 0, 480), g: L(o.m.g, 3, 0, 480), p: L(o.m.p, 3, 0, 480), out: nul(o.m.out, 0, 1), aft: nul(o.m.aft, -999, 2000), lead: nul(o.m.lead, -2000, 999), wait: nul(o.m.wait, 0, 1), cho: nul(o.m.cho, 0, 1), phr: nul(o.m.phr, 0, 1) } : null;
    const h = o.h && typeof o.h === 'object' ? { n: n(o.h.n, 1, 9999, 1), len: Array.from({ length: 3 }, (_, i) => len(o.h.len && o.h.len[i])), all: len(o.h.all), inn: nul(o.h.inn, 0, 1), out: nul(o.h.out, 0, 1), bass: nul(o.h.bass, 0, 1), spd: nul(o.h.spd, 0, 200), cut: nul(o.h.cut, 0, 1), eq: nul(o.h.eq, 0, 1), filt: nul(o.h.filt, 0, 1), low: nul(o.h.low, 0, 1) } : null;
    const c = { n: Math.round(n(o.n, 0, 9999)), ev: Math.round(n(o.ev, 0, 9999)), w: Array.isArray(o.w) && o.w.length === this.NF ? L(o.w, this.NF, -600, 600) : null, s, m, e: { n: n(o.e && o.e.n, 0, 9999), c: L(o.e && o.e.c, 9, -1, 1, -1), br: n(o.e && o.e.br, 0, 99), pk: n(o.e && o.e.pk, 0, 99), at: n(o.e && o.e.at, 0, 720) }, h, g: (Array.isArray(o.g) ? o.g : []).slice(0, 8).filter((x) => Array.isArray(x) && Object.hasOwn(this.names(), x[0])).map((x) => [x[0], ...L(x.slice(1), 12, -1, 9999)]) };
    return c.n || h || m ? c : null;
  },

  // ---------- raccontate a parole, ognuna con i suoi perché dentro ----------
  names() { if (!this._nm) { this._nm = { scratch: 'Scratch', roll: 'Roll', brake: 'Stop vinile', censor: 'Al contrario', loop: 'Loop', jump: 'Salti', cue: 'Hot cue', stem: 'Voce o base spenta', echo: 'Echo' }; for (const [k, v] of HAND_FX) this._nm['fx:' + k] = v; } return this._nm; },
  TN: { still: ['Stesso BPM', 'resta sullo stesso tempo'], up: ['BPM su', 'sale di BPM a piccoli passi'], down: ['BPM giù', 'scende di BPM a piccoli passi'], jump: ['Salti di BPM', 'salta di BPM, oltre l\'8%'], half: ['Tempo doppio o metà', 'passa a metà o doppio tempo'], key: ['In tonalità', 'resta in tonalità vicina'], clash: ['Tonalità lontane', 'mette tonalità lontane'], same: ['Stesso genere', 'resta nello stesso genere'], other: ['Cambio genere', 'cambia genere'], artist: ['Stesso artista', 'due di fila dello stesso artista'], hit: ['Cavalli di battaglia', 'brani già suonati in almeno 3 serate'], gem: ['Mai suonati', 'brani mai passati prima'], new: ['Appena arrivati', 'brani aggiunti nell\'ultimo mese'], rise: ['Alza', 'mette un brano più carico'], calm: ['Abbassa', 'mette un brano più calmo'], peak: ['Colpi grossi', 'brani tra i più carichi del loro genere'] },
  CN: { t0: 'in apertura', t1: 'a metà serata', t2: 'dopo un\'ora e 40', g0: 'dopo un brano house o club', g1: 'dopo un rap o trap', g2: 'dopo un reggaeton', pk: 'dopo un colpo grosso' },
  il(x, a = '') { const n = Math.round(x * 100), v = n === 8 || n === 11 || (n >= 80 && n < 90); return (a ? (n === 0 ? 'allo ' : v ? 'all\'' : 'al ') : n === 0 ? 'lo ' : v ? 'l\'' : 'il ') + n + '%'; },
  // sei punti della spina. c: scheda, old: i cinque punti di prima (genere, BPM, durata, volumi, in onda), che ora stanno dentro
  points(c, mine, old) {
    const S = c.soul || { n: 0, ev: 0, s: {}, m: null, e: { n: 0, c: [], br: 0, pk: 0, at: 0 }, h: null, g: [] }, pct = (x) => Math.round(x * 100) + '%', il = (x, a) => this.il(x, a), cap = (x) => x[0].toUpperCase() + x.slice(1), A = S.s.all, TR = this.TR, kid = (k, v, t, n = 0.5, kids = []) => ({ k, v: String(v), t, n: clamp(n, 0, 1), kids }), time = (x) => fmtTime(x).replace(/\.\d+$/, ''), wait = mine ? 'Sto guardando come suoni: si riempie da sola mentre mixi.' : 'Ancora pochi dati per dirlo.', on = (p) => p && !p.off;
    // un tratto della selezione, coi momenti in cui cambia: è il perché
    const trait = (id) => { const i = TR.indexOf(id), y = A.y[i] / A.n, o = A.o[i] / A.n, W = Object.keys(this.CN).filter((k) => S.s[k] && S.s[k].n >= 6).map((k) => [k, S.s[k].y[i] / S.s[k].n]).filter((x) => Math.abs(x[1] - y) >= 0.12).sort((p, q) => Math.abs(q[1] - y) - Math.abs(p[1] - y)).slice(0, 4); return kid(this.TN[id][0], pct(y), `${cap(this.TN[id][1])}: ${il(y)} delle volte. Pescando a caso tra i suoi brani sarebbe ${il(o)}.${W.length ? ' Cambia ' + W.map(([k, v]) => `${this.CN[k]} (${pct(v)})`).join(', ') + '.' : ''}`.replace('i suoi brani', mine ? 'i tuoi brani' : 'i suoi brani'), 0.25 + Math.abs(y - o), W.map(([k, v]) => kid(cap(this.CN[k]), pct(v), `${cap(this.CN[k])}: ${this.TN[id][1]} ${il(v)} delle volte, di solito ${il(y)}.`, v))); };
    const far = (id) => { const i = TR.indexOf(id); return Math.abs(A.y[i] - A.o[i]) / Math.sqrt(A.o[i] + 1); }, ready = A && A.n >= 8, sel = ready ? ['still', 'up', 'down', 'half', 'key', 'same', 'artist', 'hit', 'gem', 'new'].filter((id) => far(id) > 0.6).sort((p, q) => far(q) - far(p)).slice(0, 5) : [], T = mine && this.test;
    const P = [{ k: 'Selezione', v: ready ? S.n + ' scelte' : '?', off: !ready && !on(old[0]) && !on(old[1]), t: ready ? `${sel.length ? 'Rispetto a pescare a caso: ' + sel.slice(0, 3).map((id) => { const i = TR.indexOf(id); return `${this.TN[id][1]} ${A.y[i] >= A.o[i] ? 'più' : 'meno'} spesso (${pct(A.y[i] / A.n)})`; }).join(', ') + '.' : 'Per ora sceglie un po\' di tutto.'}${T ? ` Messa alla prova su ${T.n} tue scelte mai viste: il tuo brano era tra i primi 3 su ${T.of} per ${T.top} volte, senza la tua Soul ${T.base}.` : ''}` : 'Quale brano mette dopo un altro, e perché. ' + wait, kids: [...sel.map(trait), ...old.slice(0, 2).filter(on).map((p) => kid(p.k, p.v, p.t))] }];
    const m = S.m, air = m && m.air, ctx = (L, N, f) => L.map((x, i) => (x ? kid(N[i], f(x), `${N[i]}: ${f(x)}.`) : null)).filter(Boolean), GN = ['House e club', 'Rap e trap', 'Reggaeton'], PN = ['In apertura', 'A metà serata', 'Dopo un\'ora e 40'];
    P.push({ k: 'Momento', v: air ? time(air) : on(old[4]) ? old[4].v : '?', off: !m && !on(old[4]), t: m ? [air && `Un brano resta in onda circa ${time(air)}`, m.wait != null && `fa entrare il nuovo prima del suo drop ${il(m.wait)} delle volte`, m.cho != null && m.cho >= 0.2 && `esce appena prima di un ritornello o di un drop ${il(m.cho)} delle volte`, m.phr != null && `attacca a inizio frase ${il(m.phr)} delle volte`].filter(Boolean).map((x, i) => (i ? x : cap(x))).join(', ') + '.' : on(old[4]) ? old[4].t : 'Quando fa entrare e uscire un brano. ' + wait, kids: m ? [air && kid('In onda', time(air), `Quanto resta un brano prima del prossimo: circa ${time(air)}.`, 0.6, [...ctx(m.g, GN, time), ...ctx(m.p, PN, time)]), m.lead != null && kid('Prima del drop', m.lead > 0 ? m.lead + ' beat' : 'già passato', m.lead > 0 ? `Il nuovo si comincia a sentire ${m.lead} beat prima del suo drop.` : 'Di solito il nuovo entra quando il suo drop è già passato.', m.wait || 0), m.aft != null && kid('Dopo il drop', m.aft > 0 ? m.aft + ' beat' : 'prima', m.aft > 0 ? `Comincia a uscire ${m.aft} beat dopo il drop di chi è in onda.` : 'Cambia prima ancora che chi è in onda sia arrivato al drop.'), m.phr != null && kid('A inizio frase', pct(m.phr), `Attacca all'inizio di una frase di 16 beat ${il(m.phr)} delle volte.`, m.phr), m.cho != null && kid('Taglia prima', pct(m.cho), `Esce negli 8 beat prima di un ritornello o di un drop ${il(m.cho)} delle volte.`, m.cho)].filter(Boolean) : [] });
    const e = S.e, E = e.c.map((x, i) => [i, x]).filter((x) => x[1] >= 0), hi = E.length > 2 ? E.reduce((a, b) => (b[1] > a[1] ? b : a)) : null, slot = (i) => (i === 8 ? 'dopo 2 ore e 40' : `tra ${i * 20} e ${i * 20 + 20} minuti`), go = E.length > 1 ? E[E.length - 1][1] - E[0][1] : 0, se = ready && E.length;
    P.push({ k: 'Energia', v: !se ? '?' : E.length < 2 ? pct(E[0][1]) : go > 0.12 ? 'Sale' : go < -0.12 ? 'Scende' : 'Costante', off: !se, t: se ? [hi && `Il punto più alto arriva ${slot(hi[0])}`, e.br && `respira ogni ${Math.round(e.br)} brani circa`, e.pk && `mette un colpo grosso ogni ${Math.round(e.pk)}`, e.at && `il primo dopo ${e.at} minuti`].filter(Boolean).map((x, i) => (i ? x : cap(x))).join(', ') + '. Carico vuol dire rispetto agli altri brani dello stesso genere.' : 'Come sale e come respira la serata. ' + wait, kids: se ? [kid('Curva', E.length + ' tappe', 'Quanto sono carichi i brani, ogni 20 minuti: ' + E.map(([i, x]) => `${slot(i)} ${pct(x)}`).join(', ') + '.', 0.8, E.map(([i, x]) => kid(cap(slot(i)), pct(x), `${cap(slot(i))} i brani sono carichi ${il(x, 1)}.`, x))), ...['rise', 'calm', 'peak'].map(trait)] : [] });
    const h = S.h, L4 = (x) => x / 4 + (x === 4 ? ' battuta' : ' battute'), lenAll = (h && h.all) || c.len;
    P.push({ k: 'Mani', v: lenAll ? L4(lenAll) : h && h.cut > 0.5 ? 'Tagli' : on(old[3]) ? old[3].v : '?', off: !h && !on(old[2]) && !on(old[3]), t: h ? [lenAll && `Di solito tiene insieme i due brani per ${L4(lenAll)}`, h.bass != null && `i bassi cambiano di mano ${il(h.bass, 1)} del passaggio`, h.spd != null && (h.spd <= 2 ? 'chiude il fader di colpo' : `chiude il fader in ${Math.round(h.spd)} beat`), h.cut && `taglia netto ${il(h.cut)} delle volte`].filter(Boolean).map((x, i) => (i ? x : cap(x))).join(', ') + '.' : on(old[2]) ? old[2].t : 'Come si muovono volumi, bassi ed EQ in un passaggio. ' + wait, kids: [...(h ? [lenAll && kid('Durata', L4(lenAll), `Per quanto suonano insieme i due brani: di solito ${L4(lenAll)}.`, lenAll / 64, ctx(h.len, GN, L4)), h.bass != null && kid('Bassi', pct(h.bass), `Scambia i bassi ${il(h.bass, 1)} del passaggio, e lo fa ${il(h.low || 0)} delle volte.`, h.low || 0.3), h.spd != null && kid('Fader', h.spd <= 2 ? 'Di colpo' : Math.round(h.spd) + ' beat', h.spd <= 2 ? 'Chiude il brano che esce di colpo.' : `Chiude il brano che esce in ${Math.round(h.spd)} beat.`), h.eq != null && kid('Medi e alti', pct(h.eq), `Muove medi o alti ${il(h.eq)} delle volte.`, h.eq), h.filt != null && kid('Filtro', pct(h.filt), `Usa il filtro ${il(h.filt)} delle volte.`, h.filt), h.cut != null && kid('Tagli netti', pct(h.cut), `Passa in meno di una battuta ${il(h.cut)} delle volte.`, h.cut)].filter(Boolean) : on(old[2]) ? [kid('Durata', old[2].v, old[2].t)] : []), ...(on(old[3]) ? [kid('Volumi', old[3].v, old[3].t)] : [])] });
    const G = S.g, top = G.length ? Math.max(...G.map((x) => x[1])) : 1, N = this.names(), wh = ['durante il mix', 'prima di un drop o di un ritornello', 'a brano da solo'];
    P.push({ k: 'Firma', v: G.length ? N[G[0][0]] : '?', off: !G.length, t: G.length ? `I gesti che tornano di più: ${G.slice(0, 3).map((x) => { const w = x.slice(3, 6), i = w.indexOf(Math.max(...w)); return `${N[x[0]]} (${x[1]} volte l'ora, soprattutto ${wh[i]})`; }).join(', ')}. L'Automix li rifà negli stessi posti, senza esagerare.` : 'Effetti, loop, scratch e stop: quali, dove e quanto spesso. ' + wait, kids: G.map((x) => { const w = x.slice(3, 6), n = Math.max(1, w[0] + w[1] + w[2]); return kid(N[x[0]], x[1] + '/ora', `${N[x[0]]}: ${x[1]} volte l'ora. ${cap(wh.map((k, i) => `${k} ${pct(w[i] / n)}`).join(', '))}.`, x[1] / top, [...wh.map((k, i) => (w[i] ? kid(cap(k), pct(w[i] / n), `${N[x[0]]} ${k}: ${il(w[i] / n)} delle volte.`, w[i] / n) : null)), ...x.slice(6, 9).map((v, i) => (v > 0 ? kid(PN[i], v + '/ora', `${PN[i]}: ${v} volte l'ora.`, v / top) : null))].filter(Boolean)); }) });
    // rischio: quello che poteva fare spesso e non ha fatto mai, e quanto osa nei momenti diversi
    const RK = ['jump', 'half', 'clash', 'other', 'artist'], never = A && A.n >= 25 ? RK.filter((id) => { const i = TR.indexOf(id); return !A.y[i] && A.o[i] >= 3; }) : [], bold = (q) => { const f = (id) => q.y[TR.indexOf(id)] / q.n; return (f('jump') + f('clash') + f('other')) / 3; }, b = ready ? bold(A) : 0, bw = ready ? ['t0', 't1', 't2'].filter((k) => S.s[k] && S.s[k].n >= 6) : [];
    P.push({ k: 'Rischio', v: !ready ? '?' : b < 0.12 ? 'Prudente' : b > 0.32 ? 'Osa molto' : 'Osa il giusto', off: !ready, t: ready ? `${never.length ? 'Non fa mai: ' + never.map((id) => this.TN[id][0].toLowerCase()).join(', ').replace(/bpm/g, 'BPM') + '. ' : ''}Tra salti di BPM, tonalità lontane e cambi di genere rischia ${il(b)} delle volte${bw.length > 1 ? ': ' + bw.map((k) => `${this.CN[k]} ${pct(bold(S.s[k]))}`).join(', ') : ''}. Chi osa ha più tagli e gesti nei passaggi, chi è prudente più fusioni.` : 'Cosa non fa mai e quanto osa, in apertura e nei momenti forti. ' + wait, kids: ready ? RK.filter((id) => { const i = TR.indexOf(id); return A.o[i] >= 0.5 || A.y[i]; }).map((id) => { const k = trait(id); return never.includes(id) ? { ...k, v: 'Mai', t: `Mai, su ${A.n} scelte. Pescando a caso sarebbe successo circa ${Math.round(A.o[TR.indexOf(id)])} volte.`, kids: [] } : k; }) : [] });
    return P;
  },
};
