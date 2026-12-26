// ======================= Automix by… : lo stile di un DJ, da mandare a un amico =======================
// Taste e SetMemory imparano da chi suona e valgono per i suoi switch: quella strada non cambia. Qui lo stesso stile diventa una scheda col suo
// nome e la sua foto, che un altro può accendere sui brani suoi. La scheda contiene solo somme: quante volte ogni tipo di switch è piaciuto o no,
// quanto durano i mix, come si aprono i volumi, quanto resta in onda un brano. Mai titoli, file o date dei voti.
// Con la scheda di un altro accesa (cur) le preferenze pesano di più che nel proprio stile: altrimenti sui brani di chi la riceve la differenza
// quasi non si sentirebbe (misurato: test/style.js). Le regole di qualità di makePlan (tonalità, voci, punti d'uscita) restano tutte.
// Come arriva: in chat (Friends) o da un file .automix. Una scheda: { v, id, name, by, photo, at, n: [voti, mix], w: { tipo: { 'BPM|genere': [su, giù] } }, len, hand, air }
const Styles = {
  V: 1, K: 'mmStyle', MIN: 8, FORCE: 1.7, MAX: 40, EXT: '.automix',
  id: null, list: [], cur: null, _n: 0,
  FAM: [['bassswap', 'eqblend', 'xfilter', 'breakdown'], ['vocalswap', 'weave', 'hook'], ['looproll', 'roll'], ['echo', 'reverb', 'filter'], ['slam', 'silence'], ['scratch', 'backspin', 'brake', 'tapestop']],
  FAMN: ['Fusioni', 'Voce', 'Loop', 'Eco e filtri', 'Tagli', 'Vinile'],
  I: { send: 'M21 3L10 14M21 3l-7 18-4-7-7-4z', save: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14', open: 'M12 15V4M7.5 8.5L12 4l4.5 4.5M5 20h14', ear: 'M4 15v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z', back: 'M15 5l-7 7 7 7', ok: 'M5 12.5l4.5 4.5L19 7.5', rm: 'M7 7l10 10M17 7L7 17' },

  // ---------- dati ----------
  load() { return (this.ready = this.read()); },
  async read() {
    try { const d = await DB.get('meta', '__styles'), c = this.stored(d); if (c.id) this.id = c.id; this.list = this.merge(c.list, this.list); } catch (e) { }
    const k = localStorage.getItem(this.K); if (k) this.cur = this.list.find((x) => this.key(x) === k) || null;
    this.shrink(); this.changed();
  },
  async save() { await this.ready; DB.put('meta', '__styles', { id: this.id, list: this.list }); },
  // letto dal disco o da un backup
  stored(d) { return { id: d && /^[0-9a-f]{12}$/.test(d.id) ? d.id : null, list: (d && Array.isArray(d.list) ? d.list : []).map((x) => { const c = this.valid(x); return c && Object.assign(c, { from: String(x.from || '').slice(0, 40) }); }).filter(Boolean).slice(0, this.MAX) }; },
  key(c) { return (c.from || '') + '|' + c.id; },
  // la stessa scheda, dallo stesso amico, una volta sola: vale la più nuova
  merge(x, y) { const M = new Map(); for (const c of [...x, ...y]) { const o = M.get(this.key(c)); if (!o || o.at <= c.at) M.set(this.key(c), c); } return [...M.values()]; },
  // quello che arriva da fuori può essere qualunque cosa: si rifà da capo con i soli campi conosciuti. null = non è una scheda buona
  valid(o) {
    if (!o || typeof o !== 'object' || o.v !== this.V || typeof o.id !== 'string' || !/^[0-9a-f]{12}$/.test(o.id) || typeof o.by !== 'string') return null;
    const num = (x, a, b) => (typeof x === 'number' && isFinite(x) ? clamp(x, a, b) : null), int = (x, b) => Math.round(num(x, 0, b) || 0), by = o.by.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, 40); if (!by) return null;
    const w = {}; let tot = 0;
    for (const f of FX) { const r = o.w && Object.hasOwn(o.w, f.id) && o.w[f.id]; if (!r || typeof r !== 'object') continue; for (const k of Object.keys(r).slice(0, 40)) { if (!/^(near|mid|far|-)\|(club|trap|reggaeton|-)$/.test(k) || !Array.isArray(r[k])) continue; const u = int(r[k][0], 200), d = int(r[k][1], 200); if (u + d) { (w[f.id] = w[f.id] || {})[k] = [u, d]; tot += u + d; } } }
    if (!tot) return null;
    const h = o.hand && typeof o.hand === 'object' ? { inn: num(o.hand.inn, 0, 1), out: num(o.hand.out, 0, 1), bass: num(o.hand.bass, 0, 1), n: Math.max(3, int(o.hand.n, 40)) } : null;
    return { v: this.V, id: o.id, name: 'Automix by ' + by, by, photo: typeof o.photo === 'string' && o.photo.length <= 16000 && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(o.photo) ? o.photo : '', at: int(o.at, 4e12),
      n: Array.isArray(o.n) ? [int(o.n[0], 9999), int(o.n[1], 9999)] : [0, 0], w, len: [8, 16, 32, 64].includes(o.len) ? o.len : 0, hand: h && (h.inn != null || h.out != null || h.bass != null) ? h : null, air: o.air > 0 ? num(o.air, 45, 360) || 0 : 0 };
  },

  // ---------- la mia scheda ----------
  // cosa manca per poterla mandare: 'few' = pochi voti e mix, 'name' = nessun nome da DJ, '' = pronta
  need() { return this.left() > 0 ? 'few' : Profile.get().name.trim() ? '' : 'name'; },
  left() { return this.MIN - Taste.n - Math.max(SetMemory.data.n, Pairs.list.length); },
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
    return { v: this.V, id: this.id || '0'.repeat(12), by: p.name || 'te', photo: this.small(p.photo), at: Date.now(), n: [Taste.n, Math.max(d.n, Pairs.list.length)], w, len: this.lenOf(), hand: SetMemory.hand(true), air: this.airOf() };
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
  w(st, diff, g) {
    const r = this.cur.w[st]; if (!r) return 1; const bk = SetMemory.bucket(diff), fam = Automix.family(g); let up = 0, dn = 0;
    for (const k in r) { const [b, f] = k.split('|'), q = (b === bk ? 1 : b !== '-' ? 0.35 : 0.5) * (f === fam ? 1 : 0.7); up += r[k][0] * q; dn += r[k][1] * q; }
    return clamp(((1 + 0.9 * Math.min(up, 12)) / (1 + 0.9 * Math.min(dn, 12))) ** this.FORCE, 0.04, 40);
  },
  liked(diff, g) { const k = SetMemory.bucket(diff); return [...new Set([...RANDOM_POOLS[k], ...FAST_POOLS[k]])].filter((st) => this.w(st, diff, g) >= Taste.LIKED); },
  // il tipo di switch: tra quelli che a questa distanza di BPM suonano bene, pesati con la scheda e con quanto stanno bene ai due brani
  choose(diff, g, fast, can, suit) {
    const k = SetMemory.bucket(diff), base = (fast ? FAST_POOLS : RANDOM_POOLS)[k], L = base.concat(this.liked(diff, g).filter((x) => !base.includes(x))).filter(can); if (!L.length) return null;
    const jump = Automix.freeBpm(g) && diff > 0.08, W = L.map((x) => this.w(x, diff, g) * suit(x) * (jump && ['silence', 'reverb', 'echo'].includes(x) ? 1.5 : 1)); let r = Math.random() * W.reduce((s, x) => s + x, 0);
    for (let i = 0; i < L.length; i++) { r -= W[i]; if (r < 0) return L[i]; } return L[L.length - 1];
  },
  // da quando a quando può uscire un brano, in secondi da quando è entrato. null = come sempre
  stay() { const a = this.cur && this.cur.air; return a ? [Math.max(45, a * 0.8), Math.max(70, a * 1.2)] : null; },

  // ---------- accendere, tenere, togliere ----------
  isOn(c, from = c.from || '') { return !!this.cur && !this.trial && this.cur.id === c.id && (this.cur.from || '') === String(from); },
  has(c, from) { return this.list.find((x) => x.id === c.id && x.from === String(from || '')); },
  add(o, from) {
    const c = this.valid(o); if (!c) { toast('Questo Automix non si legge'); return null; } c.from = String(from || '').slice(0, 40);
    const old = this.has(c, c.from), was = old && this.cur === old; if (old && old.at > c.at) return old;
    this.list = [c, ...this.list.filter((x) => x !== old)].slice(0, this.MAX); if (was) this.cur = c; this.save(); return c;
  },
  use(c, trial) {
    if (c && !PLAN.has('automix')) { requirePro('automix'); return; }
    this.cur = c || null; this.trial = !!(c && trial);
    try { c && !trial ? localStorage.setItem(this.K, this.key(c)) : localStorage.removeItem(this.K); } catch (e) { }
    if (Automix.on) Automix.replan(true); this.changed();
    toast(!c ? 'Automix col tuo stile' : trial ? 'In prova: così ti sente chi riceve il tuo Automix' : c.name + ' acceso');
  },
  remove(c) { this.list = this.list.filter((x) => x !== c); this.save(); if (this.cur === c) this.use(null); else this.changed(); },
  changed() { this.paint(); for (const el of document.querySelectorAll('.sty-b')) if (el._sty) el._sty(); },

  // ---------- mandare ----------
  ask(why) { toast(why === 'name' ? 'Scrivi prima il tuo nome da DJ in Impostazioni, Account' : `Vota ancora ${this.left() === 1 ? 'uno switch' : this.left() + ' switch'}: poi il tuo Automix è pronto da mandare`, 4200); if (why === 'name') Settings.open('account'); },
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

  // ---------- la firma: la foto con sei raggi, uno per famiglia di switch. Più è lungo, più quel DJ la usa ----------
  rays(c) {
    const S = this.FAM.map((L) => L.reduce((s, st) => s + Object.values(c.w[st] || {}).reduce((x, v) => x + v[0] - v[1] * 0.5, 0), 0)).map((x) => Math.max(0, x)), m = Math.max(...S);
    return S.map((x) => (m ? Math.sqrt(x / m) : 0));
  },
  emblem(c, cls = '') {
    const g = 'sty' + ++this._n, R = c ? this.rays(c) : [0, 0, 0, 0, 0, 0], tip = c ? this.FAMN.map((n, i) => [n, R[i]]).filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]).map((x) => x[0]).join(', ') : '';
    return `<span class="sty-em ${cls}"${tip ? ` title="${tip}"` : ''}><svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="${g}" gradientUnits="userSpaceOnUse" x1="14" y1="14" x2="86" y2="86"><stop offset="0" stop-color="#3fa2ff"/><stop offset=".5" stop-color="#a78bfa"/><stop offset="1" stop-color="#ff7a3d"/></linearGradient><mask id="${g}m" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">${R.map((r, i) => `<g transform="rotate(${i * 60} 50 50)"><path class="ray" style="--i:${i}" d="M50 ${21 - 0.01}V${(20.9 - r * 14.5).toFixed(1)}" stroke="#fff" stroke-width="11" stroke-linecap="round"${r ? '' : ' opacity=".32"'}/></g>`).join('')}</mask></defs><rect width="100" height="100" fill="url(#${g})" mask="url(#${g}m)"/></svg>${c && c.photo ? `<i style="background-image:url('${c.photo}')"></i>` : `<i class="no">${c ? escapeHtml(c.by.slice(0, 1)) : ''}</i>`}</span>`;
  },
  // cosa fa di diverso, in disegnini: i tre switch che usa di più e quanto suonano insieme i due brani
  marks(c) {
    const T = Object.entries(c.w).map(([st, r]) => [st, Object.values(r).reduce((s, v) => s + v[0] - v[1], 0)]).filter((x) => x[1] > 0).sort((x, y) => y[1] - x[1]).slice(0, 3);
    return `<span class="sty-m">${T.map(([st]) => `<span title="${STYLE_NAMES[st]}" role="img" aria-label="${STYLE_NAMES[st]}">${AutomixUI.fxGlyph(st)}</span>`).join('')}${c.len ? `<em title="Quanto suonano insieme i due brani">${c.len / 4} battute</em>` : ''}</span>`;
  },
  // la scheda dentro la chat. Il tasto segue da solo quello che succede altrove
  bubble(o, { mine = false, from = '' } = {}) {
    const el = document.createElement('div'), c = this.valid(o); el.className = 'sty-b'; if (!c) { el.textContent = 'Automix non leggibile'; return el; }
    from = String(from); el.innerHTML = `${this.emblem(c, 'big')}<div class="sty-t"><b>${escapeHtml(c.name)}</b>${this.marks(c)}</div>${mine ? '' : '<button class="sty-go"></button>'}`;
    const b = el.querySelector('.sty-go'); if (!b) return el;
    const state = () => { const h = this.has(c, from); return this.isOn(c, from) ? (this.cur.at < c.at ? 'Aggiorna' : 'Spegni') : h && h.at < c.at ? 'Aggiorna' : 'Accendi'; };
    el._sty = () => { const s = state(); if (b.textContent !== s) b.textContent = s; b.classList.toggle('on', s === 'Spegni'); }; el._sty();
    b.onclick = () => { if (state() === 'Spegni') return this.use(null); const x = this.add(c, from); if (x) { this.use(x); this.bloom(el); } }; return el;
  },
  // i raggi escono uno dopo l'altro
  bloom(box) { if (VoteUI.still) return; for (const r of box.querySelectorAll('.ray')) r.animate([{ transform: 'scaleY(0)' }, { transform: 'none' }], { duration: 460, delay: 30 + r.style.getPropertyValue('--i') * 45, easing: VoteUI.SPRING, fill: 'backwards' }); },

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
    T.classList.toggle('sty-open', on); this._top = on ? T.scrollTop : this._top; if (on) { this._h = ''; this.paint(); T.scrollTop = 0; this.bloom(this.pane); this.pane.querySelector('.sty-x').focus({ preventScroll: true }); } else { T.scrollTop = this._top || 0; $('#amBy').focus({ preventScroll: true }); }
  },
  row(k, c, name, sub, on, acts) {
    return `<div class="sty-r${on ? ' on' : ''}" data-k="${escapeHtml(k)}"><button class="sty-p" aria-pressed="${on}">${this.emblem(c)}<span class="sty-t"><b>${escapeHtml(name)}</b>${sub}</span>${on ? `<span class="sty-ok">${AutomixUI.svg(this.I.ok)}</span>` : ''}</button>${acts}</div>`;
  },
  paint() {
    const b = $('#amBy'); if (!b) return; const me = this.valid(this.make()), p = Profile.get(), face = this.cur || me || { w: {}, by: p.name || '·', photo: this.small(p.photo) };
    const t = this.cur && !this.trial ? this.cur.name : this.trial ? 'In prova: il tuo Automix, come lo sente un amico' : 'Il tuo stile', h = JSON.stringify([face.w, face.photo, t]);
    if (b._h !== h) { const was = b._h; b._h = h; b.innerHTML = this.emblem(face); b.title = `Stile dell'Automix: ${t}`; b.setAttribute('aria-label', b.title); b.firstChild.removeAttribute('title'); b.classList.toggle('on', !!this.cur); if (was) this.bloom(b); }
    AutomixUI.sum(); if (!this.open) return;
    const act = (a, tt, x) => `<button class="qb" data-sa="${a}" title="${tt}" aria-label="${tt}">${AutomixUI.svg(this.I[x || a])}</button>`, few = this.left() > 0, n = this.left();
    const mine = this.row('', me || face, 'Il tuo stile', this.trial ? '<span class="sty-s">In prova, come lo sente un amico</span>' : few ? `<span class="sty-s">Ancora ${n === 1 ? 'un voto' : n + ' voti'} e lo puoi mandare</span>` : this.marks(me), !this.cur,
      few ? '' : `<span class="sty-a">${act('ear', 'Senti come suona a chi lo riceve').replace('class="qb"', `class="qb${this.trial ? ' on' : ''}" aria-pressed="${!!this.trial}"`)}${this.chat ? act('send', 'Manda a un amico') : ''}${act('save', 'Salva il file da passare a un amico')}</span>`);
    const html = `<div class="sty-h"><button class="qb sty-x" data-sa="back" title="Torna all'Automix" aria-label="Torna all'Automix">${AutomixUI.svg(this.I.back)}</button><b>Automix by</b>${act('open', 'Apri un file .automix')}</div>${mine}` +
      this.list.map((c) => this.row(this.key(c), c, c.by, this.marks(c), this.cur === c, `<span class="sty-a">${act('rm', 'Togli')}</span>`)).join('') + (this.list.length ? '' : '<div class="hint">Qui trovi gli Automix che ti mandano gli amici. Ne accendi uno e i tuoi brani si mixano come farebbe chi te l\'ha mandato.</div>');
    if (this._h !== html.replace(/sty\d+/g, '')) { this._h = html.replace(/sty\d+/g, ''); const f = document.activeElement, r = f && this.pane.contains(f) && f.closest('.sty-r'), k = r && r.dataset.k, a = f && f.dataset.sa; this.pane.innerHTML = html; if (r || a) { const q = [...this.pane.querySelectorAll('.sty-r')].find((x) => x.dataset.k === k) || this.pane, z = q.querySelector(a ? `[data-sa=${a}]` : '.sty-p'); if (z) z.focus({ preventScroll: true }); } }
  },
  click(e) {
    const r = e.target.closest('.sty-r'), a = e.target.closest('[data-sa]'), c = r && this.list.find((x) => this.key(x) === r.dataset.k);
    if (a) {
      const s = a.dataset.sa; if (s === 'back') this.toggle(false); else if (s === 'open') this.inp.click(); else if (s === 'send') this.send(a); else if (s === 'save') this.file();
      else if (s === 'ear') { if (this.trial) return this.use(null); const m = this.mine(); m ? this.use(m, true) : this.ask(this.need()); }
      else if (s === 'rm' && c) { if (a.dataset.sure) return this.remove(c); a.dataset.sure = 1; a.textContent = 'Togli?'; setTimeout(() => { if (a.isConnected) { delete a.dataset.sure; a.innerHTML = AutomixUI.svg(this.I.rm); } }, 3000); }
      return;
    }
    if (!r || !e.target.closest('.sty-p')) return; const k = r.dataset.k;
    if (k === '' ? this.cur : this.cur !== c) { this.use(k === '' ? null : c); const n = [...this.pane.querySelectorAll('.sty-r')].find((x) => x.dataset.k === k); if (n) this.bloom(n); }
  },
};
