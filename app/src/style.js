// ======================= Automix Soul: lo stile di un DJ, da mandare a un amico =======================
// Taste e SetMemory imparano da chi suona e valgono per i suoi switch: quella strada non cambia. Qui lo stesso stile diventa una scheda col suo
// nome e la sua foto, che un altro può accendere sui brani suoi. La scheda contiene solo somme: quante volte ogni tipo di switch è piaciuto o no,
// quanto durano i mix, come si aprono i volumi, quanto resta in onda un brano. Mai titoli, file o date dei voti.
// Con la scheda di un altro accesa (cur) le preferenze pesano di più che nel proprio stile: altrimenti sui brani di chi la riceve la differenza
// quasi non si sentirebbe (misurato: test/style.js). Le regole di qualità di makePlan (tonalità, voci, punti d'uscita) restano tutte.
// Come arriva: in chat (Friends) o da un file .automix. Una scheda: { v, id, name, by, photo, at, n: [voti, mix], w: { tipo: { 'BPM|genere': [su, giù] } }, len, hand, air }
const Styles = {
  V: 1, K: 'mmStyle', MIN: 8, FORCE: 1.7, MAX: 40, EXT: '.automix',
  id: null, look: null, mix: {}, list: [], cur: null, held: null, _n: 0, // held: la Soul di un amico scelta ma spenta
  FAM: [['bassswap', 'eqblend', 'xfilter', 'breakdown'], ['vocalswap', 'weave', 'hook'], ['looproll', 'roll', 'bridge'], ['echo', 'reverb', 'filter'], ['slam', 'silence'], ['scratch', 'backspin', 'brake', 'tapestop', 'spinback', 'longspin', 'baby', 'rewind', 'release', 'drag', 'transformer']],
  FAMN: ['Fusioni', 'Voce', 'Loop', 'Eco e filtri', 'Tagli', 'Vinile'],
  I: { in: 'M12 6v12M6 12h12', out: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6z', send: 'M21 3L10 14M21 3l-7 18-4-7-7-4z', save: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14', open: 'M12 15V4M7.5 8.5L12 4l4.5 4.5M5 20h14', ear: 'M4 15v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z', back: 'M15 5l-7 7 7 7', rm: 'M7 7l10 10M17 7L7 17' },

  // ---------- dati ----------
  load() { return (this.ready = this.read()); },
  async read() {
    try { const d = await DB.get('meta', '__styles'), c = this.stored(d); if (c.id) this.id = c.id; this.look = c.look; this.mix = c.mix; this.list = this.merge(c.list, this.list); } catch (e) { }
    // l'aspetto si decide una volta sola. Chi ha già una Soul cresciuta tiene quello che conosce (0), gli altri ne ricevono uno a sorte
    if (this.look == null) { await Votes.ready; const was = Look.ok(+(localStorage.getItem('mmLook') || -1)); this.look = was ?? (Taste.n >= 30 ? 0 : 1 + Math.floor(Math.random() * Look.N)); try { localStorage.setItem('mmLook', this.look); } catch (e) { } } // nel database ci va col primo salvataggio
    const k = localStorage.getItem(this.K); if (k) this[SetMemory.on ? 'cur' : 'held'] = this.list.find((x) => this.key(x) === k) || null;
    this.shrink(); this.changed();
  },
  data() { return { id: this.id, look: this.look, mix: this.mix, list: this.list }; },
  async save() { await this.ready; DB.put('meta', '__styles', this.data()); },
  // letto dal disco o da un backup
  stored(d) { return { id: d && /^[0-9a-f]{12}$/.test(d.id) ? d.id : null, look: d ? Look.ok(d.look) : null, mix: this.mixOk(d && d.mix), list: (d && Array.isArray(d.list) ? d.list : []).map((x) => { const c = this.valid(x); return c && Object.assign(c, { from: String(x.from || '').slice(0, 40) }); }).filter(Boolean).slice(0, this.MAX) }; },
  key(c) { return (c.from || '') + '|' + c.id; },
  // la stessa scheda, dallo stesso amico, una volta sola: vale la più nuova
  merge(x, y) { const M = new Map(); for (const c of [...x, ...y]) { const o = M.get(this.key(c)); if (!o || o.at <= c.at) M.set(this.key(c), c); } return [...M.values()]; },
  // quello che arriva da fuori può essere qualunque cosa: si rifà da capo con i soli campi conosciuti. null = non è una scheda buona
  valid(o) {
    if (!o || typeof o !== 'object' || o.v !== this.V || typeof o.id !== 'string' || !/^[0-9a-f]{12}$/.test(o.id) || typeof o.by !== 'string') return null;
    const num = (x, a, b) => (typeof x === 'number' && isFinite(x) ? clamp(x, a, b) : null), int = (x, b) => Math.round(num(x, 0, b) || 0), by = o.by.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, 40); if (!by) return null;
    const w = {}; let tot = 0;
    for (const f of FX) { if (f.my) continue; const r = o.w && Object.hasOwn(o.w, f.id) && o.w[f.id]; if (!r || typeof r !== 'object') continue; for (const k of Object.keys(r).slice(0, 40)) { if (!/^(near|mid|far|-)\|(club|trap|reggaeton|-)$/.test(k) || !Array.isArray(r[k])) continue; const u = int(r[k][0], 200), d = int(r[k][1], 200); if (u + d) { (w[f.id] = w[f.id] || {})[k] = [u, d]; tot += u + d; } } }
    const soul = Learn.card(o.soul), fx = Lab.fromCard(o.fx); if (!tot && !soul) return null;
    const h = o.hand && typeof o.hand === 'object' ? { inn: num(o.hand.inn, 0, 1), out: num(o.hand.out, 0, 1), bass: num(o.hand.bass, 0, 1), n: Math.max(3, int(o.hand.n, 40)) } : null;
    return { v: this.V, id: o.id, name: 'Automix Soul by ' + by, by, photo: typeof o.photo === 'string' && o.photo.length <= 16000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(o.photo) ? o.photo : '', at: int(o.at, 4e12), look: Look.ok(o.look),
      n: Array.isArray(o.n) ? [int(o.n[0], 9999), int(o.n[1], 9999)] : [0, 0], w, len: [8, 16, 32, 64].includes(o.len) ? o.len : 0, hand: h && (h.inn != null || h.out != null || h.bass != null) ? h : null, air: o.air > 0 ? num(o.air, 45, 360) || 0 : 0, soul, ...(fx.length ? { fx } : {}) };
  },

  // ---------- la mia scheda ----------
  // cosa manca per poterla mandare: 'few' = pochi voti e mix, 'name' = nessun nome da DJ, '' = pronta
  ripe() { return clamp(1 - Math.max(0, this.left()) / this.MIN * 0.6, 0.4, 1); }, // la soul cresce coi voti
  need() { return this.left() > 0 ? 'few' : Profile.get().name.trim() ? '' : 'name'; },
  left() { return this.MIN - Taste.n - Math.max(SetMemory.data.n, Pairs.list.length, Learn.n); },
  mine() {
    if (this.need()) return null;
    if (!this.id) { this.id = [...crypto.getRandomValues(new Uint8Array(6))].map((x) => x.toString(16).padStart(2, '0')).join(''); this.save(); }
    return this.valid(this.make());
  },
  make() {
    const w = {}, put = (st, k, i, n) => { const r = (w[st] = w[st] || {}); (r[k] = r[k] || [0, 0])[i] += n; }, d = SetMemory.data, F = ['club', 'trap', 'reggaeton'];
    for (const x of Taste.list()) { const g = x.g && Automix.family(Taste.genre(x)); put(x.st, (x.b || '-') + '|' + (F.includes(g) ? g : '-'), x.v > 0 ? 0 : 1, 1); }
    for (const b of ['near', 'mid', 'far']) for (const [st, n] of Object.entries(d[b] || {})) if (fxById(st)) put(st, b + '|-', 0, n);
    const p = Profile.get();
    return { v: this.V, id: this.id || '0'.repeat(12), by: p.name || 'te', photo: this.small(p.photo), at: Date.now(), look: this.look, n: [Taste.n, Math.max(d.n, Pairs.list.length)], w, len: this.lenOf(), hand: SetMemory.hand(true), air: this.airOf(), soul: Learn.soul(), fx: Lab.forCard() };
  },
  med(L) { return L.sort((x, y) => x - y)[L.length >> 1]; },
  // quanto durano i suoi mix: prima quelli che ha scelto di ricordare, poi gli altri fatti a mano, poi gli switch col cuore, ma solo se
  // ha scelto lui una durata fuori dal solito (altrimenti direbbero quello che ha deciso l'Automix)
  lenOf() {
    const cut = (m) => (m >= 48 ? 64 : m >= 20 ? 32 : m >= 12 ? 16 : 8), P = Pairs.list.filter((m) => m.beats >= 4).map((m) => m.beats); if (P.length >= 3) return cut(this.med(P));
    const S = SetMemory.len(true); if (S) return S;
    const H = []; for (const m of Votes.from.values()) for (const r of m.values()) if (VoteSync.mine(r) && r.how && r.how.L && r.s[r.how.style] > 0 && SetMemory.bucket(r.how.diff) === 'near' && !(r.how.keyS < 0.4)) H.push(r.how.L);
    const m = H.length >= 4 ? this.med(H) : 0; return m >= 48 ? 64 : m && m <= 8 ? 8 : 0;
  },
  // quanto lascia in onda un brano, dallo storico dei set: secondi da quando si sente lui a quando si sente quello dopo
  airOf() {
    const L = []; for (const s of SetHistory.data) s.items.forEach((x, i) => { const n = s.items[i + 1], g = n && (n.at - x.at) / 1000; if (g >= 40 && g <= 480) L.push(g); });
    return L.length >= 12 ? Math.round(this.med(L)) : 0;
  },
  // la foto viaggia piccola (96 px, circa 4 KB)
  small(src) { return this._ph && this._ph.src === src ? this._ph.s : src && src.length <= 16000 ? src : ''; },
  async shrink() {
    const src = Profile.get().photo; if (!src || (this._ph && this._ph.src === src)) return;
    try { const im = new Image(); im.src = src; await im.decode(); const c = document.createElement('canvas'), s = Math.min(im.naturalWidth, im.naturalHeight); c.width = c.height = 96; const g = c.getContext('2d'); g.fillStyle = '#14151b'; g.fillRect(0, 0, 96, 96); g.imageSmoothingQuality = 'high'; g.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, 96, 96); this._ph = { src, s: c.toDataURL('image/jpeg', 0.82) }; this.paint(); } catch (e) { }
  },

  // ---------- come suona ----------
  // quanto pesa un tipo di switch nella scheda accesa. Stessa somma di Taste.w, poi più marcata: sono i gusti di un altro e si devono sentire
  // own: quanto quel tipo piace a chi la usa. Pesa dove la scheda sa poco, e resta un filo anche dove sa molto
  w(st, diff, g, own = 1, c = this.cur) {
    const r = c.w[st]; if (!r) return own ** 0.75; const bk = SetMemory.bucket(diff), fam = Automix.family(g); let up = 0, dn = 0;
    for (const k in r) { const [b, f] = k.split('|'), q = (b === bk ? 1 : b !== '-' ? 0.35 : 0.5) * (f === fam ? 1 : 0.7); up += r[k][0] * q; dn += r[k][1] * q; }
    return clamp(((1 + 0.9 * Math.min(up, 12)) / (1 + 0.9 * Math.min(dn, 12))) ** this.FORCE * own ** (0.2 + 0.55 / (1 + (up + dn) / 2)), 0.04, 40);
  },
  liked(diff, g) { const k = SetMemory.bucket(diff); return [...new Set([...RANDOM_POOLS[k], ...FAST_POOLS[k]])].filter((st) => this.lone(st, diff, g) >= Taste.LIKED); },
  // dentro la Soul di un amico ogni zona può venire da un'altra parte
  lone(st, diff, g) { const s = this.of(st); return s === this.OFF ? 1 : s ? this.w(st, diff, g, 1, s) : Taste.own(st, diff, g); },
  // il tipo di switch: tra quelli che a questa distanza di BPM suonano bene, pesati con la scheda e con quanto stanno bene ai due brani
  choose(diff, g, fast, can, suit) {
    const k = SetMemory.bucket(diff), base = (fast ? FAST_POOLS : RANDOM_POOLS)[k], L = base.concat(this.liked(diff, g).filter((x) => !base.includes(x))).filter(can); if (!L.length) return null;
    const jump = Automix.freeBpm(g) && diff > 0.08, W = L.map((x) => this.lone(x, diff, g) * suit(x) * (jump && ['silence', 'reverb', 'echo'].includes(x) ? 1.5 : 1)); let r = Math.random() * W.reduce((s, x) => s + x, 0);
    for (let i = 0; i < L.length; i++) { r -= W[i]; if (r < 0) return L[i]; } return L[L.length - 1];
  },
  // da quando a quando può uscire un brano, in secondi da quando è entrato. null = come sempre
  // Con la Soul di un altro guida il suo tempo, per genere se lo sa; senza, il proprio entra piano: finestra larga a 25 cambi, giusta da 75
  stay() {
    const O = Automix.lead, g = O && O.a && O.track ? Learn.GI.indexOf(Automix.family(Automix.genreOf(O.a, O.track))) : 3, s = this.src(7), m = s && s.soul && s.soul.m, a = (m && m.g[g]) || (s && s.air) || (m && m.air) || 0, me = Learn.on && !this.trial && s !== this.OFF ? (Learn.soul() || {}).m : null, own = me && me.n >= 25 ? clamp(me.g[g] || me.air, 0, 240) : 0;
    if (a) { const x = own ? a ** 0.8 * own ** 0.2 : a; return [Math.max(45, x * 0.8), Math.max(70, x * 1.2)]; }
    if (!own) return null; const k = 0.4 - 0.2 * clamp((me.n - 25) / 50, 0, 1); return [Math.max(45, own * (1 - k)), Math.max(70, own * (1 + k))];
  },

  // ---------- accendere, tenere, togliere ----------
  isOn(c, from = c.from || '') { return !!this.cur && !this.trial && this.cur.id === c.id && (this.cur.from || '') === String(from); },
  has(c, from) { return this.list.find((x) => x.id === c.id && x.from === String(from || '')); },
  add(o, from) {
    const c = this.valid(o); if (!c) { toast('Questo Automix non si legge'); return null; } c.from = String(from || '').slice(0, 40);
    const old = this.has(c, c.from), was = old && this.cur === old; if (old && old.at > c.at) return old;
    this.list = [c, ...this.list.filter((x) => x !== old)].slice(0, this.MAX); if (was) this.cur = c; if (old && this.held === old) this.held = c; this.save(); return c;
  },
  // la Soul scelta, accesa o spenta (null = la mia)
  get sel() { return SetMemory.on ? (this.trial ? null : this.cur) : this.held; },
  chosen(c, mine, from = c.from || '') { const s = this.sel; return mine ? !s : !!s && s.id === c.id && (s.from || '') === String(from); },
  // Un interruttore solo per tutto: tasto Accesa, "La tua Soul" e Impostazioni. Spenta = l'Automix di MixMafia e basta: né voti, né mix, né scelte imparate,
  // né la Soul di un amico, e intanto non impara. Non cancella niente: riaccesa riparte da dov'era
  power(on) {
    if (on) { if (!SetMemory.on) this.use(this.held); this.sync(); return; } if (!SetMemory.on) return;
    this.held = this.trial ? null : this.cur; this.cur = null; this.trial = false; SetMemory.on = false; localStorage.setItem('mmLearn', '0'); if (Automix.on) Automix.replan(true); this.sync();
    toast('Soul spenta: l\'Automix usa lo stile di MixMafia');
  },
  sync() { for (const id of ['#amLearn', '#stLearn']) { const e = $(id); if (e) e.checked = SetMemory.on; } SetMemory.render(); this.changed(); },
  use(c, trial) {
    if (c && !PLAN.has('automix')) { requirePro('automix'); return; }
    this.cur = c || null; this.trial = !!(c && trial); this.held = null; const was = SetMemory.on; if (!was) { SetMemory.on = true; localStorage.setItem('mmLearn', '1'); }
    try { c && !trial ? localStorage.setItem(this.K, this.key(c)) : localStorage.removeItem(this.K); } catch (e) { }
    if (Automix.on) Automix.replan(true); if (was) this.changed(); else this.sync();
    toast(!c ? 'Nel tuo Automix c\'è la tua soul' : trial ? 'In prova: così ti sente chi riceve la tua soul' : `Nel tuo Automix c'è la soul di ${c.by}`);
  },
  remove(c) { this.list = this.list.filter((x) => x !== c); this.unmix(this.key(c)); this.save(); if (this.held === c) { this.held = null; localStorage.removeItem(this.K); } if (this.cur === c) this.use(null); else this.changed(); },
  changed() { this.paint(); for (const el of document.querySelectorAll('.sty-b')) if (el._sty) el._sty(); },

  // ---------- mandare ----------
  ask(why) { toast(why === 'name' ? 'Scrivi prima il tuo nome da DJ in Impostazioni, Account' : `Suona o vota ancora ${this.left() === 1 ? 'uno switch' : this.left() + ' switch'}: poi la tua Soul è pronta da mandare`, 4200); if (why === 'name') Settings.open('account'); },
  send(el) { const c = this.mine(); if (!c) return this.ask(this.need()); if (this.chat) Friends.sendStyle(c, el); },
  get chat() { return typeof Friends !== 'undefined' && !!Friends.sendStyle; },
  file() {
    const c = this.mine(); if (!c) return this.ask(this.need());
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ mixmafia: 'automix', style: c })], { type: 'application/json' })); a.download = c.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() + this.EXT; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  async fromFile(f) {
    let o = null; try { if (f.size < 60000) { o = JSON.parse(await f.text()); o = o && o.mixmafia === 'automix' ? o.style : null; } } catch (e) { }
    const c = this.add(o, ''); if (c) this.use(c); return c;
  },

  // ---------- cosa racconta una scheda. Solo quello che c'è dentro: dove i dati sono pochi lo dice ----------
  FAMT: ['I due brani si fondono piano: bassi, medi e alti passano di mano uno alla volta.', 'La voce di un brano canta sulla base dell\'altro.', 'Il brano che esce resta in loop mentre il nuovo sale.', 'Il brano che esce si scioglie in un\'eco, in un riverbero o in un filtro.', 'Cambio netto, sul drop.', 'Scratch, freno e giri del disco.'],
  FAMS: ['fusioni lunghe', 'voci incrociate', 'loop', 'eco e filtri', 'tagli netti', 'giochi da vinile'], GEN: { trap: 'rap e trap', club: 'house e club', reggaeton: 'reggaeton' }, BPM: { near: 'vicini', mid: 'medi', far: 'lontani' },
  // sei raggi, uno per famiglia di switch: da 0 a 1, 1 = quella che usa di più
  rays(c) {
    const S = this.FAM.map((L) => L.reduce((s, st) => s + Object.values(c.w[st] || {}).reduce((x, v) => x + v[0] - v[1] * 0.5, 0), 0)).map((x) => Math.max(0, x)), m = Math.max(...S);
    return S.map((x) => (m ? Math.sqrt(x / m) : 0));
  },
  stats(c) {
    const T = {}, g = {}, b = {}; let up = 0; for (const st in c.w) { const t = (T[st] = [0, 0]); for (const k in c.w[st]) { const [bk, fam] = k.split('|'), v = c.w[st][k]; t[0] += v[0]; t[1] += v[1]; up += v[0]; if (fam !== '-') g[fam] = (g[fam] || 0) + v[0]; if (bk !== '-') b[bk] = (b[bk] || 0) + v[0]; } }
    const list = (o) => { const n = Object.values(o).reduce((s, x) => s + x, 0); return { n, L: Object.entries(o).filter((x) => x[1]).sort((x, y) => y[1] - x[1]).map(([k, v]) => [k, v, Math.round(v / n * 100)]) }; };
    return { T, up, g: list(g), b: list(b), fam: this.FAM.map((L) => L.reduce((s, st) => s + (T[st] ? T[st][0] : 0), 0)) };
  },
  // una riga sola, da leggere al volo
  desc(c) {
    const S = this.stats(c), R = this.rays(c), F = R.map((x, i) => [x, i]).filter((x) => x[0] > 0.62).sort((x, y) => y[0] - x[0]).slice(0, 2).map((x) => this.FAMS[x[1]]), g = S.g.n >= 5 && S.g.L[0][2] >= 55 ? this.GEN[S.g.L[0][0]] : '', t = F.length ? F.join(F.some((x) => x.includes(' e ')) ? ', ' : ' e ') : 'un po\' di tutto';
    return t[0].toUpperCase() + t.slice(1) + (g ? ', soprattutto su ' + g : '') + (c.len === 64 ? '. Mix lunghi' : c.len === 8 ? '. Mix corti' : '');
  },
  // i dodici punti luminosi: sei sul cervello (come cambia), sei lungo la spina (le parti dell'anima, learn.js)
  points(c, mine) {
    const S = this.stats(c), who = escapeHtml(c.by), nm = (st) => STYLE_NAMES[st], few = 'Ancora pochi dati per dirlo.', pct = (o, N) => o.L.map(([k, , p]) => `${N[k]} ${p}%`).join(', '), cap = (x) => x[0].toUpperCase() + x.slice(1);
    const P = this.FAM.map((L, i) => {
      const U = L.filter((st) => S.T[st] && S.T[st][0]).sort((x, y) => S.T[y][0] - S.T[x][0]), D = L.filter((st) => S.T[st] && S.T[st][1] > S.T[st][0]), p = S.up ? Math.round(S.fam[i] / S.up * 100) : 0;
      return { k: this.FAMN[i], v: p + '%', off: !p, t: this.FAMT[i] + (p ? ` È il ${p}% degli switch ${mine ? 'che ti piacciono' : 'che piacciono a ' + who}: ${U.slice(0, 3).map((st) => `${nm(st)} (${S.T[st][0]})`).join(', ')}.` : ' Per ora quasi mai.') + (D.length ? ` ${mine ? 'Non ti convince' : 'Non convince'}: ${D.map(nm).join(', ')}.` : '') };
    });
    // dentro ogni zona: i tipi di switch, e dentro ogni tipo le situazioni in cui l'ha scelto
    P.forEach((p, i) => { const L = this.FAM[i].filter((st) => S.T[st] && S.T[st][0] + S.T[st][1]), m = Math.max(1, ...Object.values(S.T).map((x) => x[0])); p.kids = L.map((st) => { const [u, d] = S.T[st], W = Object.entries(c.w[st]).map(([k, v]) => { const [bk, fam] = k.split('|'); return { k: cap([fam !== '-' && this.GEN[fam], bk !== '-' && 'BPM ' + this.BPM[bk]].filter(Boolean).join(', ') || 'altre volte'), u: v[0], d: v[1] }; }).sort((x, y) => y.u + y.d - x.u - x.d).slice(0, 6), say = (u, d) => [u && u + ' sì', d && d + ' no'].filter(Boolean).join(' e ');
      return { n: u / m, k: nm(st), v: String(u), t: `${fxById(st).desc}. ${cap(say(u, d))}${W.length > 1 ? ': ' + W.map((w) => `${w.k[0].toLowerCase() + w.k.slice(1)} (${say(w.u, w.d)})`).join('; ') : ''}.`.replace(/bPM/g, 'BPM'), kids: W.map((w) => ({ n: w.u / Math.max(1, u), k: w.k, v: say(w.u, w.d), t: `${nm(st)} in questa situazione: ${say(w.u, w.d)}.` })) }; }); });
    const best = (fam) => { let m = 0, w = ''; for (const st in c.w) { let n = 0; for (const k in c.w[st]) if (k.endsWith('|' + fam)) n += c.w[st][k][0]; if (n > m) { m = n; w = st; } } return w; }, G = S.g, B = S.b, h = c.hand;
    P.push({ k: 'Genere', v: G.n < 5 ? '?' : G.L[0][2] < 55 ? 'Misto' : cap(this.GEN[G.L[0][0]]), off: G.n < 5, t: G.n >= 5 ? `${cap(pct(G, this.GEN))}, su ${G.n} switch col genere segnato. Su ${this.GEN[G.L[0][0]]} sceglie più spesso ${nm(best(G.L[0][0]))}.` : few });
    P.push({ k: 'BPM', v: B.n >= 5 ? cap(this.BPM[B.L[0][0]]) : '?', off: B.n < 5, t: B.n >= 5 ? `Quanto sono distanti i brani che unisce: ${pct(B, this.BPM)}. Vicini vuol dire entro l'8%, lontani oltre il 20%.` : few });
    P.push({ k: 'Durata', v: c.len ? c.len / 4 + ' battute' : '?', off: !c.len, t: c.len ? `Per quanto suonano insieme i due brani: di solito ${c.len / 4} battute.` : 'Per quanto suonano insieme i due brani. ' + few + ' Servono almeno 3 mix a mano.' });
    P.push({ k: 'Volumi', v: !h || h.inn == null ? '?' : h.inn < 0.35 ? 'Entra presto' : h.inn > 0.6 ? 'Entra tardi' : 'Entra a metà', off: !h, t: h ? [h.inn != null && `Il brano nuovo si sente davvero al ${Math.round(h.inn * 100)}% del passaggio`, h.bass != null && `i bassi cambiano di mano al ${Math.round(h.bass * 100)}%`, h.out != null && `il vecchio comincia a uscire all'altezza del ${Math.round(h.out * 100)}%`].filter(Boolean).map((x, i) => (i ? x : cap(x))).join(', ') + '.' : 'Come si muovono i volumi durante un passaggio. ' + few + ' Servono almeno 3 mix a mano.' });
    P.push({ k: 'In onda', v: c.air ? fmtTime(c.air).replace(/\.\d+$/, '') : '?', off: !c.air, t: c.air ? `Quanto resta in onda un brano prima del prossimo: circa ${Math.floor(c.air / 60)} minuti e ${Math.round(c.air % 60)} secondi.` : 'Quanto resta in onda un brano prima del prossimo. ' + few + ' Servono almeno 12 brani suonati.' });
    return [...P.slice(0, 6), ...Learn.points(c, mine, P.slice(6))];
  },

  // ---------- la soul (soul.js) ----------
  PX: { '': [52, 52], big: [320, 170], soulbar: [42, 42] }, _w: new Map(),
  // un canvas che prende vita con wake(), appena è nella pagina
  // base: coi suoi Nodi (nodes.js), senza = la scheda e basta
  emblem(c, cls = '', ripe = 1, base) {
    const k = 's' + ++this._n, v = c ? this.view(c, base) : {}; this._w.set(k, { c, R: v.rays || null, looks: v.looks, ripe, px: this.PX[cls] });
    return `<canvas class="sty-em ${cls}" data-soul="${k}" role="img" aria-label="Automix Soul${c ? ' di ' + escapeHtml(c.by) : ''}"></canvas>`;
  },
  wake(box, born) { for (const el of box.querySelectorAll('[data-soul]')) { const w = this._w.get(el.dataset.soul); this._w.delete(el.dataset.soul); el.removeAttribute('data-soul'); if (w) Soul.put(el, w.c, w.R, w.px[0], w.px[1], { ripe: w.ripe, looks: w.looks, born, calm: el.matches('.soulbar') }); } },
  face(c) { return c && c.photo ? `<i class="sty-f" style="background-image:url('${c.photo}')"></i>` : ''; },
  // si accende, e l'anima entra: i suoi punti partono da el e invadono lo schermo
  enter(c, el, trial) { const was = this.cur; Soul.invade(el); this.use(c, trial); if (this.cur === was && Soul._inv) Soul._inv(); },
  // la scheda dentro la chat. Il tasto segue da solo quello che succede altrove
  bubble(o, { mine = false, from = '' } = {}) {
    const el = document.createElement('div'), c = this.valid(o); el.className = 'sty-b'; if (!c) { el.textContent = 'Automix Soul non leggibile'; return el; }
    from = String(from); el.innerHTML = `${this.emblem(c, 'big')}<div class="sty-t"><small>Automix Soul</small><b>${this.face(c)}<span>by ${escapeHtml(c.by)}</span></b><span class="sty-s">${this.desc(c)}</span></div><div class="sty-bt">${mine ? '' : '<button class="sty-go"></button>'}<button class="sty-eye" title="Guarda com'è fatta" aria-label="Guarda com'è fatta">${AutomixUI.svg(this.I.eye)}</button></div>`;
    // nasce davanti agli occhi la prima volta che si vede; chi scorre la chat dopo la trova già viva
    const seen = from + c.id + c.at; this.wake(el, !Soul.seen.has(seen)); Soul.seen.add(seen); const soul = el.querySelector('.sty-em'), b = el.querySelector('.sty-go');
    el.querySelector('.sty-eye').onclick = () => this.explore(c, { mine, from }); if (!b) return el;
    const state = () => { const h = this.has(c, from); return this.isOn(c, from) ? (this.cur.at < c.at ? 'Aggiorna' : 'Spegni') : h && h.at < c.at ? 'Aggiorna' : 'Accendi'; };
    el._sty = () => { const s = state(); if (b.textContent !== s) b.textContent = s; b.classList.toggle('on', s === 'Spegni'); }; el._sty();
    b.onclick = () => { if (state() === 'Spegni') return this.power(false); const x = this.add(c, from); if (x) this.enter(x, soul); }; return el;
  },

  // ---------- aperta in grande: cervello, spina e nervi, con i punti luminosi da toccare ----------
  explore(c, { mine = false, from = '' } = {}) {
    if (this.shut) this.shut(); const own = mine ? null : this.has(c, from), base = mine ? '' : own ? this.key(own) : null, PM = new Map(), read = (x) => PM.get(x) || PM.set(x, this.points(x, x === c ? mine : x === this._me)).get(x), ov = document.createElement('div'), back = document.activeElement, few = mine && this.left() > 0;
    const act = (a, tt, x) => `<button class="so-i" data-so="${a}" title="${tt}" aria-label="${tt}">${AutomixUI.svg(this.I[x || a])}</button>`, rest = () => `<b>${escapeHtml((base != null && !this.trial && this.told(base)) || this.desc(c))}</b><span>Trascina per girarla, rotella o due dita per entrare${base == null ? '' : ', clic su una parte per cambiarne il Nodo'}.</span>`;
    // tutti i nodi in fila: le zone e la spina, poi i tipi di switch, poi le situazioni
    // from12: la scheda da cui viene ogni parte adesso (null = spenta). Cambiando un Nodo cambia solo la sua
    const from12 = this.NODES.map((_, i) => (base == null || this.trial ? c : this.cardOf(c, base, i))), NONE = (i) => ({ k: i < 6 ? this.FAMN[i] : read(c)[i].k, v: 'Base', off: true, t: 'Nodo spento: qui l\'Automix usa lo stile di MixMafia.', kids: [] }), point = (i, x) => (x ? read(x)[i] : NONE(i)), look = () => ({ rays: from12.slice(0, 6).map((x, i) => (x ? this.rays(x)[i] : 0)), looks: from12.map((x) => (x ? Look.of(x) : Look.off)) });
    const hub = (i) => { const p = point(i, from12[i]); return { z: i, n: i < 6 ? look().rays[i] : p.off ? 0 : 0.5, kids: p.kids }; }, P = from12.map((x, i) => point(i, x)), hubs = P.map((_, i) => hub(i)), N = [], fill = () => { N.length = 0; from12.forEach((x, i) => N.push({ ...point(i, x), lv: 0, z: i })); hubs.forEach((h) => h.kids.forEach((s) => { N.push({ ...s, lv: 1, z: h.z, at: s }); s.kids.forEach((t) => N.push({ ...t, lv: 2, z: h.z, at: t })); })); }; fill();
    const dotEl = (p, i) => `<button class="so-p l${p.lv}${p.off ? ' off' : ''}${i > 5 && !p.lv ? ' r' : ''}" data-i="${i}"${p.lv ? ' hidden' : ''}><i></i><span>${p.k}<em>${p.v}</em></span></button>`;
    // quanto ha imparato finora: numeri della scheda
    const kids = P.slice(0, 6).flatMap((p) => p.kids), s = c.soul || {}, know = [[s.n, 'scelta', 'scelte'], [s.ev, 'serata', 'serate'], [c.n[0], 'voto', 'voti'], [c.n[1], 'mix a mano', 'mix a mano'], [kids.length, 'tipo di switch', 'tipi di switch'], [kids.reduce((s, x) => s + x.kids.length, 0), 'situazione', 'situazioni']].filter((x) => x[0]).map(([n, a, b]) => `<li><b>${n}</b>${n === 1 ? a : b}</li>`).join('');
    ov.className = 'overlay so-ov'; ov.innerHTML = `<div class="so-box" role="dialog" aria-modal="true" aria-label="Automix Soul di ${escapeHtml(c.by)}"><canvas class="so-cv" aria-hidden="true"></canvas><div class="so-air"></div>
      ${N.map(dotEl).join('')}<div class="so-bk" hidden></div>
      <div class="so-h">${this.face(c)}<div><small>Automix Soul</small><b>${escapeHtml(c.by)}</b></div></div><ul class="so-n">${know}${Lab.inSoul(c)}</ul><div class="so-t" aria-live="polite">${rest()}</div><div class="so-a">${mine ? (few ? '' : act('ear', 'Senti come suona a chi la riceve') + (this.chat ? act('send', 'Manda a un amico') : '') + act('save', 'Salva il file da passare a un amico')) : ''}<button class="so-go"></button></div>
      <div class="so-z">${act('in', 'Entra')}${act('out', 'Vedi tutta')}</div><button class="so-x" aria-label="Chiudi" title="Chiudi">${AutomixUI.svg(this.I.rm)}</button></div>`;
    document.body.append(ov); const q = (x) => ov.querySelector(x), box = q('.so-box'), T = q('.so-t'), pts = [...ov.querySelectorAll('.so-p')], go = q('.so-go'), out = q('[data-so=out]'), zin = q('[data-so=in]');
    Lab.soulTie(ov, c, mine); const sel = () => this.chosen(c, mine, from), label = () => { const s = sel(), t = !s ? 'Accendi' : V.k > 0.5 ? 'Accesa' : 'Spenta'; if (go.textContent !== t) go.textContent = t; go.classList.toggle('on', s); go.setAttribute('aria-pressed', s && SetMemory.on); go.title = !s ? '' : SetMemory.on ? 'Spegni la Soul: resta lo stile di MixMafia' : 'Riaccendi la Soul'; box.style.setProperty('--life', V.k.toFixed(3)); const e = q('[data-so=ear]'); if (e) { e.classList.toggle('on', !!this.trial); e.disabled = !SetMemory.on; } };
    let lk = -1, lo = 0, air = null; const V = Soul3.open(q('.so-cv'), c, look().rays, hubs, { looks: look().looks, ripe: mine ? this.ripe() : 1, life: !sel() || SetMemory.on, each: () => { if (air) { air.sync(); V.hush = air.keys.length > 1; } labels(); if (V.k !== lk) { lk = V.k; label(); } if ((V.out || 0) !== lo) { lo = V.out || 0; ov.style.setProperty('--out', lo.toFixed(3)); } } }), at = { get: (i) => (N[i].at ? N[i].at.p : hubs[N[i].z].p) }; Soul.data.set(V.cv, V); ov.style.setProperty('--tint', V.P.tint.map(Math.round).join(' ')); label(); let hold = -1, hover = -1, turn = 0;
    // attorno a ogni punto e alla sua scritta c'è un raggio che non si vede: vale il più vicino. Una volta preso si lascia solo più lontano, e dopo un attimo.
    // Dentro il cervello si è sempre su un punto: torna tutta accesa solo quando si esce
    const spot = [], tag = [], NEAR = 58, KEEP = 92; let aim = null, bye = 0;
    const gap = (i, x, y) => { const p = spot[i], r = tag[i]; if (!p) return Infinity; const d = Math.hypot(x - p[0], y - p[1]); return r ? Math.min(d, 10 + Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - y, 0, y - r[3]))) : d; };
    const near = (x, y, was = -1) => { const home = V.inside(x, y); let b = -1, d = home ? Infinity : NEAR; pts.forEach((_, i) => { const g = gap(i, x, y); if (g < d) { d = g; b = i; } }); const w = was < 0 ? Infinity : gap(was, x, y); return w < (home ? Infinity : KEEP) && (b < 0 || d > w - 6) ? was : b; };
    const seek = () => { const i = aim && !F.size ? near(aim[0], aim[1], hover) : -1; if (F.size) return; box.classList.toggle('near', i >= 0); if (i >= 0) { clearTimeout(bye); bye = 0; if (i !== hover) { hover = i; show(i); } } else if (hover >= 0 && !bye) bye = setTimeout(() => { bye = 0; hover = -1; show(hold); }, 350); };
    // le etichette seguono i nodi: quelle interne si vedono solo da vicino, e due non si coprono mai (resta il punto, il nome torna passandoci sopra)
    const wid = pts.map(() => 0), labels = () => {
      const D = V.cam.D, w = box.clientWidth, h = box.clientHeight, low = h < 480, put = air ? [...air.boxes] : [], on = hover >= 0 ? hover : hold, seen = [], free = (turn++ % 3) === 0 || !V.moving; V.nodes = [];
      pts.forEach((b, i) => { const n = N[i], [x, y, z] = V.at(at.get(i)), show = i === hold || i === hover || ((n.lv === 0 ? D > 1 : n.lv === 1 ? D < 2.5 && D > 0.62 : D < 1.15) && (n.lv === 0 || (z < 0.45 && z > -0.65)) && x > 8 && y > 8 && x < w - 8 && y < h - 8); if (b.hidden === show) b.hidden = !show; if (!show) { spot[i] = tag[i] = null; return; } V.nodes.push(at.get(i)); spot[i] = [x, y]; b.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; seen.push([i === on ? -9 : n.lv === 0 && D < 2 ? 5 + z : z, i, x, y]); });
      if (free) for (const [, i, x, y] of seen.sort((a, b) => a[0] - b[0])) { const b = pts[i]; if (!wid[i]) wid[i] = b.lastElementChild.offsetWidth; const e = wid[i] / 2 + 4, r = i > 5 && !N[i].lv ? [x, y - 14, x + e * 2 + 30, y + 14] : [x - e, y - (low ? 42 : 52), x + e, y - (low ? 12 : 16)], g = b.classList.contains('q') ? 7 : 0, hit = i !== on && (r[1] < 4 + g || put.some((o) => r[0] - g < o[2] && r[2] + g > o[0] && r[1] - g < o[3] && r[3] + g > o[1])); // g: nascosta torna solo quando c'è spazio vero, se no col corpo che si muove lampeggia
         if (b.classList.contains('q') !== hit) b.classList.toggle('q', hit); tag[i] = hit ? null : r; if (!hit) put.push(r); }
      if (aim && free) seek();
      const far = !V.turned; if (out.disabled !== far) out.disabled = far; zin.disabled = V.to.D <= Soul3.MIN * 1.01;
    };
    // in onda: a sinistra il brano che va, a destra quello dopo. La sinapsi entra nel cervello e passa dalla zona dello switch che l'Automix ha preparato
    // (senza Automix passa dal nucleo). Solo nella Soul che stai usando: le altre con la tua serata non c'entrano
    air = SoulAir.open({ box: q('.so-air'), V: () => V, glide: true, side: { cur: 1, next: 0 }, size: () => [box.clientWidth, box.clientHeight], show: () => (!sel() || V.wv ? 0 : 0.45 + 0.55 * V.k), soft: () => tag.filter(Boolean), moved: () => { if (!V.moving) { turn = 0; labels(); } },
      hard: () => { const o = box.getBoundingClientRect(); return [...box.querySelectorAll('.so-h,.so-n,.so-t,.so-a,.so-z,.so-x,.so-bk')].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top]); },
      place: (x, r) => { const up = box.clientWidth < box.clientHeight * 1.05; return { p: r === 'cur' ? (up ? [-0.8, 0.78, 0] : [-1.42, 0.72, 0]) : up ? [1, -1.02, 0] : [1.66, 0.08, 0], c: x.hue }; },
      mid: (a, b, s) => { const z = s && s.style ? this.FAM.findIndex((L) => L.includes(s.style)) : -1, p = z >= 0 ? hubs[z].p : V.core; return [p[0], p[1], p[2]]; }, tag: (s) => (s.style && STYLE_NAMES[s.style] ? 'Dopo, con ' + STYLE_NAMES[s.style] : 'Dopo') });
    const show = (i) => { V.focus = i < 0 ? -2 : N[i].z < 6 ? N[i].z : 10 + Soul.NODE[N[i].z - 6]; pts.forEach((b, n) => b.classList.toggle('on', n === i)); T.innerHTML = i < 0 ? rest() : `<b>${N[i].k}</b><span>${N[i].t}</span>`; V.go(); }, pin = (i) => { hold = i; show(i); bank(i < 0 ? -1 : N[i].z); };
    const start = () => { V.reset(); pin(-1); }, inn = (f) => V.zoom(f, undefined, undefined, hold >= 0 ? at.get(hold) : null);
    const enter = (i) => { pin(i); V.zoom(V.to.D / [1.5, 0.8, 0.42][N[i].lv], undefined, undefined, at.get(i)); };
    // la banca: cliccando una parte si vedono gli stessi Nodi di tutti. Passandoci sopra quella parte si riorganizza, con un clic resta così
    const bk = q('.so-bk'); let open = -1, wait = 0; const swap = (i, x) => {
      if (from12[i] === x) return; from12[i] = x; hubs[i] = hub(i); const v = look(); V.part(i, v.rays, v.looks, hubs[i]); if (hover > 11) hover = -1; if (hold > 11) hold = i; fill();
      for (const b of pts.splice(12)) b.remove(); wid.length = spot.length = tag.length = 12; const b = pts[i]; b.classList.toggle('off', !!N[i].off); b.lastElementChild.innerHTML = `${N[i].k}<em>${N[i].v}</em>`; wid[i] = 0;
      N.slice(12).forEach((n, j) => { bk.insertAdjacentHTML('beforebegin', dotEl(n, j + 12)); const e = bk.previousElementSibling; pts.push(e); wid.push(0); tie(e); });
    }, kept = (i) => (this.trial ? c : this.cardOf(c, base, i)), say = (name, i) => { clearTimeout(bye); bye = 0; hover = -1; T.innerHTML = `<b>${escapeHtml(name)}</b><span>${N[i].t}</span>`; }, rest12 = () => { clearTimeout(wait); wait = 0; if (open >= 0) swap(open, kept(open)); };
    const bank = (z) => {
      if (z !== open) rest12(); if (base == null || this.trial) z = -1; open = z; bk.hidden = z < 0; box.classList.toggle('bank', z >= 0); if (z < 0) { bk.innerHTML = ''; return; }
      const L = this.bank(c, base, z); bk.innerHTML = `<b>${N[z].k}</b><small>${L.length > 2 ? 'Passa sopra un Nodo per vederlo, clicca per tenerlo' : 'Qui arrivano anche i Nodi delle Soul che ti mandano gli amici'}</small><div role="listbox" aria-label="Nodi: ${N[z].k}">${L.map((x, i) => `<button role="option" data-n="${i}" aria-selected="${x.on}"${x.has ? '' : ' disabled'}><canvas aria-hidden="true"></canvas><span><b>${escapeHtml(x.name)}</b><em>${x.has ? escapeHtml(x.v) : 'ancora vuoto'}</em></span></button>`).join('')}</div>`;
      [...bk.querySelectorAll('[data-n]')].forEach((b, i) => {
        const x = L[i]; Look.chip(b.firstChild, x.c ? Look.of(x.c) : Look.off, z); const see = () => { clearTimeout(wait); if (!b.disabled) wait = setTimeout(() => { swap(z, x.c); say(x.name, z); }, 80); };
        b.onpointerenter = (e) => { if (e.pointerType === 'mouse') see(); }; b.onfocus = () => { if (b.matches(':focus-visible')) see(); };
        b.onclick = (e) => { e.stopPropagation(); clearTimeout(wait); if (!this.setNode(base, z, x.s)) return; swap(z, x.c); say(x.name, z); for (const o of bk.querySelectorAll('[data-n]')) o.setAttribute('aria-selected', o === b); };
      });
      bk.onpointerleave = () => { rest12(); if (hold >= 0) show(hold); }; bk.onfocusout = (e) => { if (!bk.contains(e.relatedTarget)) rest12(); };
    };
    const tie = (b) => { const i = +b.dataset.i; b.onfocus = () => { if (b.matches(':focus-visible')) pin(i); }; b.onclick = (e) => { e.stopPropagation(); if (!moved) pin(i); }; b.ondblclick = (e) => { e.stopPropagation(); enter(i); }; }; pts.forEach(tie);
    // la camera la muove chi guarda: trascina = gira, rotella, pad o due dita = entra dove punta, tasto destro o Maiusc = sposta, doppio clic nel vuoto = da capo
    const F = new Map(), rel = (e) => { const r = box.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }; let moved = false, two = null, pan = false, when = 0, sum = 0;
    box.addEventListener('wheel', (e) => { if (e.target.closest('.so-bk')) return; e.preventDefault(); V.stop(); const [x, y] = rel(e), d = e.deltaY * (e.deltaMode ? 30 : 1); V.zoom(Math.exp(-clamp(d * (e.ctrlKey ? 0.011 : 0.0022), -0.45, 0.45)), x, y); }, { passive: false }); box.oncontextmenu = (e) => e.preventDefault();
    box.addEventListener('pointerdown', (e) => { if (e.target.closest('.so-a,.so-z,.so-x,.so-bk')) return; if (!F.size) { moved = false; sum = 0; } F.set(e.pointerId, rel(e)); two = null; V.hold = true; V.stop(); pan = e.button === 2 || e.shiftKey; });
    box.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; aim = e.target.closest('.so-a,.so-z,.so-x,.so-bk') ? null : rel(e); V.near(...(aim || [null])); seek(); }); box.addEventListener('pointerleave', () => { aim = null; V.near(null); seek(); });
    const move = (e) => {
      const p = F.get(e.pointerId); if (!p) return; const n = rel(e), dx = n[0] - p[0], dy = n[1] - p[1]; F.set(e.pointerId, n); sum += Math.hypot(dx, dy); if (sum < 5 && F.size < 2) return; moved = true; when = performance.now(); box.classList.add('drag');
      if (F.size > 1) { const [a, b] = [...F.values()], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2, d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (two) { V.pan(x - two[0], y - two[1]); if (two[2] > 20) V.zoom(d / two[2], x, y); } two = [x, y, d]; } else if (pan) V.pan(dx, dy); else V.turn(dx, dy);
    }, up = (e) => { if (!F.delete(e.pointerId)) return; two = null; if (!F.size) { V.hold = false; box.classList.remove('drag'); if (moved && !pan) V.fling(performance.now() - when); } };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up); const resize = () => V.size(box.clientWidth, box.clientHeight);
    const KEY = { ArrowLeft: () => V.turn(-40, 0), ArrowRight: () => V.turn(40, 0), ArrowUp: () => V.turn(0, -40), ArrowDown: () => V.turn(0, 40), '+': () => inn(1.35), '-': () => inn(0.74), 0: start }, key = (e) => { const esc = e.key === 'Escape'; if (!esc && (!KEY[e.key] || e.ctrlKey || e.metaKey)) return; e.stopPropagation(); e.preventDefault(); if (!esc) KEY[e.key](); else if (open >= 0) pin(-1); else if (V.to.D < V.D0 * 0.9) start(); else this.shut(); };
    this.shut = () => { clearTimeout(bye); clearTimeout(wait); aim = null; air.close(); V.close(); ov.inert = true; ov.classList.add('bye'); setTimeout(() => ov.remove(), Soul.still ? 0 : 240); document.removeEventListener('keydown', key, true); document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); removeEventListener('resize', resize); this.shut = null; if (back && back.isConnected) back.focus({ preventScroll: true }); };
    document.addEventListener('keydown', key, true); addEventListener('resize', resize); ov.onclick = (e) => { if (moved) return; if (e.target === ov) this.shut(); else if (!e.target.closest('button,.so-t,.so-bk')) { const i = near(...rel(e), Math.max(hover, hold)); if (i >= 0) pin(i); else if (hold >= 0) pin(-1); } }; box.ondblclick = (e) => { if (e.target.closest('button,.so-bk') || moved) return; const i = near(...rel(e), hold); if (i >= 0) enter(i); else start(); };
    q('.so-x').onclick = () => this.shut(); go.onclick = () => { if (V.wv) return; if (sel()) { this.power(!SetMemory.on); if (hold >= 0) pin(-1); V.wave(SetMemory.on); label(); return; } const x = mine ? null : this.add(c, from); if (mine || x) { this.enter(x, V.cv); this.shut(); } }; zin.onclick = () => inn(1.45); out.onclick = start;
    q('.so-a').addEventListener('click', (e) => { const a = e.target.closest('[data-so]'); if (!a) return; const s = a.dataset.so; if (s === 'save') this.file(); else if (s === 'send') this.send(a); else if (this.trial) { this.use(null); label(); } else { const m = this.mine(); if (!m) return this.ask(this.need()); pin(-1); this.use(m, true); label(); } });
    resize(); q('.so-x').focus({ preventScroll: true });
  },

  // ---------- scheda Automix ----------
  init() {
    const b = $('#amBy'); b.onclick = () => this.toggle(); this.load();
    document.addEventListener('mm:me', () => { this.shrink(); this.paint(); });
    const inp = (this.inp = document.createElement('input')); inp.type = 'file'; inp.accept = this.EXT + ',application/json'; inp.id = 'styFile'; inp.hidden = true; document.body.append(inp);
    inp.onchange = () => { const f = inp.files[0]; inp.value = ''; if (f) this.fromFile(f); };
  },
  get open() { return !!this.pane && $('#tab-automix').classList.contains('sty-open'); },
  toggle(on = !this.open) {
    const T = $('#tab-automix'); if (on === this.open) return;
    if (on && !this.pane) { this.pane = document.createElement('div'); this.pane.className = 'sty-pane'; this.pane.onclick = (e) => this.click(e); this.pane.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.toggle(false); } }; T.append(this.pane); }
    T.classList.toggle('sty-open', on); this._top = on ? T.scrollTop : this._top; if (on) { this._h = ''; this.paint(); T.scrollTop = 0; this.pane.querySelector('.sty-x').focus({ preventScroll: true }); } else { T.scrollTop = this._top || 0; $('#amBy').focus({ preventScroll: true }); }
  },
  row(k, c, name, sub, acts, ripe) { // k = la chiave della Soul: '' la mia
    return `<div class="sty-r" data-k="${escapeHtml(k)}"><button class="sty-p">${this.emblem(c, '', ripe, k)}<span class="sty-t"><b>${this.face(c)}<span>${escapeHtml(name)}</span></b><span class="sty-s">${sub}</span></span></button><span class="sty-a">${acts}</span></div>`;
  },
  paint() {
    const b = $('#amBy'); if (!b) return; const me = this.valid(this.make()), p = Profile.get(), blank = { v: 1, id: this.id || '0'.repeat(12), w: {}, by: p.name.trim() || 'La tua', photo: this.small(p.photo), n: [0, 0], len: 0, hand: null, air: 0 }, sel = this.sel, lit = SetMemory.on, face = this.cur || sel || me || blank, ripe = sel ? 1 : this.ripe(), who = p.name.trim() || 'La tua'; this._me = me || blank;
    const t = sel ? 'by ' + sel.by : this.trial ? 'la tua, in prova' : p.name.trim() ? 'by ' + who : 'la tua', mix = this.trial ? undefined : sel ? this.key(sel) : '', h = JSON.stringify([face.id, face.w, t, ripe, this.view(face, mix).looks.map((x) => x.q)]);
    if (b._h !== h) { const was = b._h; b._h = h; b.innerHTML = this.emblem(face, 'soulbar', ripe, mix); this.wake(b); Soul.life(b.firstChild, lit, true); if (was) Soul.rush(b.firstChild); } b.title = `Automix Soul: ${lit ? t : 'spenta'}`; b.setAttribute('aria-label', b.title); b.classList.toggle('on', !!this.cur); Soul.life(b.firstChild, lit);
    AutomixUI.sum(); if (!this.open) return;
    const act = (a, tt, x) => `<button class="qb" data-sa="${a}" title="${tt}" aria-label="${tt}">${AutomixUI.svg(this.I[x || a])}</button>`, eye = act('eye', 'Guarda com\'è fatta'), n = this.left(), few = n > 0;
    const html = `<div class="sty-h"><button class="qb sty-x" data-sa="back" title="Torna all'Automix" aria-label="Torna all'Automix">${AutomixUI.svg(this.I.back)}</button><b>Automix Soul</b>${act('open', 'Apri un file .automix')}</div>` +
      this.row('', me || blank, who, !lit && !sel ? 'Spenta: l\'Automix usa lo stile di MixMafia' : this.trial ? 'In prova, come la sente un amico' : few ? `Sta nascendo: impara da sola mentre mixi. Ancora ${n === 1 ? 'un mix o un voto' : n + ' tra mix e voti'}` : this.told('') || this.desc(me), eye + (few || !this.chat ? '' : act('send', 'Manda a un amico')), this.ripe()) +
      this.list.map((c) => this.row(this.key(c), c, c.by, this.told(this.key(c)) || this.desc(c), eye + act('rm', 'Togli'))).join('') + (this.list.length ? '' : '<div class="hint">Qui arrivano le soul che ti mandano gli amici. Ne tocchi una, entra in MixMafia e i tuoi brani si mixano come farebbe chi te l\'ha mandata.</div>');
    const flat = html.replace(/data-soul="s\d+"/g, '') + (this.id || '');
    const old = this._h === flat; if (!old) { this._h = flat; const f = document.activeElement, r = f && this.pane.contains(f) && f.closest('.sty-r'), k = r && r.dataset.k, a = f && f.dataset.sa; this.pane.innerHTML = html; this.wake(this.pane); if (r || a) { const q = [...this.pane.querySelectorAll('.sty-r')].find((x) => x.dataset.k === k) || this.pane, z = q.querySelector(a ? `[data-sa=${a}]` : '.sty-p'); if (z) z.focus({ preventScroll: true }); } }
    // quella accesa ha il bordo verde
    const now = sel ? this.key(sel) : ''; for (const r of this.pane.querySelectorAll('.sty-r')) { const pick = r.dataset.k === now, on = pick && lit; Soul.life(r.querySelector('.sty-em'), !pick || lit, !old); r.classList.toggle('on', on); r.querySelector('.sty-p').setAttribute('aria-pressed', on); }
  },
  click(e) {
    const r = e.target.closest('.sty-r'), a = e.target.closest('[data-sa]'), mine = !!r && r.dataset.k === '', c = r && this.list.find((x) => this.key(x) === r.dataset.k);
    if (a) {
      const s = a.dataset.sa; if (s === 'back') this.toggle(false); else if (s === 'open') this.inp.click(); else if (s === 'send') this.send(a); else if (s === 'eye') this.explore(mine ? this._me : c, { mine, from: mine ? '' : c.from });
      else if (s === 'rm' && c) { if (a.dataset.sure) return this.remove(c); a.dataset.sure = 1; a.textContent = 'Togli?'; setTimeout(() => { if (a.isConnected) { delete a.dataset.sure; a.innerHTML = AutomixUI.svg(this.I.rm); } }, 3000); }
      return;
    }
    if (r && e.target.closest('.sty-p') && (!SetMemory.on || (mine ? this.cur : this.cur !== c))) this.enter(mine ? null : c, r.querySelector('.sty-em'));
  },
};
