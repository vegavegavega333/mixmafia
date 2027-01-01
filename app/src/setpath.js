// ---------- Percorso del set: i prossimi 10 brani scelti insieme, non uno alla volta ----------
// Prima l'Automix cercava solo il brano migliore subito dopo quello in onda. Qui si provano tante strade in parallelo (beam search) guardando
// qualche brano oltre la fine, e vince quella che sta meglio nel suo insieme: tempo fermo per più brani e poi un gradino, energia che cresce fino
// a un picco, poi un respiro. Le misure vengono dai set di riferimento (Maloney, trap ITA, reggaeton); come suonano gli switch non cambia.
//
// La coda resta del DJ. Quello che aggiunge o sposta lui vince: tutto fino al suo ultimo brano non si tocca, il percorso riempie solo quello che
// viene dopo. "links" dice dopo quale brano era stato pensato ogni pezzo: se l'incastro cambia, si rifà da lì in poi tenendo il più possibile.
const SetPath = {
  SIZE: 10, AHEAD: 4, BEAM: 40,
  ids: new Set(), links: new Map(), roles: new Map(), skip: new Set(), next: null, seed: (Math.random() * 1e9) | 0,
  ROLE: { peak: 'picco', breath: 'respiro', up: 'sale', down: 'scende', half: 'cambio di tempo' },
  // voto del DJ sul passaggio da a a b, da -1 a 1. Vale in una sola direzione: b dopo a non dice niente su a dopo b
  vote(a, b) { return 0; }, // eslint-disable-line no-unused-vars

  // tempo: tol = variazione che conta come "fermo", up = gradino, hold = quanti brani allo stesso tempo prima di salire
  STAIR: { open: { tol: 0.01, up: 0.022, w: 0.016, hold: [3, 6] }, trap: { tol: 0.008, up: 0.013, w: 0.012, hold: [2, 5] } },
  // energia: dopo quanti brani serve un respiro, e da quando comincia a mancare
  WAVE: { climb: [5, 8], wave: [3, 5] },

  // ---------- cosa si sa di ogni brano ----------
  feat(t) {
    const a = t.a, m = t.bpmMult || 1; if (t._sp && t._sp.a === a && t._sp.m === m && t._sp.tag === t.genre) return t._sp;
    const mood = Automix.moodOf(a), loud = isFinite(a.loudDb) ? (a.loudDb + 30) / 3 : a.energy;
    return (t._sp = { t, a, m, tag: t.genre, id: t.id, bpm: trackBpm(t), num: a.key.camelotNum, let: a.key.camelotLetter, g: Automix.genreOf(a, t), mood,
      x: a.energy * 0.7 + loud * 0.3 + (mood ? mood[0] : 0.5), p: 0.5,
      art: Same.of(t).main });
  },
  // energia da 0 a 1 rispetto agli altri brani dello stesso genere (se sono pochi, rispetto a tutti): un reggaeton "forte" si misura coi reggaeton
  rank(F) {
    const by = {}; for (const f of F) (by[f.g] = by[f.g] || []).push(f);
    const few = []; const put = (L) => { L.sort((a, b) => a.x - b.x); L.forEach((f, i) => { f.p = L.length > 1 ? i / (L.length - 1) : 0.5; }); };
    for (const g in by) if (by[g].length >= 8) put(by[g]); else few.push(...by[g]);
    if (few.length) { const all = F.map((f) => f.x).sort((a, b) => a - b); for (const f of few) { let k = 0; while (k < all.length && all[k] < f.x) k++; f.p = all.length > 1 ? k / (all.length - 1) : 0.5; } }
  },

  // ---------- il mood che sceglie il DJ ----------
  // Se comincia a cambiare lui i brani vuol dire che il mood di prima non gli andava: il percorso vira verso quelli che mette (Vega, 31/12)
  // e si allontana da quelli che ha sostituito. Uno solo conta a metà, dal terzo in poi in pieno; si attenua piano mentre scorrono i brani dell'Automix
  picks: [], noes: [], turned: false,
  chose(t, instead) {
    if (!t || !Automix.on) return; this.picks = [...this.picks.filter((x) => x.t !== t), { t, w: 1 }].slice(-4); this.turned = true;
    if (instead && instead !== t) { this.noes = [...this.noes.filter((x) => x !== instead), instead].slice(-3); this.skip.add(instead.id); }
  },
  passed(t) { if (this.picks.some((x) => x.t === t)) return; for (const x of this.picks) x.w *= 0.88; this.picks = this.picks.filter((x) => x.w > 0.25); if (!this.picks.length) this.noes = []; },
  forget() { this.picks = []; this.noes = []; this.turned = false; },
  alike(f, g) {
    const x = f.mood, y = g.mood;
    return (Automix.family(f.g) === Automix.family(g.g) ? 0.45 : 0) + 0.2 * Math.max(0, 1 - Math.abs(bestTempoRatio(f.bpm, g.bpm).r - 1) / 0.12)
      + 0.2 * (x && y ? 1 - Math.min(1, Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / 0.3) : 0.5) + 0.15 * Math.max(0, 1 - Math.abs(f.x - g.x) / 3);
  },
  lean(f) {
    const P = this.picks.filter((x) => x.t.a); if (!P.length) return 0; let s = 0, w = 0, n = 0;
    P.forEach((p, i) => { const k = p.w * (1 + i); s += k * this.alike(f, this.feat(p.t)); w += k; n += p.w; }); // l'ultimo scelto conta di più
    for (const t of this.noes) if (t.a) n && (s -= w * 0.25 * this.alike(f, this.feat(t)) / this.noes.length);
    return 0.7 * Math.min(1, 0.2 + n * 0.3) * (s / w);
  },

  // ---------- quanto sta bene b dopo a ----------
  // stesse regole di compat(): se il tempo cambia tanto, la tonalità di chi esce si sposta
  key(a, b, r) {
    const s = 12 * Math.log2(r), sh = Math.abs(s) >= 0.5 ? Math.round(s) : 0, n = camShift(b.num, sh), T = this._key || (this._key = {}), k = a.num * 64 + n * 4 + (a.let === 'A' ? 2 : 0) + (b.let === 'A' ? 1 : 0);
    return T[k] !== undefined ? T[k] : (T[k] = keyRelation(a.num, a.let, n, b.let).s);
  },
  pair(a, b, seed) {
    const tr = bestTempoRatio(b.bpm, a.bpm), step = tr.r - 1, x = a.mood, y = b.mood;
    let s = 0.3 * this.key(a, b, 1 / tr.r) + 0.12 * (x && y ? 1 - Math.min(1, Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / 0.3) : 0.5);
    if (Automix.family(a.g) !== Automix.family(b.g)) s -= 0.12;
    if (a.art && a.art === b.art) s -= 0.2;
    const v = this.vote(a.t, b.t); s += v > 0 ? 0.35 * v : 0.6 * v;
    // un filo di caso, diverso a ogni percorso: due serate con gli stessi brani non escono uguali
    let h = Math.imul(a.id * 73856093 ^ b.id * 19349663 ^ seed, 2654435761); h = Math.imul(h ^ (h >>> 15), 2246822519);
    return { f: b, s: s + ((h >>> 16) / 65536) * 0.06, step, mult: tr.mult };
  },
  tempo(st, e, mode) {
    const a = st.f, s = mode === 'down' ? -e.step : e.step, abs = Math.abs(s);
    if (e.mult !== 1) return a.bpm >= 150 && st.hold >= 2 && abs < 0.08 ? 0.8 : 0.1; // metà tempo: solo in cima alla scala
    if (Automix.freeBpm(a.g)) return Math.max(0.45, 1 - abs / 0.25);                 // brani al loro BPM, salti anche grandi
    if (mode === 'keep' || mode === 'wave') return Math.max(0, 1 - abs / 0.12) * (s < -0.015 ? 0.8 : 1);
    if (mode === 'climb' && a.g === 'club') return Math.max(0, 1 - abs / 0.08) * (s < -0.015 ? 0.8 : 1);
    const S = this.STAIR[a.g] || this.STAIR.open, [lo, hi] = mode === 'climb' ? S.hold : [1, 2], n = st.hold;
    if (abs <= S.tol) return n < lo ? 1 : n <= hi ? 0.85 : Math.max(0.4, 0.85 - 0.08 * (n - hi));
    if (s < 0) return s > -0.03 ? 0.12 : 0.05;
    const f = Math.exp(-(((s - Math.max(S.up, S.tol)) / S.w) ** 2) / (s > S.up ? 2 : 6)); // un gradino un po' più corto va quasi bene lo stesso
    return Math.max(0.05, f * (n >= lo ? 1 : 0.35 + 0.15 * n / lo));
  },
  kind(st, e) {
    const S = this.STAIR[st.f.g] || this.STAIR.open, d = e.f.p - st.f.p;
    if (e.f.p >= 0.8 && st.peak >= 3 && st.cyc >= 2) return 'peak';
    if (e.f.p <= 0.5 && d <= -0.2) return 'breath';
    return e.mult !== 1 ? 'half' : e.step > S.tol ? 'up' : e.step < -S.tol ? 'down' : '';
  },
  // stato dopo aver aggiunto un brano: da quanti brani il tempo è fermo (hold), dall'ultimo respiro (cyc), dall'ultimo picco (peak)
  after(st, e, k) {
    const S = this.STAIR[st.f.g] || this.STAIR.open, still = e.mult === 1 && Math.abs(e.step) <= S.tol && Math.abs(e.f.bpm / st.base - 1) <= S.tol * 1.5;
    return { f: e.f, hold: still ? st.hold + 1 : 1, base: still ? st.base : e.f.bpm, cyc: k === 'breath' ? 0 : st.cyc + 1, peak: e.f.p >= 0.8 ? 0 : st.peak + 1, up: e.step > S.tol && e.mult === 1 };
  },
  shape(st, e, k, mode) {
    const d = e.f.p - st.f.p;
    if (mode === 'up' || mode === 'down') return 0.25 * (1 - Math.min(1, Math.abs((mode === 'up' ? d : -d) - 0.07) / 0.35));
    if (mode === 'keep') return 0.25 * (1 - Math.min(1, Math.abs(d) / 0.35));
    const [min, late] = this.WAVE[mode] || this.WAVE.climb;
    if (k === 'breath') return st.cyc >= min ? 0.3 + (st.peak <= 1 ? 0.08 : 0) : -0.25; // il respiro arriva dopo il picco
    let v = k === 'peak' ? 0.22 + (st.up || e.step > 0.008 ? 0.08 : 0) : e.f.p >= 0.8 ? -0.12 : 0.15 * (1 - Math.min(1, Math.abs(d - 0.07) / 0.35));
    if (st.cyc >= late) v -= 0.05 * (st.cyc - late + 1);
    return v;
  },
  start(f) { return { f, hold: 1, base: f.bpm, cyc: 1, peak: f.p >= 0.8 ? 0 : 3, up: false }; },

  // ---------- ricerca ----------
  // seq = brani già suonati o decisi (l'ultimo è quello da cui si parte), pool = brani tra cui scegliere. Cede il passo a ogni riga: vedi drive()
  *search(seq, pool, n, o) {
    const F = [], S = [];
    for (let i = 0; i < pool.length; i++) { { const f = this.feat(pool[i]); f.ln = this.lean(f); F.push(f); } if (i % 8 === 7) yield; }
    for (const t of seq) S.push(this.feat(t));
    this.rank([...new Set([...F, ...S])]); yield;
    const mode = o.mode, seed = o.seed, old = o.old || new Map(), rows = new Map();
    let st = this.start(S[0]); for (let i = 1; i < S.length; i++) { const e = this.pair(S[i - 1], S[i], seed); st = this.after(st, e, this.kind(st, e)); }
    // per ogni brano di partenza i candidati migliori, presi da ogni gruppo (tempo fermo, su, altro × energia bassa, media, alta):
    // così le strade possibili restano tutte aperte anche con migliaia di brani
    const row = (a) => {
      let r = rows.get(a.id); if (r) return r;
      const G = Array.from({ length: 9 }, () => []);
      for (const b of F) {
        if (b === a) continue; const e = this.pair(a, b, seed), abs = Math.abs(e.step), L = G[(abs <= 0.01 ? 0 : e.step > 0 && e.step < 0.05 ? 1 : 2) * 3 + (b.p < 0.4 ? 0 : b.p < 0.8 ? 1 : 2)];
        if (old.get(b.id) === a.id) e.s += 0.15; else if (old.has(b.id)) e.s += 0.04;
        if (e.mult === 1 && abs > 0.08 && !Automix.freeBpm(a.g)) e.s -= 0.15;
        e.q = e.s - abs; if (L.length < 8) { L.push(e); if (L.length === 8) L.sort((x, y) => y.q - x.q); } else if (e.q > L[7].q) { let i = 7; while (i > 0 && L[i - 1].q < e.q) { L[i] = L[i - 1]; i--; } L[i] = e; }
      }
      rows.set(a.id, r = G.flat()); return r;
    };
    let beam = [{ st, sc: 0, prev: null, k: '' }], done = beam[0];
    for (let d = 0; d < n + this.AHEAD && beam.length; d++) {
      const out = [];
      for (const b of beam) {
        const used = [], art = []; for (let x = b; x.prev; x = x.prev) { used.push(x.st.f.t); if (art.length < 3) art.push(x.st.f.art); }
        for (const e of row(b.st.f)) {
          const f = e.f; if (used.some((t) => Same.song(t, f.t))) continue; // stesso pezzo da un altro file o in un'altra versione: no
          const k = this.kind(b.st, e);
          out.push({ e, k, b, sc: b.sc + e.s + 0.55 * this.tempo(b.st, e, mode) + this.shape(b.st, e, k, mode) + f.ln + Learn.pull(b.st.f, f, b.st.cyc, b.st.peak, d) - (f.art && art.indexOf(f.art) > 0 ? 0.06 : 0) });
        }
        yield;
      }
      if (!out.length) break;
      out.sort((x, y) => y.sc - x.sc);
      const per = new Map(); beam = []; // non più di 4 strade che finiscono sullo stesso brano, altrimenti si somigliano tutte
      for (const x of out) { const c = per.get(x.e.f.id) || 0; if (c >= 4) continue; per.set(x.e.f.id, c + 1); beam.push({ st: this.after(x.b.st, x.e, x.k), sc: x.sc, prev: x.b, k: x.k }); if (beam.length >= this.BEAM) break; }
      done = beam[0]; yield;
    }
    const path = []; for (let x = done; x.prev; x = x.prev) path.unshift({ t: x.st.f.t, k: x.k });
    return path.slice(0, n);
  },
  // la ricerca gira a pezzetti di pochi millisecondi: con migliaia di brani la grafica e i tempi dell'Automix non se ne accorgono
  async drive(it) {
    for (;;) { const t0 = performance.now(); let r; do r = it.next(); while (!r.done && performance.now() - t0 < 6); if (r.done) return r.value; await new Promise((f) => setTimeout(f, 0)); }
  },

  // brani ancora da suonare, a pezzetti: la prima volta vanno letti titolo e artisti di tutta la libreria
  *free(busy, songs) {
    yield* Quality.build(); const L = Usb.pool(), out = [];
    for (let i = 0; i < L.length; i++) { const t = L[i]; if (t.a && t.status !== 'errore' && !busy.has(t.id) && !songs.has(t) && !Quality.worse(t)) out.push(t); if (i % 32 === 31) yield; }
    return out;
  },

  // ---------- coda ----------
  auto(t) { return this.ids.has(t.id); },
  // quanti brani in testa alla coda sono decisi dal DJ (fino all'ultimo messo o spostato da lui)
  fixed(q = Automix.queue) { let i = q.length; while (i > 0 && this.auto(q[i - 1])) i--; return i; },
  get live() { return Automix.on && !Automix.oneShot && $('#amAuto').checked; },
  // la coda l'ha riscritta il DJ (playlist, ordine): i segni di prima non valgono più
  reset() { this.ids.clear(); this.links.clear(); this.roles.clear(); this.run = (this.run || 0) + 1; this.p = null; },
  own(list) { for (const t of list) { this.ids.delete(t.id); this.links.delete(t.id); this.roles.delete(t.id); this.skip.delete(t.id); } },
  // brani del DJ: entrano prima del percorso, dopo quelli che ha già messo lui
  add(list) {
    const s = Same.group(list), q = Automix.queue.filter((t) => !(this.auto(t) && s.has(t)));
    this.own(list); const at = this.fixed(q); q.splice(at, 0, ...list); Automix.queue = q; this.sync();
  },
  strip() { Automix.queue = Automix.queue.slice(0, this.fixed()); this.reset(); Automix.renderQueue(); },
  before() {
    const seq = [...Automix.played].slice(-12).map(byId).filter((t) => t && t.a), push = (t) => { if (t && t.a && !seq.includes(t)) seq.push(t); };
    const L = Automix.lead; if (L && L.track && L.track.a) { const i = seq.indexOf(L.track); if (i >= 0) seq.splice(i, 1); seq.push(L.track); }
    if (!Automix.on) for (const d of [decks.A, decks.B].sort((a, b) => b.playing - a.playing)) push(d.track);
    push(this.next); return seq;
  },
  later() { clearTimeout(this._t); this._t = setTimeout(() => { if (this.live && Automix.queue.length < this.SIZE) this.sync(); }, 1500); },
  // riporta il percorso a 10 brani. Se qualcosa non torna più (brano spostato, tolto, aggiunto) rifà solo da lì. fresh = tutto da capo
  sync(fresh, force) { return (this.p = this.make(fresh, force)); },
  async make(fresh, force) {
    if (!force && !this.live) return;
    const run = this.run = (this.run || 0) + 1, AM = Automix;
    if (fresh) this.seed = (Math.random() * 1e9) | 0;
    const n0 = this.fixed(); if (n0 >= this.SIZE) { if (n0 < AM.queue.length) { AM.queue = AM.queue.slice(0, n0); AM.renderQueue(); } return; } // coda del DJ già lunga: decide lui
    let seq = this.before(); const head = AM.queue.slice(0, n0), tail = AM.queue.slice(n0), old = new Map(fresh || this.turned ? [] : this.links);
    if (!seq.length) { const t = head.find((x) => x.a) || (lib.sel && lib.sel.a ? lib.sel : Usb.pool().find((x) => x.a)); if (!t) return; seq = [t]; }
    const busy = new Set([...AM.played, ...AM.broken, ...seq.map((t) => t.id), ...head.map((t) => t.id)]); for (const d of [decks.A, decks.B]) if (d.track && (AM.on || d.track === seq[0])) busy.add(d.track.id);
    // canzoni già suonate, in onda o in coda: non tornano nemmeno da un altro file
    const songs = Same.group(Same.ids(busy).filter((t) => !AM.broken.has(t.id))); // se un file non si legge, l'altra copia va bene
    seq = [...seq, ...head.filter((t) => t.a && !seq.includes(t))];
    const keep = []; if (!fresh && !this.turned) for (const t of tail) { if (busy.has(t.id) || songs.has(t) || !t.a || this.links.get(t.id) !== seq[seq.length - 1].id) break; keep.push(t); seq.push(t); busy.add(t.id); songs.add(t); }
    const n = this.SIZE - head.length - keep.length; let add = [];
    if (n > 0) {
      const free = await this.drive(this.free(busy, songs)); if (run !== this.run) return this.p;
      const o = { mode: $('#amEnergy').value, seed: this.seed, old };
      const pool = free.filter((t) => !this.skip.has(t.id));
      if (pool.length) add = await this.drive(this.search(seq, pool, n, o));
      if (!add.length && !head.length && !keep.length && free.length > pool.length && run === this.run) add = await this.drive(this.search(seq, free, n, o)); // sono rimasti solo quelli tolti a mano
      if (run !== this.run) return this.p; // nel frattempo è cambiato qualcosa: vale la richiesta più recente
      if (!force && !this.live) return;
    }
    const auto = new Set(head.filter((t) => this.auto(t)).map((t) => t.id)), links = new Map(), roles = new Map();
    for (const id of auto) { links.set(id, this.links.get(id)); if (this.roles.has(id)) roles.set(id, this.roles.get(id)); }
    let prev = seq[seq.length - 1 - keep.length];
    for (const t of keep) { auto.add(t.id); links.set(t.id, prev.id); roles.set(t.id, this.roles.get(t.id) || ''); prev = t; }
    for (const { t, k } of add) { auto.add(t.id); links.set(t.id, prev.id); roles.set(t.id, k); prev = t; }
    this.ids = auto; this.links = links; this.roles = roles; this.turned = false;
    AM.queue = [...head, ...keep, ...add.map((x) => x.t)]; AM.renderQueue();
  }
};
