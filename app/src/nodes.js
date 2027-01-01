// ======================= Automix Soul: i Nodi =======================
// Una Soul ha dodici parti: sei zone del cervello (le famiglie di switch) e sei lungo la spina (selezione, momento, energia, mani, firma, rischio).
// Ognuna è un Nodo e può venire da un'altra parte: dalla mia Soul, da quella di un amico, o essere spenta (lì vale lo stile di MixMafia).
// mix = { Soul di partenza ('' = la mia): { parte: da dove } }, con da dove = 'me', 'off' o la chiave della scheda. Quello che non c'è segue la Soul di partenza.
// Chi prepara gli switch chiede sempre src(parte): una scheda, null = quello di chi suona, OFF = niente. Senza Nodi è la Soul scelta, come sempre.
Object.defineProperties(Styles, Object.getOwnPropertyDescriptors({
  OFF: Object.freeze({ off: true }), NODES: ['Blend', 'Vocal', 'Loop', 'Effect', 'Cut', 'Vinyl', 'Selection', 'Timing', 'Energy', 'Hands', 'Signature', 'Risk'],
  mixOk(m) {
    const o = {}, key = (k) => typeof k === 'string' && k.length < 60 && /\|[0-9a-f]{12}$/.test(k); if (!m || typeof m !== 'object') return o;
    for (const b of Object.keys(m).slice(0, 60)) if ((b === '' || key(b)) && m[b] && typeof m[b] === 'object') { const x = {}; for (let i = 0; i < 12; i++) { const s = Object.hasOwn(m[b], i) && m[b][i]; if (s === 'off' || s === 'me' || key(s)) x[i] = s; } if (Object.keys(x).length) o[b] = x; }
    return o;
  },
  part(st) { if (!this._pt) this._pt = new Map(this.FAM.flatMap((L, i) => L.map((s) => [s, i]))); return this._pt.has(st) ? this._pt.get(st) : -1; },
  // la scelta fatta su una parte, se c'è ancora: '' = segue la Soul di partenza
  picked(base, i) { const s = this.mix[base] && this.mix[base][i]; return !s ? '' : s === 'off' || s === 'me' || this.list.some((c) => this.key(c) === s) ? s : ''; },
  src(i) {
    if (!SetMemory.on) return null; if (this.trial) return this.cur; const s = this.picked(this.cur ? this.key(this.cur) : '', i);
    return !s ? this.cur : s === 'off' ? this.OFF : s === 'me' ? null : this.list.find((c) => this.key(c) === s);
  },
  of(st) { const i = this.part(st); return i < 0 ? this.cur : this.src(i); }, // da dove viene quel tipo di switch
  nodes(base) { return this.NODES.map((_, i) => this.picked(base, i)); },
  get mixed() { return SetMemory.on && !this.trial && this.nodes(this.cur ? this.key(this.cur) : '').some((x) => x); },
  setNode(base, i, s) {
    if (s && s !== 'off' && s !== 'me' && !PLAN.has('automix')) { requirePro('automix'); return false; }
    const m = { ...this.mix[base] }; if (s) m[i] = s; else delete m[i]; this.mix = { ...this.mix, [base]: m }; if (!Object.keys(m).length) delete this.mix[base]; this.save();
    const now = this.sel; if (SetMemory.on && !this.trial && (now ? this.key(now) : '') === base && Automix.on) Automix.replan(true); this.changed(); return true;
  },
  unmix(k) { delete this.mix[k]; for (const b in this.mix) for (const i in this.mix[b]) if (this.mix[b][i] === k) delete this.mix[b][i]; this.mix = this.mixOk(this.mix); },
  // da quale scheda viene una parte (c = la Soul di partenza). null = spenta
  cardOf(c, base, i) { const s = this.picked(base, i); return !s ? c : s === 'off' ? null : s === 'me' ? this._me : this.list.find((x) => this.key(x) === s); },
  // com'è fatta: quanto è accesa ogni zona e l'aspetto delle dodici parti. base assente = la scheda da sola, senza Nodi
  view(c, base) {
    const src = this.NODES.map((_, i) => (base == null ? c : this.cardOf(c, base, i))), R = new Map(), rays = (x) => R.get(x) || R.set(x, this.rays(x)).get(x);
    return { rays: src.slice(0, 6).map((x, i) => (x ? rays(x)[i] : 0)), looks: src.map((x) => (x ? Look.of(x) : Look.off)) };
  },
  nodeName(by, i) { return `${by} ${this.NODES[i]} Node`; },
  // la banca di una parte: la Soul di partenza, la mia, quelle degli amici, spenta. has = quella Soul ne sa qualcosa
  bank(c, base, i) {
    const me = this._me, on = this.picked(base, i), name = (x) => (x === me && !Profile.get().name.trim() ? 'La tua' : x.by), row = (s, x) => { const p = this.points(x, x === me)[i]; return { s, c: x, name: this.nodeName(name(x), i), has: !p.off, v: p.v }; }, L = [row('', c)];
    if (base) L.push(row('me', me)); for (const x of this.list) if (this.key(x) !== base) L.push(row(this.key(x), x)); L.push({ s: 'off', c: null, name: 'Spento', has: true, v: 'stile MixMafia' }); return L.map((r) => ({ ...r, on: r.s === on }));
  },
  // una riga che dice cosa c'è di diverso, per l'elenco
  told(base) { const G = new Map(); this.nodes(base).forEach((s, i) => { if (!s) return; const w = s === 'off' ? 'spenti' : s === 'me' ? 'tuoi' : 'di ' + this.list.find((c) => this.key(c) === s).by; G.set(w, [...(G.get(w) || []), this.NODES[i]]); }); return G.size ? 'Nodi: ' + [...G].map(([w, L]) => `${L.join(', ')} ${L.length === 1 ? w.replace('spenti', 'spento').replace('tuoi', 'tuo') : w}`).join('; ') : ''; },
}));
