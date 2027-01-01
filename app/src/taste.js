// ---------- Il gusto di chi suona: cosa dicono i cuori e i pollici giù sugli switch degli ALTRI brani ----------
// Votes vale per la coppia votata. Qui da tutti i voti si ricava quanto a questa persona piace ogni tipo di switch, e chooseStyle lo usa
// per scegliere più spesso quelli che piacciono e più di rado quelli bocciati. Non esclude niente e non decide durata e punto d'uscita.
// Un voto conta tutto dove i BPM sono distanti uguale e il genere è lo stesso, meno altrove. Senza voti tutto resta com'era.
// Segue l'interruttore "Il tuo stile". Va tutto in locale: funziona anche senza account e senza rete.
const Taste = {
  _t: null, _k: '', _id: null, _n: -1, LIKED: 2.5, // LIKED: almeno due cuori nella stessa situazione
  get on() { return SetMemory.on; },
  // di ogni voto resta la situazione: distanza di BPM e genere di chi usciva. I pollici giù dati prima di segnarla la prendono dallo storico
  feat(how) { return how && typeof how.diff === 'number' ? { d: +how.diff.toFixed(3), g: how.g || (how.genre === 'trap' || how.genre === 'club' ? how.genre : null) } : null; }, // i primi voti non segnavano il genere: trap e house si leggono dal piano
  list() {
    const k = Votes.rev + '|' + SetHistory.data.length + '|' + VoteSync.user(); if (this._t && this._k === k) return this._t;
    const L = []; let H = null;
    for (const [a, m] of Votes.from) for (const [b, r] of m) if (VoteSync.mine(r)) for (const st of Object.keys(r.s)) {
      if (!fxById(st)) continue; // set vecchi, senza tipo
      let f = r.f && r.f[st]; if (!f) { f = this.feat(r.how && r.how.style === st ? r.how : (H = H || VoteSync.past().H).get([a, b, st].join('\n'))); if (f) (r.f = r.f || {})[st] = f; } else if (!f.g && r.how && r.how.style === st) f = r.f[st] = this.feat(r.how) || f;
      L.push({ st, v: r.s[st], b: f ? SetMemory.bucket(f.d) : null, g: f && f.g, a });
    }
    this._k = k; return (this._t = L);
  },
  // genere di chi usciva. Fino al 24/12/2026 anche il rap era segnato come reggaeton: se il brano è in libreria si guarda com'è adesso
  genre(x) {
    if (!Automix.freeBpm(x.g)) return x.g;
    if (this._n !== lib.tracks.length) { this._n = lib.tracks.length; this._id = new Map(lib.tracks.map((t) => [Votes.id(t.key), t])); }
    const t = this._id.get(x.a); return t && t.a ? Automix.genreOf(t.a, t) : x.g;
  },
  // quanto pesa un tipo: 1 = come sempre, sopra piace, sotto no. Un voto solo sposta poco, tanti d'accordo spostano molto, mai fino a zero
  w(st, diff, g) {
    const s = Styles.of(st); if (s === Styles.OFF) return 1; // questa zona è spenta: come MixMafia
    return s ? Styles.w(st, diff, g, Styles.trial ? 1 : this.own(st, diff, g), s) : this.own(st, diff, g); // con la Soul di un altro DJ guida lei, e si fonde con chi suona
  },
  own(st, diff, g) {
    if (!this.on || !Votes.from.size) return 1;
    const bk = SetMemory.bucket(diff), fam = Automix.family(g); let up = 0, dn = 0;
    for (const x of this.list()) if (x.st === st) { const q = (x.b === bk ? 1 : x.b ? 0.35 : 0.5) * (x.g && Automix.family(this.genre(x)) === fam ? 1 : 0.7); if (x.v > 0) up += q; else dn += q; }
    return clamp((1 + 0.9 * up) / (1 + 0.9 * dn), 0.12, 6);
  },
  // a sorte, ma pesata. suit: quanto ogni tipo sta bene ai due brani di adesso (Automix.fit). Con pesi tutti uguali è la scelta di prima
  pick(L, diff, g, suit) {
    if (!L.length) return undefined;
    const W = L.map((st) => this.w(st, diff, g) * (suit ? suit(st) : 1)); let r = Math.random() * W.reduce((s, x) => s + x, 0); for (let i = 0; i < L.length; i++) { r -= W[i]; if (r < 0) return L[i]; } return L[L.length - 1];
  },
  // i tipi che piacciono in questa situazione, tra quelli che a questa distanza di BPM suonano bene
  liked(diff, g) { if (Styles.cur) return Styles.liked(diff, g); if (!this.on || (!Votes.from.size && !Styles.mixed)) return []; const k = SetMemory.bucket(diff); return [...new Set([...RANDOM_POOLS[k], ...FAST_POOLS[k]])].filter((st) => this.w(st, diff, g) >= this.LIKED); },
  get n() { return this.list().length; },
  // da mostrare: i due tipi con più cuori che pollici giù (almeno due di scarto)
  top() { const S = {}; for (const x of this.list()) S[x.st] = (S[x.st] || 0) + x.v; return Object.entries(S).filter((x) => x[1] >= 2).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([k]) => STYLE_NAMES[k]); },
};
