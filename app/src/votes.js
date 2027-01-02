// ---------- Voti agli switch: cuore e pollice giù ----------
// Il voto è del passaggio da A a B, in quel verso e con quel tipo di switch: B dopo A non dice niente su A dopo B, né sulle due canzoni.
// Col cuore si salva anche com'era fatto (tutto il piano), così l'Automix lo rifà uguale. Primo pollice giù: altro tipo di switch.
// Pollice giù su due tipi diversi: la coppia, in quel verso, si evita. Sta tutto sul PC, in IndexedDB.
// Sotto al voto si può scrivere cosa migliorare (note): resta col voto, la leggono le persone, l'Automix da solo non la usa.
// Cosa se ne impara per gli altri brani: taste.js. La copia nell'account: vote-sync.js.
const Votes = {
  from: new Map(), SHOW: 15000, AFTER: 5000, DONE: 1600, IDLE: 20000, CALM: 1600, cur: null, n: 0, recent: [], rev: 0, // rev: cambia a ogni voto
  // stesso file anche se copiato altrove: nome e dimensione, senza la data
  id(key) { const p = String(key || '').split('|'); return p.length > 2 && /^\d+$/.test(p[p.length - 1]) ? p.slice(0, -1).join('|') : p.join('|'); },
  load() { return (this.ready = this.read()); },
  async read() { try { const d = await DB.get('meta', '__votes'); if (Array.isArray(d)) for (const [a, b, r] of d) if (!this.get(a, b)) this.put(a, b, r); } catch (e) { } },
  async save() { await this.ready; const L = []; for (const [a, m] of this.from) for (const [b, r] of m) L.push([a, b, r]); DB.put('meta', '__votes', L); },
  get(a, b) { const m = this.from.get(a); return m && m.get(b); },
  put(a, b, r) { this.rev++; let m = this.from.get(a); if (!m) this.from.set(a, m = new Map()); if (r) m.set(b, r); else { m.delete(b); if (!m.size) this.from.delete(a); } },
  // r = { s: { tipo: 1 | -1 }, how: com'era lo switch col cuore, f: { tipo: situazione, vedi taste.js }, note: { tipo: testo }, at, u: account }. Tipo '' = set vecchi, quando non si segnava
  // was = com'era il voto prima (vedi before): ripensandoci torna tutto quello, non solo il segno
  cast(a, b, how, v, was) {
    a = this.id(a); b = this.id(b); const st = (how && how.style) || '', r = this.get(a, b) || { s: {} }, f = Taste.feat(how), k = [a, b, st].join('\n');
    if (v) { r.s[st] = v; if (f) (r.f = r.f || {})[st] = f; if (this.cut.has(k)) { (r.note = r.note || {})[st] = this.cut.get(k); this.cut.delete(k); } }
    else { delete r.s[st]; if (r.f) delete r.f[st]; if (r.note && r.note[st]) { this.cut.set(k, r.note[st]); this.jot(r, st, ''); } }
    if (v > 0) r.how = how || null; else if (r.how && r.how.style === st) r.how = null;
    if (was) { r.how = was.how; if (v && was.f) (r.f = r.f || {})[st] = was.f; else if (v && r.f) delete r.f[st]; }
    r.at = Date.now(); r.u = VoteSync.tag() || undefined; const left = Object.keys(r.s).length > 0; this.put(a, b, left ? r : null); this.save(); if (!left) VoteSync.gone(a, b); VoteSync.soon(); SetMemory.render();
    // proprio la coppia che sta per suonare: si rifà il piano
    const O = Automix.lead, I = Automix.to; if (Automix.on && Automix.plan && O && I && O.track && I.track && this.id(O.track.key) === a && this.id(I.track.key) === b) Automix.replan(true);
  },
  of(a, b, st) { const r = this.get(this.id(a), this.id(b)); return (r && r.s[st || '']) || 0; },
  before(a, b, st) { const r = this.get(this.id(a), this.id(b)) || { s: {} }; return { v: r.s[st || ''] || 0, how: r.how || null, f: r.f && r.f[st || ''] }; },
  // ---------- nota: cosa migliorare ----------
  cut: new Map(), // note di voti appena tolti: rimettendo il voto tornano
  jot(r, st, t) { if (t) (r.note = r.note || {})[st] = t; else if (r.note) { delete r.note[st]; if (!Object.keys(r.note).length) delete r.note; } },
  noteOf(a, b, st) { const r = this.get(this.id(a), this.id(b)), t = r && r.note && r.note[st || '']; return typeof t === 'string' ? t : ''; },
  // solo su un passaggio votato: la nota viaggia col suo voto. Non tocca il piano né lo stile
  note(a, b, how, t) {
    a = this.id(a); b = this.id(b); const st = (how && how.style) || '', r = this.get(a, b); if (!r || !r.s[st]) return false;
    t = VoteUI.text(t); if (t === this.noteOf(a, b, st)) return true;
    this.jot(r, st, t); r.at = Date.now(); r.u = VoteSync.tag() || undefined; this.save(); VoteSync.soon(); return true;
  },
  // nota alla domanda numero n, dal computer o dal telefono
  remark(n, t) {
    const c = this.recent.find((x) => x.n === n); if (!c || typeof t !== 'string' || !this.note(c.a.key, c.b.key, c.how, t)) return false;
    if (this.cur === c) { c.end = Math.max(c.end, Date.now() + this.AFTER); this.wait(); this.paint(c); }
    if (!$('#history').hidden) SetHistory.votes();
    return true;
  },
  // qualcuno sta scrivendo: la domanda non se ne va. Campo lasciato lì senza toccare niente: dopo un po' si chiude lo stesso
  writing(c) { const f = this.el && this.el.querySelector('.vn'); return !!f && (f.busy() || f.matches(':hover')) && Date.now() - (c.typed || 0) < this.IDLE; },
  downs(a, b) { const r = this.get(this.id(a), this.id(b)); return r ? Object.values(r.s).filter((x) => x < 0).length : 0; },
  // quanto la coppia va cercata (1) o evitata (-1), in questo verso
  value(a, b) {
    if (!this.from.size || !SetMemory.on) return 0; // Soul spenta: come senza voti
    const m = this.from.get(a._vid || (a._vid = this.id(a.key))), r = m && m.get(b._vid || (b._vid = this.id(b.key))); if (!r) return 0;
    const L = Object.values(r.s); return L.includes(1) ? 1 : L.length > 1 ? -1 : -0.4;
  },
  // per il piano: tipi da non usare e, se c'è un cuore, lo switch da rifare
  plan(a, b) {
    const r = this.from.size && SetMemory.on && this.get(this.id(a.key), this.id(b.key)); if (!r) return { no: null, how: null };
    return { no: new Set(Object.keys(r.s).filter((k) => k && r.s[k] < 0)), how: r.how && r.how.style && r.s[r.how.style] > 0 ? r.how : null };
  },
  grid(a) { return [+a.bpm.toFixed(3), +a.firstBeat.toFixed(3)]; },
  same(g, a) { return !!g && Math.abs(g[0] - a.bpm) < 0.02 && Math.abs(g[1] - a.firstBeat) < 0.02; },
  // com'era fatto lo switch: tutto il piano, anche i campi che verranno, tolto quello che non si può scrivere
  how(O, I, p) {
    const flat = (k, v) => (v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype ? undefined : v);
    return Object.assign(JSON.parse(JSON.stringify(p, flat)), { ent: Automix.entryOf(I.track), gO: this.grid(O.a), gI: this.grid(I.a), g: Automix.genreOf(O.a, O.track) });
  },

  // ---------- la domanda a fine switch ----------
  // si chiede com'era QUESTA volta: i tasti partono sempre spenti, anche se la coppia ha già un voto (che torna apposta, se è un cuore).
  // Il voto di prima resta salvato: cambia solo se si tocca un tasto, e spegnendo quel tasto torna com'era. Per toglierlo c'è lo storico
  ask(sw) {
    const c = { n: ++this.n, a: sw.a, b: sw.b, how: sw.how, v: 0, end: Date.now() + this.SHOW };
    this.recent.push(c); if (this.recent.length > 5) this.recent.shift();
    this.shut(true); this.cur = c; this.wait(); this.calm(c);
  },
  // sul computer compare quando il riquadro Automix si è assestato: finito lo switch si carica il brano dopo e la pagina ha da fare.
  // Comparire in quel momento voleva dire fermarsi a metà e ripartire più in basso
  calm(c, t0 = performance.now()) {
    clearTimeout(this._c); this._c = setTimeout(() => {
      if (this.cur !== c) return; if (Automix.on && Automix._loading && performance.now() - t0 < this.CALM) return this.calm(c, t0);
      requestAnimationFrame(() => requestAnimationFrame(() => { if (this.cur !== c || this.el) return; if (!c.v) c.end = Date.now() + this.SHOW; this.show(c); this.wait(); }));
    }, 60);
  },
  wait() { clearTimeout(this._t); this._t = setTimeout(() => { const c = this.cur; if (!c) return; if (!c.v && this.el && this.el.matches(':hover')) c.end = Math.max(c.end, Date.now() + 1200); if (c.v && this.writing(c)) c.end = Math.max(c.end, Date.now() + 1200); if (Date.now() < c.end) return this.wait(); this.shut(); }, Math.max(60, this.cur.end - Date.now())); },
  // voto alla domanda numero n, dal computer o dal telefono (anche se è appena sparita)
  answer(n, v) {
    const c = this.recent.find((x) => x.n === n); if (!c || ![1, 0, -1].includes(v)) return false;
    c.v = v; c.typed = Date.now(); const w = c.was || (c.was = this.before(c.a.key, c.b.key, c.how.style)); this.cast(c.a.key, c.b.key, c.how, v || w.v, v ? null : w);
    if (this.cur === c) { c.end = Date.now() + (v ? this.AFTER : 8000); this.wait(); this.paint(c); }
    if (!$('#history').hidden) SetHistory.votes();
    return true;
  },
  said(c) { return VoteUI.said(c.v, this.downs(c.a.key, c.b.key) > 1); },
  // per il telefono
  state() { const c = this.cur; return c ? { n: c.n, a: c.a.title, b: c.b.title, ia: c.a.id, ib: c.b.id, o: c.o, v: c.v, t: this.said(c), nt: this.noteOf(c.a.key, c.b.key, c.how.style), ns: VoteSync.on ? 1 : 0 } : undefined; },

  show(c) {
    const el = this.el = document.createElement('div'); el.className = 'am-vote'; el.style.setProperty('--va', `var(--${c.a.deck.toLowerCase()})`); el.style.setProperty('--vb', `var(--${c.b.deck.toLowerCase()})`); c.o = c.a.deck;
    el.innerHTML = `<span class="av-c">${covHtml(byId(c.a.id) || c.a)}${covHtml(byId(c.b.id) || c.b)}</span><div class="av-t"><b>${this.said(c)}</b><span title="Da ${escapeHtml(c.a.title)} a ${escapeHtml(c.b.title)}"><i>${escapeHtml(c.a.title)}</i>${AutomixUI.svg('M4 12h15M13 6l6 6-6 6')}<i>${escapeHtml(c.b.title)}</i></span></div>${VoteUI.html(c.v)}`;
    el.onclick = (e) => { const b = e.target.closest('.vb'); if (b) this.answer(c.n, VoteUI.next(b)); };
    if (c.v) el.append(this.field(c)); // votato dal telefono prima che comparisse qui
    // sopra lo stato, non sotto: così quando lo stato cambia altezza i tasti restano fermi
    $('#amState').before(el); this.slide(el, 1);
    if (VoteUI.still) return;
    // un gesto solo: riquadro e tasti saltano fuori insieme
    el.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: VoteUI.SPRING });
    VoteUI.enter(el.querySelector('.vt'), 40);
  },
  paint(c) { if (!this.el) return; VoteUI.set(this.el.querySelector('.vt'), c.v, true); VoteUI.swap(this.el.querySelector('.av-t b'), this.said(c)); this.noted(c); },
  field(c) {
    return VoteUI.field(this.noteOf(c.a.key, c.b.key, c.how.style), {
      shared: VoteSync.on, save: (t) => this.remark(c.n, t), type: () => { c.typed = Date.now(); },
      done: () => { if (this.cur !== c) return; if (this.noteOf(c.a.key, c.b.key, c.how.style)) VoteUI.swap(this.el.querySelector('.av-t b'), VoteUI.thanks); c.typed = 0; c.end = Date.now() + this.DONE; this.wait(); },
    });
  },
  // il campo compare sotto i tasti dopo il voto e va via se il voto si toglie
  noted(c) {
    const el = this.el, f = el.querySelector('.vn'); if (f && c.v) return f.set(this.noteOf(c.a.key, c.b.key, c.how.style)); if (!f === !c.v) return;
    const y = el.nextElementSibling, at = () => (y ? y.offsetTop : 0), y0 = at(); if (f) f.remove(); else el.append(this.field(c));
    if (VoteUI.still || !el.offsetParent) return; const d = y0 - at(); // chi sta sotto scivola, non salta
    if (d) for (let x = y; x; x = x.nextElementSibling) if (x.offsetHeight) x.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 420, easing: VoteUI.OUT });
    if (!f) el.lastChild.animate([{ opacity: 0, transform: 'translateY(-8px) scale(.96)' }, { opacity: 1, transform: 'none' }], { duration: 460, delay: 120, easing: VoteUI.OUT, fill: 'backwards' });
  },
  shut(now) {
    const w = this.el && this.el.querySelector('.vn'); if (w) w.commit();
    clearTimeout(this._t); this.cur = null; const el = this.el; if (!el) return; this.el = null;
    if (now || VoteUI.still || !el.offsetParent) { el.remove(); return; }
    el.style.pointerEvents = 'none'; VoteUI.leave(el.querySelector('.vt'));
    this.slide(el, -1); // il salto dell'entrata, al contrario: si gonfia un filo e rientra, mentre il resto risale
    el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.8)' }], { duration: 340, easing: VoteUI.BACK, fill: 'both' }).onfinish = () => el.remove();
  },
  // quello che sta sotto fa posto scivolando, senza ricalcolare la pagina a ogni fotogramma
  slide(el, dir) {
    if (VoteUI.still || !el.offsetParent) return;
    const L = []; for (let x = el.nextElementSibling; x; x = x.nextElementSibling) if (x.offsetHeight) L.push(x); if (!L.length) return;
    const h = L[0].offsetTop - el.offsetTop; if (dir < 0) el.style.marginBottom = -h + 'px'; // non occupa più posto, ma si vede ancora uscire
    for (const x of L) x.animate([{ transform: `translateY(${-dir * h}px)` }, { transform: 'none' }], { duration: 420, delay: dir < 0 ? 170 : 0, easing: VoteUI.OUT, fill: 'backwards' });
  },
};
VoteUI.style();
SetPath.vote = (a, b) => Votes.value(a, b);
