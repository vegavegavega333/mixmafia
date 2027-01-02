// ======================= B2B: i quattro deck, l'Automix in due e la libreria condivisa =======================
// b2b.js tiene la stanza (codice, socio, coda); qui sta quello che ci si fa dentro. Ognuno suona dal suo PC nel suo canale del mixer:
//  - C e D sono i deck A e B del socio. Non suonano: mostrano il suo stato (posizione, griglia e onda vere) e i loro comandi vanno al suo PC,
//    che li esegue sui tasti veri. Così ogni comando dei due deck vale su quattro, anche quelli che verranno.
//  - Automix: suona un PC per volta. Chi è in onda decide il prossimo; se tocca al socio glielo chiede, fa il piano e gli manda l'istante di
//    partenza. I due PC eseguono lo stesso passaggio, ognuno sul suo deck, poi la mano passa a chi è entrato.
//  - Libreria: si scambiano gli elenchi, i file viaggiano diretti da PC a PC solo quando servono e restano in memoria, mai salvati.
const DVAR = { A: '--a', B: '--b', C: '--jc', D: '--jd' };
const deckVar = (id) => `var(${DVAR[id]})`;
const Jam = (() => {
  const SIDE = { A: 'C', B: 'D', C: 'A', D: 'B' }, IDS = ['C', 'D'];
  const NUM = { A: 1, B: 2, C: 1, D: 2 };
  const opt = Object.assign({ share: true, ctl: true }, (() => { try { return JSON.parse(localStorage.mmJam || '{}'); } catch (e) { return {}; } })());
  const core = () => B2B.core, linked = () => !!(window.B2B && B2B.linked), send = (ev, p) => core().send(ev, p);
  const mate = () => (core().partner || pal || {}).name || 'il socio';
  const num = (v, lo, hi, d) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d), str = (v, n) => String(v == null ? '' : v).slice(0, n);
  const wait = async (f, ms) => { const t = performance.now(); for (;;) { const r = f(); if (r) return r; if (performance.now() - t > ms) return null; await new Promise((k) => setTimeout(k, 60)); } };

  // ---------- comandi di un deck, riconosciuti dal loro posto ----------
  // [selettore, si rispecchia (classi e scritta), si tiene premuto]
  const KEYS = [['.cue'], ['.play'], ['.sync'], ['.pad'], ['.nudge', 0, 1], ['.bpmback', 1], ['.kl'], ['.stem', 1], ['.echo', 1], ['.bj'], ['.loopcar .hprev'], ['.loopcar .hsel', 1], ['.loopcar .hnext'], ['.fxcar .hprev'], ['.fxcar .hsel', 1, 1], ['.fxcar .hnext'],
    ['.hbeat', 1], ['.rollcar .hprev'], ['.rollcar .hsel', 1, 1], ['.rollcar .hnext'], ['.rseg button', 1], ['.d2'], ['.x2'], ['.brk', 1], ['.reset'],
    ['.hn', 1], ['.hwait', 1], ['.hprev span', 1], ['.hnext span', 1], ['.brk b', 1], ['.hamt', 2]];
  const AMT = KEYS.length - 1 + '.0', parts = new WeakMap();
  // sul telefono i selettori stanno in un altro ordine: i numeri devono valere uguali sui due schermi
  const CAR = ['loopcar', 'fxcar', 'rollcar'], carOf = (e) => { const c = e.closest('.hcar'); return c ? CAR.findIndex((k) => c.classList.contains(k)) : 0; };
  const keysOf = (el) => { let m = parts.get(el); if (!m) { m = new Map(); KEYS.forEach(([q, mir, hold], s) => [...el.querySelectorAll(q)].sort((a, b) => carOf(a) - carOf(b)).forEach((e, n) => m.set(s + '.' + n, { e, mir, hold }))); parts.set(el, m); } return m; };
  const chOf = (id) => $(`.ch[data-ch="${id}"]`);
  const LIVE = new Set(['n', 'p', 'flash', 'in']); // classi di un'animazione in corso: non si copiano

  // ---------- un deck del socio ----------
  class MateDeck extends Deck {
    constructor(id) {
      super(id); this.remote = true; this.air = false; this.k = null; this.dur = 0; this.lv = [0, 0];
      this.mute = ctx.createBuffer(2, ctx.sampleRate >> 2, ctx.sampleRate); Object.defineProperty(this.mute, 'duration', { get: () => this.dur || 1 });
      this.wave = $('#wave' + id); this.waveSz = { w: 0, h: 0 };
      new ResizeObserver((es) => { const r = es[0].contentRect; this.waveSz.w = Math.round(r.width); this.waveSz.h = Math.round(r.height); }).observe(this.wave);
    }
    // l'Automix chiama questi metodi durante il passaggio: li esegue il PC del socio, qui si aspetta il suo stato
    play() { } pause() { } stop() { } setRate() { } exitLoop() { } killSrc() { } prep() { } swapBuffer() { } regrid() { }
    // questi invece li chiama il DJ
    toggle() { press(this, '.play'); } cueBtn() { press(this, '.cue'); } syncBtn() { press(this, '.sync'); } sync() { press(this, '.sync'); }
    seek(p) { cmd({ d: this.id, a: 'seek', v: p }); } beatJump(n) { press(this, '.bj', n < 0 ? 0 : 1); } hotCue(i, del) { press(this, '.pad', i, del); }
    async load(t) { if (!t) return false; if (this.air) { toast(`${label(this)} è in onda`); return false; } cmd({ d: this.id, a: 'load', k: t.key }); return true; }
    apply(r) {
      if (!r) { if (this.track) { this.k = this.track = this.a = this.buffer = this.overviewImg = null; this.playing = this.air = false; this.lv = [0, 0]; this.pausedPos = 0; updateDeckUI(this); this.art(); } return; }
      const k = r.k || r.title, ct = ctx.currentTime, was = this.playing;
      if (k !== this.k) {
        const s = shelf.m.get(k); this.k = k; this.a = null; this.overviewImg = null; this.playing = false; this.buffer = this.mute;
        this.track = { id: s ? s.id : -++shelf.n, key: k, name: r.title, title: r.title, artist: r.artist, peer: true, remote: true, status: 'pronto', a: null, bpmMult: 1, cover: covers.get(k) || (s && s.cover) || null };
        Motion.load(this, this.track); Motion.loaded(this, this.track, true);
        const own = core().mine(r); if (own) Automix.played.add(own.id); // non lo riproponiamo noi poco dopo
      }
      this.dur = r.dur || this.dur; const an = anas.get(k); if (an && this.a !== an) { this.a = this.track.a = an; this.renderOverview(); if (Automix.lead === this) Automix.status(); }
      const rate = r.rate || 1, dt = r.play ? (core().epochOf(ct) - core().local(r.at)) / 1000 : 0, L = r.loop;
      const st = r.st ? ct + r.st - dt : 0; let pos = r.pos + (st ? 0 : dt * rate); if (L && r.pos <= L.end && pos > L.end) pos = L.start + (pos - L.end) % Math.max(0.01, L.end - L.start);
      this.loop = L; this.cue = r.cue; this.hot = r.hot; this.syncOn = r.sync; this.range = r.range; this.air = r.play && r.air; this.lv = r.lv; Keylock.on[this.id] = r.kl;
      { const h = Hands.S[this.id], q = r.hd; h.fx.sel = q[0]; h.fx.on = q[1]; h.roll = q[2]; h.loop = q[3]; h.brake = q[4]; h.rl = q[5]; FxPop.sync(this); }
      // lo stato arriva 5 volte al secondo con qualche ms di incertezza: se siamo già lì non si tocca niente e l'onda scorre liscia
      if (!(was && r.play && !st && this.segs.length === 1 && Math.abs(this.segs[0].rate - rate) < 1e-4 && Math.abs(this.posAt(ct) - pos) < 0.012)) this.segs = [st ? { t: st, pos, rate } : { t: ct, pos, rate }];
      this.playing = r.play; this.pausedPos = pos; this.rateNow = rate;
      const sg = [k, r.play, r.sync, r.hot, r.range, !!this.a, rate, r.kl].join(); if (sg !== this.sg) { this.sg = sg; updateDeckUI(this); }
    }
    art() {
      const D = this.el.querySelector('.disc'), t = this.track, u = t && t.cover, k = (t ? t.id : '') + '|' + (u || '').length; if (this.ak === k || Motion.holds(this.id)) return; this.ak = k;
      D.classList.toggle('nodisc', !t); D.classList.toggle('art', !!u); D.querySelector('.disc-art').style.backgroundImage = u ? `url("${u}")` : ''; Hands.S[this.id].track = t;
    }
    // una volta per fotogramma
    draw() {
      this.art(); const a = Math.round((this.pos / TURN % 1) * 720) / 2; if (this.sa !== a) { this.sa = a; this.spin.style.transform = `rotate(${a}deg)`; }
      const [bar, tick] = this.vu, v = Math.round(this.lv[0] * 0.32) / 32, p = Math.round(this.lv[1] / 2) * 2;
      if (bar._v !== v) { bar._v = v; bar.style.transform = `scaleY(${1 - v})`; } if (tick._v !== p) { tick._v = p; tick.style.transform = p ? `translateY(calc(${100 - p}% - 2px))` : 'translateY(100%)'; }
      this.el.classList.toggle('live', this.air);
    }
  }

  // ---------- la vista a quattro ----------
  let up = false, whoK = '', pal = null, lostAt = 0;
  function build() {
    const swap = (s, a, b) => s.replace(new RegExp(`(deck |#?vu|#?pk)${a}\\b`, 'g'), '$1' + b);
    for (const id of IDS) {
      const src = SIDE[id], el = decks[src].el.cloneNode(true); el.id = 'deck' + id; el.className = 'deck jd';
      el.querySelectorAll('.mo-edge,.rec-left').forEach((e) => e.remove()); el.querySelector('.badge').textContent = id; el.querySelector('.dmore').hidden = true;
      for (const e of [el, ...el.querySelectorAll('*')]) { e.style.cssText = ''; for (const a of ['title', 'aria-label']) if (e.hasAttribute(a)) e.setAttribute(a, swap(e.getAttribute(a), src, id)); }
      el.querySelector('.title').textContent = '—'; el.querySelector('.artist').textContent = 'Trascina un brano qui'; el.querySelector('.play').dataset.st = ''; el.querySelector('.disc').className = 'disc nodisc';
      $('.console').append(el);
      const ch = chOf(src).cloneNode(true); ch.dataset.ch = id; ch.classList.add('jd'); ch.querySelectorAll('[id]').forEach((e) => { e.id = swap(e.id, src, id); }); ch.querySelectorAll('[title]').forEach((e) => { e.title = swap(e.title, src, id); });
      if (id === 'C') $('#mixer').prepend(ch); else chOf('B').after(ch);
      for (const k of [...ch.querySelectorAll('.knob'), ...el.querySelectorAll('.knob')]) { k._val = k.querySelector('.val'); knobRender(k); }
      const wv = document.createElement('div'); wv.className = 'wv jd'; wv.innerHTML = `<canvas id="wave${id}"></canvas>`; $('#waves').append(wv);
    }
    for (const id of ['A', 'B', ...IDS]) { const w = $('#wave' + id).parentNode, i = document.createElement('i'); i.className = 'jd-tag'; i.innerHTML = `<u>${id}</u><span></span>`; i.style.setProperty('--dc', deckVar(id)); w.append(i); const a = document.createElement('span'); a.className = 'jd-av'; $('#deck' + id + ' .top').prepend(a);
      const n = document.createElement('button'); n.className = 'jd-nm'; n.onclick = (e) => { if (!e.detail) touched(e); }; $('#deck' + id + ' .artist').before(n);
      const h = document.createElement('i'); h.className = 'jd-in'; h.hidden = true; n.after(h); if (IDS.includes(id)) h.textContent = 'Lo comandi tu'; }
    // il crossfader del suo mixer, al posto del mio quando suono sui suoi deck
    const xf = $('.xfade').cloneNode(true), xi = xf.querySelector('input'); xf.classList.add('jd'); xi.id = 'xfaderJ'; xf.querySelector('.xa').textContent = 'C'; xf.querySelector('.xb').textContent = 'D'; xi.oninput = () => xfTo(+xi.value); xi.ondblclick = () => xfTo(0.5, true); $('.xfade').after(xf);
    const w = document.createElement('div'); w.id = 'jamWho'; w.className = 'jam-who'; $('header .spacer').before(w);
    for (const id of IDS) { const d = decks[id] = new MateDeck(id); d.spin = d.el.querySelector('.disc-spin'); d.vu = [$('#vu' + id), $('#pk' + id)]; Hands.S[id] = { track: null, fx: { sel: 0, on: false, amt: 0.5 }, roll: 3, loop: 3, brake: 0, rl: false }; bind(d); updateDeckUI(d); }
    document.addEventListener('pointerdown', touched, true);
    // in libreria i tasti A e B caricano sul deck di chi ha il brano
    $('#libBody').addEventListener('click', (e) => { const x = up && !Phone.on && e.target.closest('[data-act=A],[data-act=B]'); if (!x) return; e.stopPropagation(); put(byId(x.closest('tr').dataset.id), x.dataset.act); }, true);
    for (const v of ['click', 'input', 'pointerdown', 'pointerup', 'keydown']) document.addEventListener(v, () => { if (up) core().push(); }, { capture: true, passive: true });
    addEventListener('resize', () => fit()); new MutationObserver(() => { const b = document.body.classList.contains('browse'); if (b !== fit.b) { fit.b = b; fit(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
  // su uno schermo basso quattro deck interi non ci stanno: una coppia è intera, l'altra tiene disco, onda, Cue, Play e Sync. Un clic e si scambiano
  // ---------- su quali dischi suono ----------
  // Il deck che tocchi è quello che suoni, un lato per volta come sulle console a 4 canali: a sinistra il mio 1 o il suo 1, a destra il mio 2 o il suo 2
  // (true = quello del socio). Console MIDI, tastiera, crossfader e tasti A/B della libreria vanno lì. Niente da scegliere prima.
  // big = quale dei due è aperto per intero sugli schermi bassi: premere un tasto di un deck ridotto lo sceglie ma non sposta niente sotto il dito.
  const bank = { A: false, B: false }, big = { A: false, B: false }, any = () => bank.A || bank.B, both2 = () => bank.A && bank.B;
  const own2 = (id) => (IDS.includes(id) ? SIDE[id] : id), deck = (id) => decks[bank[own2(id)] && up && decks.C ? SIDE[own2(id)] : own2(id)];
  const nameOf = (id) => (IDS.includes(id) ? mate() : core().me().name || 'Tu'), label = (d) => (up ? `${nameOf(d.id)} ${NUM[d.id]}` : `Deck ${d.id}`);
  function choose(a, b, open = true) {
    if ((a || b) && !up) return toast('Per suonare sui deck del socio serve una jam aperta');
    if (((a && !bank.A) || (b && !bank.B)) && am && am.ctl === false) { can(); return; }
    const L = ['A', 'B'].filter((s) => bank[s] !== !!(s === 'A' ? a : b)); bank.A = !!a; bank.B = !!b;
    if (L.length) { hook.a = hook.b = false; hook.x = null; Midi.handover(L); const B = document.body.classList; B.toggle('b2b-mate', any()); B.toggle('b2b-ml', bank.A); B.toggle('b2b-mr', bank.B); xfLook(); if (focusDeck) setFocusDeck(focusDeck); who(); }
    if (Phone.on) { if (L.length && Phone.mate !== bank.A) Phone.pair(bank.A); } else if (open) grow();
  }
  const side2 = (s, m, open) => { later[s] = null; choose(s === 'A' ? m : bank.A, s === 'B' ? m : bank.B, open); };
  const sel = (on) => { later.A = later.B = null; choose(on, on); }, flip = (s) => { setFocusDeck(decks[s]); side2(s, !bank[s]); say(s); };
  const say = (s) => toast(`Lato ${s === 'A' ? 'sinistro' : 'destro'}: ora comandi ${label(deck(s))}`, 1800);
  // ---- carico un brano e quel lato ci va da solo ----
  // Un brano del socio va su un suo deck, uno mio su un mio deck, uno che abbiamo tutti e due dove sto già suonando. Se in quel momento ho la mano
  // sul piatto o tengo un tasto, il lato cambia appena lascio.
  const later = { A: null, B: null }; let laterT = 0;
  function settle() {
    clearTimeout(laterT); laterT = 0; let wait = false;
    for (const s of ['A', 'B']) { const m = later[s]; if (m == null) continue; if (!up || m === bank[s]) later[s] = null; else if (Midi.busy(s)) wait = true; else { side2(s, m); say(s); } }
    if (wait) laterT = setTimeout(settle, 60);
  }
  const owner = (t) => (!up || Phone.on || !t || (am && am.ctl === false) || !linked() ? null : t.peer ? true : shelf.m.has(t.key) ? null : false);
  const free = (d) => (d.remote ? !d.air : Automix.swaps(d) || !(Guard.mixing(d) || (d.playing && Automix.on && Automix.lead === d) || (Guard.on && Guard.onAir(d))));
  function dest(t, s) {
    s = own2(s); const m = owner(t), cur = deck(s), d = m == null ? cur : decks[m ? SIDE[s] : s]; if (d === cur || free(d) || !free(cur)) return d;
    toast(`${label(d)} è in onda: lo carico su ${label(cur)}`); return cur;
  }
  async function place(d, t, opts) {
    if (!d || !t) return false; if (d.remote && !can()) return false; const s = own2(d.id), ok = free(d), r = d.load(t, opts), go = () => { if (!up || Phone.on) return; setFocusDeck(decks[s]); later[s] = !!d.remote; settle(); };
    if (ok) go(); const v = await r; if (!ok && v !== false) go(); return v;
  }
  const put = (t, s, opts) => place(dest(t, s), t, opts);
  function grow() { if (big.A === bank.A && big.B === bank.B) return; big.A = bank.A; big.B = bank.B; if (up) fit(true); }
  // toccato un deck, il suo disco, la sua onda o il suo canale del mixer
  function touched(e) {
    if (!up || Phone.on || e.pointerId === 990) return; const el = e.target.closest('.deck,.ch,.wv'); if (!el) return; // 990 = tasto premuto dal socio (run)
    const id = el.dataset.ch || (el.id || el.querySelector('canvas').id).slice(-1), s = own2(id), m = IDS.includes(id); if (!decks[id]) return;
    setFocusDeck(decks[s]); side2(s, m, false);
    // un deck ridotto si apre quando lasci, e solo se non hai premuto un suo tasto
    if (!(el.classList.contains('mini') && e.target.closest('button,input,canvas,.disc'))) addEventListener('pointerup', () => setTimeout(grow), { once: true });
  }
  function fit(move) {
    if (!decks.C) return; if (Phone.on) return Phone.jam(up); // sul telefono si vede una coppia di deck per volta
    const all = ['A', 'B', ...IDS].map((id) => decks[id].el), y0 = all.map((e) => e.getBoundingClientRect().top), low = innerHeight < 940, lib = document.body.classList.contains('browse');
    for (const e of all) { const m = up && (lib || (low && IDS.includes(e.id.slice(4)) !== big[own2(e.id.slice(4))])); e.classList.toggle('mini', m); e.classList.toggle('slim', up && !m); const x = m && !lib ? 'Clicca per aprirlo e suonarci' : ''; if (x) e.title = x; else e.removeAttribute('title'); }
    document.body.classList.toggle('b2b-split', up && low && !lib && big.A !== big.B); document.body.classList.toggle('b2b-cbig', big.A);
    if (move && !matchMedia('(prefers-reduced-motion:reduce)').matches) all.forEach((e, i) => {
      const y = y0[i] - e.getBoundingClientRect().top; if (y) e.animate([{ transform: `translateY(${y}px)` }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.34,1.45,.5,1)' });
      if (!e.classList.contains('mini')) [...e.querySelectorAll('.full .row,.pitch')].forEach((q, k) => q.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: 60 + k * 35, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
    });
    requestAnimationFrame(() => { for (const d of list()) d.renderOverview(); });
  }
  function show(on) {
    if (on === up) return; if (!on) { sel(false); letGo(); } up = on;
    if (on && !decks.C) build();
    document.body.classList.toggle('b2b-on', on); fit();
    if (on) {
      sentA = {}; sentUi = {}; sentCov.clear(); libSig = ''; whoK = '';
      const els = [...$$('.jd'), $('#jamWho')]; if (!matchMedia('(prefers-reduced-motion:reduce)').matches) els.forEach((e, i) => e.animate([{ opacity: 0, transform: e.classList.contains('deck') ? `translateX(${e.id === 'deckC' ? -28 : 28}px)` : 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 520, delay: i * 45, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' }));
    } else { hands([]); if (decks.C) for (const id of IDS) decks[id].apply(null); shelf.m.clear(); shelf.list = []; shelf.devs = []; shelf.at.clear(); if (inShelf()) setLibView('all'); anas.clear(); drop('Collegamento chiuso'); am = null; core().paintJam();
      // la jam è finita mentre suonava lui: l'Automix si ferma qui, il prossimo lo fa partire il DJ
      if (Automix.on && ((Automix.lead && Automix.lead.remote) || Automix.cross)) { if (Automix.lead.remote) { Automix.stop(); Automix.lead = null; } else if (!Automix.trans) Automix.prepareNext(); }
    }
    side(); Automix.renderQueue(); AutomixUI.jam(); renderLibrary(true); if (Midi.access && !Midi.guide) Midi.renderPanel(); requestAnimationFrame(() => { for (const d of list()) d.renderOverview(); });
  }
  // sui miei deck si vede quando li sta comandando il socio
  function hands(bk) { ['A', 'B'].forEach((id, i) => { const on = !!bk[i], e = $('#deck' + id + ' .jd-in'); if (!e || e.hidden === !on) return; if (on) e.innerHTML = Profile.avatar(core().partner || pal || {}, 'sm') + `<span>Lo comanda ${escapeHtml(mate())}</span>`; e.hidden = !on; }); }
  const list = () => (up ? [decks.A, decks.B, decks.C, decks.D] : [decks.A, decks.B]);
  function who() {
    const c = core(), p = c.partner || pal, st = !c.partner ? (c.away ? 'Aspetto che torni…' : 'Finisce lo switch…') : c.link === 'direct' ? 'Diretto' : c.link === 'relay' ? 'Via internet' : 'Riconnessione…', k = [p.name, st, (p.photo || '').length, (p.photo || '').slice(-20), c.me().name, (c.me().photo || '').slice(-20), bank.A, bank.B, Friends.bond(p.u)].join(); if (k === whoK) return; whoK = k; document.body.classList.toggle('b2b-away', !c.partner);
    $('#jamWho').innerHTML = `${Profile.avatar(p, 'sm')}<b>${escapeHtml(p.name)}</b>${Friends.jamIcon(p.u)}<span><i class="cn-dot ${!c.partner ? 'wait' : c.link === 'direct' ? 'ok' : c.link === 'relay' ? 'ok2' : 'wait'}"></i>${st}</span>`;
    for (const id of ['A', 'B', ...IDS]) { const m = IDS.includes(id), a = $('#deck' + id + ' .jd-av'); a.innerHTML = Profile.avatar(m ? p : c.me(), 'sm'); a.title = m ? 'Deck di ' + p.name : 'Il tuo deck';
      const n = (m ? p : c.me()).name || 'DJ', s = (n.length > 9 ? n.slice(0, 8) + '…' : n) + ' ' + NUM[id], b = $('#deck' + id + ' .jd-nm'); b.textContent = $('#wave' + id).parentNode.querySelector('.jd-tag span').textContent = chOf(id).dataset.nm = s; const on = m === bank[own2(id)]; for (const x of [b, $('#wave' + id).parentNode.querySelector('.jd-tag'), chOf(id), $('#deck' + id)]) x.classList.toggle('mano', on); b.setAttribute('aria-pressed', on); if (m) $('#deck' + id + ' .jd-in').hidden = !on; b.title = on ? `Stai suonando su ${n} ${NUM[id]}` : `Tocca per suonare su ${n} ${NUM[id]}`; }
    side();
  }

  // ---------- comandi: dal mio schermo ai suoi deck ----------
  function can() { if (!linked()) return false; if (!am || am.ctl !== false) return true; if (performance.now() - (can.t || -1e9) > 3000) { can.t = performance.now(); toast(`${mate()} non lascia usare i suoi deck`); } return false; }
  // manopole, cursori e piatto mandano centinaia di valori al secondo: ne parte uno ogni 12 ms, l'ultimo (o la somma, per il piatto). Un tasto li fa partire subito, così l'ordine resta quello delle mani
  const slow = new Map(); let slowT = 0, slowAt = 0;
  const wire = (m) => send('cmd', Object.assign({}, m, { d: SIDE[m.d] }));
  function flush() { clearTimeout(slowT); slowT = 0; slowAt = performance.now(); const L = [...slow.values()]; slow.clear(); L.forEach(wire); }
  function cmd(m) { if (!can()) return; if (slow.size) flush(); wire(m); }
  function slide(m) {
    if (!can()) return; const k = m.d + m.a + (m.k || ''), o = slow.get(k); if (o && (m.a === 'scr' || m.a === 'jog')) o.v += m.v; else slow.set(k, m); if (slowT) return;
    const w = (core().direct ? 12 : 100) - (performance.now() - slowAt); if (w <= 0) flush(); else slowT = setTimeout(flush, w);
  }
  // ---- la mia console sui suoi deck (midi.js) ----
  const far = (d, x, on = true, o) => cmd(Object.assign({ d: d.id, a: 'mi', x, v: on ? 1 : 0 }, o));
  function touch(d, on) { d.hand = on; cmd({ d: d.id, a: on ? 'scr1' : 'scr0' }); }
  const jog = (d, n, sec) => slide(d.hand ? { d: d.id, a: 'scr', v: sec } : { d: d.id, a: 'jog', v: n });
  // crossfader: con una riga intera muove il mixer di quel PC. Con un disco mio e uno suo muove tutti e due i mixer, sinistra contro destra;
  // ognuno si aggancia quando il cursore passa dal suo valore, così nessun volume salta
  let xfT = -1e9, mxf = 0.5; const hook = { a: false, b: false, x: null };
  function xfMate(v) { xfT = performance.now(); mxf = v; $('#xfaderJ').value = v; slide({ d: 'C', a: 'xf', v }); }
  function xfTo(x, now) {
    if (both2()) return xfMate(x); if (!any()) return setXfader(x);
    const p = hook.x, near = (c) => now || Math.abs(x - c) < 0.04 || (p != null && (p - c) * (x - c) <= 0); hook.x = x;
    hook.a = hook.a || near(xfVal); hook.b = hook.b || near(mxf); xfT = performance.now(); if (hook.a) setXfader(x); if (hook.b) xfMate(x); $('#xfaderJ').value = x;
  }
  const xfNow = () => (both2() ? mxf : any() ? null : xfVal);
  function xfLook() { const f = $('.xfade.jd'); if (!f) return; const l = deck('A').id, r = deck('B').id; f.querySelector('.xa').textContent = l; f.querySelector('.xb').textContent = r; f.style.setProperty('--xl', deckVar(l)); f.style.setProperty('--xr', deckVar(r)); $('#xfaderJ').value = both2() ? mxf : xfVal; }
  function rateTo(d, r) { d._rt = { r, t: performance.now() }; const s = d.el.querySelector('.pitchSl'); s.value = clamp((r - 1) / d.range, -1, 1); slide({ d: d.id, a: 'pitch', v: +s.value }); }
  const pick = (d, what, i) => cmd({ d: d.id, a: what === 'fx' ? 'fxi' : 'roli', v: i });
  // valore a schermo di un comando del socio, per l'aggancio morbido della console
  const val = (d, a) => (a === 'rate' ? (d._rt && performance.now() - d._rt.t < 700 ? d._rt.r : d.rateNow) : a === 'fader' ? +chOf(d.id).querySelector('.fader').value : +(a === 'fxamt' ? d.el.querySelector('.hamt') : chOf(d.id).querySelector(`[data-k="${a}"]`)).dataset.v);
  function press(d, q, n = 0, shift) { const s = KEYS.findIndex((x) => x[0] === q); cmd({ d: d.id, a: 'ck', i: s + '.' + n, s: shift ? 1 : 0 }); }
  function bind(d) {
    const el = d.el, id = d.id, find = (e) => { for (const [i, k] of keysOf(el)) if (k.e === e) return [i, k]; return null; };
    let held = null;
    const letGo = () => { if (held) { cmd({ d: id, a: 'up', i: held }); held = null; } };
    for (const [i, k] of keysOf(el)) {
      if (k.e.tagName !== 'BUTTON') continue;
      if (k.hold) { k.e.addEventListener('pointerdown', (e) => { if (e.button) return; try { k.e.setPointerCapture(e.pointerId); } catch (x) { } held = i; cmd({ d: id, a: 'dn', i }); }); for (const v of ['pointerup', 'pointercancel', 'lostpointercapture']) k.e.addEventListener(v, letGo); }
      else k.e.addEventListener('click', (e) => cmd({ d: id, a: 'ck', i, s: e.shiftKey ? 1 : 0 }));
    }
    for (const c of el.querySelectorAll('.hcar')) { let acc = 0; c.addEventListener('wheel', (e) => { e.preventDefault(); acc += e.deltaY * (e.deltaMode ? 30 : 1); if (Math.abs(acc) < 30) return; const b = find(c.querySelector(acc > 0 ? '.hnext' : '.hprev')); acc = 0; if (b) cmd({ d: id, a: 'ck', i: b[0] }); }, { passive: false }); }
    FxPop.bind(d, el.querySelector('.fxcar'), 'fx'); FxPop.bind(d, el.querySelector('.rollcar'), 'roll');
    el.querySelector('.brk').addEventListener('wheel', (e) => { e.preventDefault(); slide({ d: id, a: 'brk', v: Hands.S[id].brake = clamp(Hands.S[id].brake - Math.sign(e.deltaY) * 0.2, 0, 6) }); }, { passive: false });
    // pitch, posizione, manopole e fader: si manda il valore
    const sl = el.querySelector('.pitchSl'); sl.oninput = () => slide({ d: id, a: 'pitch', v: +sl.value }); sl.ondblclick = () => press(d, '.reset');
    const ov = el.querySelector('.overview'); ov.onclick = (e) => { const r = ov.getBoundingClientRect(); if (d.dur) d.seek((e.clientX - r.left) / r.width * d.dur); };
    const knob = (k, put) => {
      const min = +k.dataset.min, max = +k.dataset.max; let y0 = 0, v0 = 0; const set = (v) => { k._mine = performance.now(); k.dataset.v = v; knobRender(k); put(v); };
      k.addEventListener('pointerdown', (e) => { k.setPointerCapture(e.pointerId); y0 = e.clientY; v0 = +k.dataset.v; });
      k.addEventListener('pointermove', (e) => { if (k.hasPointerCapture(e.pointerId)) { const v = clamp(v0 - (e.clientY - y0) / 140 * (max - min), min, max); set(Math.abs(v) < 0.02 ? 0 : v); } });
      k.addEventListener('wheel', (e) => { e.preventDefault(); set(clamp(+k.dataset.v - Math.sign(e.deltaY) * 0.05 * (max - min) / 2, min, max)); }, { passive: false });
      return set;
    };
    const amt = el.querySelector('.hamt'); amt._set = knob(amt, (v) => slide({ d: id, a: 'amt', v })); amt.addEventListener('dblclick', () => cmd({ d: id, a: 'amt0' }));
    const ch = chOf(id); ch.querySelectorAll('.knob').forEach((k) => { const set = k._set = knob(k, (v) => slide({ d: id, a: 'mix', k: k.dataset.k, v })); k.addEventListener('dblclick', () => set(+k.dataset.def)); });
    const f = ch.querySelector('.fader'); f.oninput = () => { f._mine = performance.now(); slide({ d: id, a: 'mix', k: 'fader', v: +f.value }); }; f.ondblclick = () => { f.value = 0.85; f.oninput(); };
    // disco: lo scratch si fa da qui, il suono è sul suo PC
    const D = el.querySelector('.disc'), ang = (e) => { const r = D.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; return Math.hypot(x, y) < 8 ? null : Math.atan2(y, x); };
    let last = null, on = false;
    D.addEventListener('pointerdown', (e) => { if (e.button || !d.track) return; e.preventDefault(); D.setPointerCapture(e.pointerId); on = true; last = ang(e); cmd({ d: id, a: 'scr1' }); });
    D.addEventListener('pointermove', (e) => { if (!on) return; const a = ang(e); if (a != null && last != null) { let k = a - last; if (k > Math.PI) k -= 2 * Math.PI; if (k < -Math.PI) k += 2 * Math.PI; if (k) slide({ d: id, a: 'scr', v: k / (2 * Math.PI) * TURN }); } last = a; });
    const end = () => { if (!on) return; on = false; cmd({ d: id, a: 'scr0' }); }; for (const v of ['pointerup', 'pointercancel', 'lostpointercapture']) D.addEventListener(v, end);
    // un brano lasciato sul suo deck parte dalla mia libreria (o dalla sua) e lo carica il suo PC
    el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drag'); }); el.addEventListener('dragleave', () => el.classList.remove('drag'));
    el.addEventListener('drop', async (e) => { e.preventDefault(); el.classList.remove('drag'); const t = byId(e.dataTransfer.getData('text/x-track')); if (t) return place(d, t); if (e.dataTransfer.files.length) { const a = await addFiles(e.dataTransfer.files); if (a[0]) place(d, a[0]); } });
    // regolazioni del deck
    const b = el.querySelector('.dmoreb'), m = el.querySelector('.dmore'), out = (e) => { if (!m.contains(e.target) && !b.contains(e.target)) shut(); }, shut = () => { m.hidden = true; b.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', out, true); };
    b.onclick = () => { if (!m.hidden) return shut(); m.hidden = false; const r = b.getBoundingClientRect(); m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px'; m.style.top = Math.min(r.bottom + 8, innerHeight - m.offsetHeight - 8) + 'px'; b.setAttribute('aria-expanded', 'true'); addEventListener('pointerdown', out, true); };
  }

  // ---------- comandi: quelli del socio sui miei deck ----------
  const LIFT = { fader: [0, 1], trim: [-1, 1], hi: [-1, 1], mid: [-1, 1], low: [-1, 1], filter: [-1, 1] };
  // tasti e piatto tenuti giù da lontano: se il collegamento cade il rilascio non arriva più, e si fa qui
  const held = new Map();
  function down(k, off, ms = 30000) { lift(k); held.set(k, { off, t: setTimeout(() => { held.delete(k); off(); }, ms) }); }
  function lift(k) { const h = held.get(k); if (h) { clearTimeout(h.t); held.delete(k); } }
  function letGo() { for (const [k, h] of [...held]) { lift(k); try { h.off(); } catch (e) { console.warn('Jam, rilascio:', e); } } }
  async function run(m) {
    const d = m.d === 'A' || m.d === 'B' ? decks[m.d] : null; if (!d || !opt.ctl) return;
    const u = sentUi[d.id]; if (u && m.k) delete u[m.k]; if (u && m.a === 'amt') delete u[AMT]; // gli si risponde sempre: se intanto l'ho mosso io, vale il mio
    const v = num(m.v, -86400, 86400, 0), key = typeof m.i === 'string' ? keysOf(d.el).get(m.i) : null, btn = key && key.e.tagName === 'BUTTON' ? key.e : null;
    resumeAudio();
    if (m.a === 'ck' && btn) btn.dispatchEvent(new MouseEvent('click', { shiftKey: !!m.s }));
    else if ((m.a === 'dn' || m.a === 'up') && btn && key.hold) {
      // il puntatore vero è sull'altro PC: qui non c'è niente da catturare
      const go = (t) => { btn.setPointerCapture = () => { }; try { btn.dispatchEvent(new PointerEvent(t, { button: 0, pointerId: 990 })); } finally { delete btn.setPointerCapture; } }; go(m.a === 'dn' ? 'pointerdown' : 'pointerup');
      if (m.a === 'dn') down(d.id + m.i, () => go('pointerup')); else lift(d.id + m.i);
    } else if (m.a === 'pitch') { const s = d.el.querySelector('.pitchSl'); s.value = clamp(v, -1, 1); s.oninput(); }
    else if (m.a === 'seek' && d.buffer) { if (Guard.mixing(d)) return; d.seek(v); }
    else if (m.a === 'amt') Hands.setAmt(d, clamp(v, 0, 1)); else if (m.a === 'amt0') Hands.resetFx(d);
    else if (m.a === 'mix' && Object.hasOwn(LIFT, m.k)) mixerSet(d.id, m.k, clamp(v, ...LIFT[m.k]));
    else if (m.a === 'xf') setXfader(clamp(v, 0, 1)); else if (m.a === 'brk') Hands.setBrake(d, clamp(v, 0, 6));
    else if (m.a === 'fxi') Hands.setFx(d, clamp(v | 0, 0, HAND_FX.length - 1)); else if (m.a === 'roli') Hands.setRoll(d, v | 0);
    else if (m.a === 'jog') Midi.push(d, clamp(v, -3000, 3000));
    else if (m.a === 'mi' && MIDI_DECK.has(m.x)) {
      const o = { k: m.k == null ? null : Math.sign(num(m.k, -1e3, 1e3, 0)), i: num(m.i, 0, 7, 0) | 0, mode: Object.hasOwn(MIDI_PADS, m.mode) ? m.mode : 'cue', sh: !!m.sh }, on = !!m.v, K = d.id + m.x + o.i;
      if (MIDI_HOLD.has(m.x)) { if (on) down(K, () => Midi.key(d, m.x, false, o)); else lift(K); } Midi.key(d, m.x, on, o);
    }
    else if (m.a === 'scr1') { if (Hands.scratchStart(d)) down(d.id + 'scr', () => Hands.scratchEnd(d), 120000); } else if (m.a === 'scr') Hands.scratchMove(d, clamp(v, -4, 4)); else if (m.a === 'scr0') { lift(d.id + 'scr'); Hands.scratchEnd(d); }
    else if (m.a === 'load') { const t = byKey(str(m.k, 400)); if (t) { if (await d.load(t)) toast(`${mate()} ha caricato «${t.title}» sul tuo deck ${d.id}`); } }
    core().push();
  }

  // ---------- stato dei miei deck verso il socio ----------
  let sentA = {}, sentUi = {}; const sentCov = new Set(), anas = new Map(), covers = new Map(), wvIn = new Map();
  const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  const un64 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  const pack = (a) => JSON.stringify(a, (k, v) => (k === 'wave' || k[0] === '_' ? undefined : v instanceof Uint8Array ? { $: 'u', d: b64(v) } : v instanceof Float32Array ? { $: 'f', d: b64(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)) } : v));
  // l'analisi arriva da un altro PC: passano solo numeri sensati, parole semplici e liste corte
  function unpack(s) {
    let o; try { o = typeof s === 'string' ? JSON.parse(s) : null; } catch (e) { return null; } if (!o || typeof o !== 'object') return null;
    const val = (v, deep) => {
      if (typeof v === 'number') return Number.isFinite(v) ? v : 0; if (typeof v === 'boolean' || v === null) return v; if (typeof v === 'string') return /^[\p{L}\d #.+/_-]{0,40}$/u.test(v) ? v : '';
      if (Array.isArray(v)) return v.slice(0, 20000).map((x) => val(x, deep + 1));
      if (v && typeof v === 'object') { if (v.$ && typeof v.d === 'string') { try { const u = un64(v.d); return v.$ === 'u' ? u : new Float32Array(u.buffer.slice(0, u.length & ~3)); } catch (e) { return null; } } if (deep > 3) return null; const r = {}; for (const k of Object.keys(v).slice(0, 80)) if (/^[a-z]\w{0,30}$/i.test(k)) r[k] = val(v[k], deep + 1); return r; }
      return null;
    };
    const a = val(o, 0), k = a.key || {}, n = Math.round(num(k.camelotNum, 1, 12, 1)), l = k.camelotLetter === 'B' ? 'B' : 'A';
    a.key = Object.assign({}, k, { camelotNum: n, camelotLetter: l, camelot: n + l, name: str(k.name, 20) });
    if (!(a.bpm >= 20 && a.bpm <= 400 && a.nBeats >= 1 && a.nBeats <= 20000 && a.duration > 0 && a.duration < 86400)) return null; a.beatLen = 60 / a.bpm;
    for (const x of ['firstBeat', 'barOffset', 'phraseOffset', 'introEnd', 'outroStart', 'mixIn', 'lastSoundBeat', 'firstSoundBeat', 'energy']) a[x] = num(a[x], -20000, 20000, 0);
    if (!Array.isArray(a.phrases)) a.phrases = []; a.phrases = a.phrases.filter((p) => p && typeof p === 'object'); if (a.sec && !Array.isArray(a.sec)) a.sec = null;
    if (a.beatTimes && !(a.beatTimes instanceof Float32Array && a.beatTimes.length >= 2 && a.beatTimes.every((x, i, t) => Number.isFinite(x) && (!i || x > t[i - 1])))) a.beatTimes = null;
    if (a.lowBeats && !(a.lowBeats instanceof Uint8Array)) a.lowBeats = null;
    return a;
  }
  // l'onda intera se il collegamento è diretto, una ridotta se passa dal server
  function sendWave(k, w) {
    const direct = core().direct, n = w.low.length, m = direct ? n : Math.min(n, 2400), q = {};
    for (const c of ['low', 'mid', 'high']) { if (m === n) { q[c] = w[c]; continue; } const o = q[c] = new Uint8Array(m); for (let i = 0; i < m; i++) { let x = 0; for (let j = Math.floor(i * n / m); j < Math.floor((i + 1) * n / m); j++) x = Math.max(x, w[c][j]); o[i] = x; } }
    const all = new Uint8Array(m * 3); all.set(q.low); all.set(q.mid, m); all.set(q.high, m * 2); const N = Math.ceil(all.length / 30000);
    for (let i = 0; i < N; i++) send('wv', { k, i, N, m, fps: w.fps * m / n, d: b64(all.subarray(i * 30000, (i + 1) * 30000)) });
  }
  function gotWave(p) {
    const k = str(p.k, 400), N = num(p.N, 1, 60, 0) | 0, m = num(p.m, 1, 5e5, 0) | 0, i = num(p.i, 0, 59, 0) | 0; if (!N || !m || typeof p.d !== 'string') return;
    let x = wvIn.get(k); if (!x || x.m !== m) { x = { m, N, got: new Set(), u: new Uint8Array(m * 3) }; wvIn.set(k, x); if (wvIn.size > 6) wvIn.delete(wvIn.keys().next().value); }
    try { const u = un64(p.d); if (i * 30000 + u.length <= x.u.length) x.u.set(u, i * 30000); } catch (e) { return; } x.got.add(i); if (x.got.size < x.N) return;
    x.w = { fps: num(p.fps, 0.1, 1000, 1), low: x.u.subarray(0, m), mid: x.u.subarray(m, m * 2), high: x.u.subarray(m * 2) }; const a = anas.get(k); if (a) redo(k, Object.assign({}, a, { wave: x.w }));
  }
  function redo(k, a) { anas.set(k, a); if (anas.size > 12) anas.delete(anas.keys().next().value); }
  async function sendCover(t, k) {
    if (sentCov.has(k)) return; sentCov.add(k);
    try { const u = await Cover.get(t); if (!u || !linked()) return; const im = await createImageBitmap(await (await fetch(u)).blob()), c = document.createElement('canvas'); c.width = c.height = 200; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, 200, 200); im.close(); send('cov', { k, img: c.toDataURL('image/jpeg', 0.82) }); } catch (e) { /* senza copertina resta il disco liscio */ }
  }
  // comandi che non si ricavano dallo stato (effetti, roll, manopole): si manda solo ciò che cambia
  function mirror(d) {
    const was = sentUi[d.id] || (sentUi[d.id] = {}), out = {}; let n = 0;
    const put = (i, v) => { const s = JSON.stringify(v); if (was[i] !== s) { was[i] = s; out[i] = v; n++; } };
    for (const [i, k] of keysOf(d.el)) if (k.mir === 2) put(i, { v: +(+k.e.dataset.v).toFixed(3), c: k.e.classList.contains('song') ? 'song' : '' });
      else if (k.mir) put(i, { c: [...k.e.classList].filter((c) => !LIVE.has(c)).join(' '), t: k.e.firstElementChild ? null : k.e.textContent, p: k.e.getAttribute('aria-pressed'), f: k.e.style.getPropertyValue('--f') });
    for (const k of Object.keys(LIFT)) put(k, { v: +(+(mixerState[d.id][k] ?? (k === 'fader' ? 0.85 : 0))).toFixed(3) });
    if (n) send('ui', { d: d.id, o: out });
  }
  function gotUi(p) {
    const d = decks[SIDE[p.d]]; if (!d || !d.remote || !p.o || typeof p.o !== 'object') return; const now = performance.now(), ch = chOf(d.id);
    for (const [i, x] of Object.entries(p.o)) {
      if (!x || typeof x !== 'object') continue;
      const knob = Object.hasOwn(LIFT, i) ? ch.querySelector(`[data-k="${i}"]`) : null, k = knob ? { e: knob, mir: 2 } : keysOf(d.el).get(i); if (!k || !k.mir) continue; const e = k.e;
      if (k.mir === 2) { if (now - (e._mine || -1e9) < 500) { clearTimeout(e._lt); e._lt = setTimeout(() => gotUi({ d: p.d, o: { [i]: x } }), 520); continue; } const v = num(x.v, -1, 1, 0); if (e.classList.contains('knob')) { e.dataset.v = v; knobRender(e); if (!knob) e.classList.toggle('song', x.c === 'song'); } else e.value = v; continue; }
      if (typeof x.c === 'string' && /^[\w -]{0,120}$/.test(x.c)) e.className = x.c;
      if (typeof x.t === 'string' && !e.firstElementChild && e.textContent !== x.t) e.textContent = x.t.slice(0, 24);
      if (x.p === 'true' || x.p === 'false') e.setAttribute('aria-pressed', x.p);
      e.style.setProperty('--f', /^[\d.]{1,6}%$/.test(x.f) ? x.f : '');
    }
  }
  // quello che si aggiunge allo stato di un deck (b2b.js manda il resto)
  function extra(d) {
    const h = Hands.S[d.id], s = Levels.S[d.id], g = d.playing ? d.segs[0].t - ctx.currentTime : 0, L = d.loop;
    return { cue: +d.cue.toFixed(3), hot: d.hot.map((h) => (h == null ? null : +h.toFixed(3))), loop: L ? [+L.start.toFixed(4), +L.end.toFixed(4), L.beats] : null, sync: d.syncOn ? 1 : 0, range: d.range, kl: Keylock.on[d.id] ? 1 : 0, lv: [Math.round(s.v), Math.round(s.pk)], st: g > 0.02 ? +g.toFixed(3) : 0, hd: [h.fx.sel, h.fx.on ? 1 : 0, h.roll, h.loop, h.brake, d._roll ? 1 : 0] };
  }
  function cleanExtra(r) {
    const L = Array.isArray(r.loop) ? r.loop.map((x) => num(x, -60, 86400, 0)) : null;
    const q = Array.isArray(r.hd) ? r.hd : [], int = (v, n, d) => num(v, 0, n - 1, d) | 0;
    return { hd: [int(q[0], HAND_FX.length, 0), !!q[1], int(q[2], HAND_ROLLS.length, 3), int(q[3], HAND_LOOPS.length, 3), num(q[4], 0, 6, 0), !!q[5]], cue: num(r.cue, 0, 86400, 0), hot: [0, 1, 2, 3].map((i) => (Array.isArray(r.hot) ? num(r.hot[i], 0, 86400, null) : null)), loop: L && L[1] > L[0] ? { start: L[0], end: L[1], beats: L[2] } : null, sync: !!r.sync, range: [0.08, 0.16, 0.5].includes(r.range) ? r.range : 0.08, kl: !!r.kl, lv: Array.isArray(r.lv) ? [num(r.lv[0], 0, 100, 0), num(r.lv[1], 0, 100, 0)] : [0, 0], st: num(r.st, 0, 60, 0) };
  }

  // ---------- file: dalla libreria di uno al deck dell'altro, sul canale diretto ----------
  const shelf = { m: new Map(), list: [], n: 0, devs: [], at: new Map() }, inn = new Map(), asks = new Map(), enc = new TextEncoder(), dec = new TextDecoder(); let libSig = '', libN = -1, libT = 0, libAna = 0, xid = 0; const out = new Map(); // brani che sto mandando
  const MAXF = 400e6, PIECE = 16384, WIN = 196608;
  // from = da dove riprendere; job = un brano: quelli chiesti in anticipo (bg) si fermano finché passa quello che serve a un deck
  async function ship(kind, meta, u, from = 0, job = null) {
    const ch = core().bulk; if (!ch) return false; const id = ++xid; ch.bufferedAmountLowThreshold = 65536; let told = 0;
    ch.send(JSON.stringify(Object.assign({ x: 'head', id, kind, size: u.length, from }, meta)));
    for (let o = from; o < u.length; o += PIECE) {
      while (job && job.bg && !job.dead && [...out.values()].some((j) => !j.bg && !j.prep)) { const t = performance.now(); if (t - told > 2000) { told = t; send('soon', { k: meta.k }); } await new Promise((r) => setTimeout(r, 80)); }
      // mai più di 192 KB in viaggio (512 su quattro strade, vedi Fan in link.js): chi riceve conferma man mano. Spinto a raffica il canale perde pacchetti e si ferma per secondi
      while (job && job.w && !job.dead && o - job.ak > (ch.win || WIN) && ch.readyState === 'open') await new Promise((r) => { const t = setTimeout(r, 500); job.wake = () => { clearTimeout(t); r(); }; });
      if (job && job.dead) return false;
      if (ch.bufferedAmount > (ch.win ? 262144 : 131072)) await new Promise((r) => { const f = () => { ch.removeEventListener('bufferedamountlow', f); ch.removeEventListener('close', f); r(); }; ch.addEventListener('bufferedamountlow', f); ch.addEventListener('close', f); });
      if (ch.readyState !== 'open') return false;
      const p = u.subarray(o, o + PIECE), b = new Uint8Array(p.length + 4); new DataView(b.buffer).setUint32(0, id); b.set(p, 4); ch.send(b);
    }
    return true;
  }
  function onBulk(data) {
    if (typeof data === 'string') {
      let h; try { h = JSON.parse(data); } catch (e) { return; } if (h && h.x === 'ak') { const j = out.get(h.k); if (j) { j.ak = Math.max(j.ak, num(h.n, 0, MAXF, 0)); if (j.wake) j.wake(); } return; } if (!h || h.x !== 'head' || !(h.size >= 0 && h.size <= MAXF) || (h.kind !== 'lib' && !(h.kind === 'file' && asks.has(h.k)))) return;
      if (h.kind === 'lib' && h.size > 40e6) return;
      const from = num(h.from, 0, h.size, 0) | 0; let half = null; for (const [i, o] of inn) if (o.h.kind === h.kind && o.h.k === h.k) { inn.delete(i); half = o; } // un invio rimasto a metà
      if (from && !(half && half.u.length === h.size && half.n >= from)) return; // la metà che manca non c'è: si richiede da capo
      const x = from ? { h, u: half.u, n: from } : { h, u: new Uint8Array(h.size), n: 0 }; inn.set(h.id, x); if (!h.size) done(x); return;
    }
    const v = new DataView(data), x = inn.get(v.getUint32(0)), p = new Uint8Array(data, 4); if (!x || x.n + p.length > x.u.length) return;
    x.u.set(p, x.n); x.n += p.length; const a = x.h.kind === 'file' && asks.get(x.h.k); if (a) { a.at = performance.now(); a.show(x.n / x.u.length); const ch = core().bulk; if (ch && (x.n - (x.ak || 0) >= PIECE * 2 || x.n === x.u.length)) { x.ak = x.n; try { ch.send(JSON.stringify({ x: 'ak', k: x.h.k, n: x.n })); } catch (e) { /* canale chiuso: si riprende dopo */ } } } if (x.n === x.u.length) done(x);
  }
  function done(x) {
    inn.delete(x.h.id);
    if (x.h.kind === 'lib') { try { gotLib(JSON.parse(dec.decode(x.u))); } catch (e) { console.warn('Libreria del socio', e); } return; }
    const a = asks.get(x.h.k), na = num(x.h.ana, 0, x.u.length, 0), an = unpack(dec.decode(x.u.subarray(0, na))); asks.delete(x.h.k); if (!a) return;
    const n = num(x.h.wn, 0, 5e6, 0) | 0, w = x.u.subarray(na, na + n * 3); if (an && w.length === n * 3 && n) an.wave = { fps: num(x.h.fps, 0.1, 1000, 1), low: w.slice(0, n), mid: w.slice(n, n * 2), high: w.slice(n * 2) };
    if (!an || !an.wave) return a.no(new Error('Il brano è arrivato senza analisi'));
    a.ok({ a: an, file: new File([x.u.subarray(na + n * 3)], str(x.h.name, 200) || 'brano'), hot: x.h.hot, cue: x.h.cu });
  }
  // il socio chiede un file: solo brani della libreria che condivido. up = quello chiesto in anticipo ora serve a un deck
  async function give(p) {
    const k = str(p.k, 400), was = out.get(k); if (p.up) { if (was) was.bg = false; return; }
    const t = opt.share && lib.tracks.find((x) => x.key === k); if (!t || !core().bulk) return send('nofile', { k });
    if (was && was.prep) { if (!p.bg) was.bg = false; return send('soon', { k }); } // lo sto ancora analizzando (sulle chiavette succede solo quando serve)
    if (was) was.dead = true; const job = { bg: !!p.bg, prep: true, w: !!p.w, ak: 0 }; out.set(k, job);
    try {
      if (t.lazy) await prepTrack(t); if (!t.a) { Analyzer.bump(t); if (!await wait(() => t.a, 40000)) return send('nofile', { k }); }
      const a = gridView(t), w = a.wave, h = enc.encode(pack(a)), f = new Uint8Array(await t.file.arrayBuffer()), n = w.low.length, u = new Uint8Array(h.length + n * 3 + f.length);
      if (u.length > MAXF) return send('nofile', { k }); u.set(h); u.set(w.low, h.length); u.set(w.mid, h.length + n); u.set(w.high, h.length + n * 2); u.set(f, h.length + n * 3); job.prep = false;
      const from = p.sz === u.length ? num(p.from, 0, u.length - 1, 0) | 0 : 0; job.ak = from;
      if (await ship('file', { k, ana: h.length, wn: n, fps: w.fps, name: t.name, hot: t.hot, cu: t.cue }, u, from, job)) sendCover(t, k);
    } catch (e) { console.warn('Invio al socio', e); if (!job.dead) send('nofile', { k }); } finally { if (out.get(k) === job) out.delete(k); }
  }
  // brano del socio da caricare qui: file e analisi arrivano insieme. bg = preso in anticipo, senza fretta
  function pull(t, d, bg) {
    if (t.file) return Promise.resolve(t);
    if (d) { for (const a of asks.values()) a.dk.delete(d); }
    const old = asks.get(t.key); if (t._pull) { if (old) { if (d) { old.dk.add(d); old.show(old.f); } if (!bg && old.bg) { old.bg = false; send('get', { k: t.key, up: 1 }); } } return t._pull; }
    const a = { dk: new Set(d ? [d] : []), bg: !!bg, f: 0, n: 0, at: performance.now(), off: 0 }; asks.set(t.key, a);
    a.show = (f) => {
      a.f = f; const s = `Arriva da ${mate()} · ${Math.round(f * 100)}%`; if (s === a.s && !d) return; a.s = s;
      for (const q of a.dk) if (q.loading) { const e = q.el.querySelector('.title'); if (e.textContent !== s) e.textContent = s; q.el.classList.remove('loading'); }
      for (const e of $$('.bb-get')) if (+e.dataset.id === t.id && e.textContent !== s) e.textContent = s;
    };
    const ask = () => { let from = 0, sz = 0; for (const o of inn.values()) if (o.h.kind === 'file' && o.h.k === t.key) { from = o.n; sz = o.u.length; } a.at = performance.now(); a.ch = core().bulk; send('get', { k: t.key, bg: a.bg ? 1 : 0, from, sz, w: 1 }); };
    const P = t._pull = new Promise((ok, no) => {
      Object.assign(a, { ok, no }); a.show(0); if (linked() && core().bulk) ask(); else a.off = performance.now();
      // fermo da 6 s: si richiede quello che manca, tre volte. Se cade la rete si aspetta che torni e si riprende da lì
      a.tm = setInterval(() => {
        const now = performance.now(), up = linked() && core().bulk;
        if (!up) { if (!a.off) a.off = now; if (now - a.off > (linked() ? 20000 : 60000)) no(new Error('Serve il collegamento diretto con il socio')); return; }
        a.off = 0; if (a.ch !== up) { a.n = 0; return ask(); } // canale nuovo: quello che era in viaggio sul vecchio è perso
        if (now - a.at < 6000) return; if (++a.n > 3) return no(new Error('Il file non arriva')); ask();
      }, 200);
    }).then((r) => {
      Object.assign(t, { a: r.a, file: r.file, hot: Array.isArray(r.hot) ? [0, 1, 2, 3].map((i) => num(r.hot[i], 0, r.a.duration, null)) : null, cue: num(r.cue, 0, r.a.duration, null), bpmMult: 1, _got: performance.now() });
      tidy(); return t;
    }).finally(() => { clearInterval(a.tm); if (asks.get(t.key) === a) asks.delete(t.key); for (const [i, o] of inn) if (o.h.k === t.key) inn.delete(i); t._pull = null; if (jobs().some((x) => x.k === t.key)) core().paintJam(); });
    if (jobs().some((x) => x.k === t.key)) core().paintJam();
    return P;
  }
  // in memoria restano gli ultimi brani presi, fino a 12 e a 500 MB, più quelli sui deck, in coda e quello selezionato
  function tidy() {
    const busy = new Set([...list().map((q) => q.track), ...jobs().map((x) => shelf.m.get(x.k)), lib.sel]); let n = 0, sz = 0;
    for (const x of shelf.list.filter((x) => x.file).sort((p, q) => q._got - p._got)) { n++; sz += x.file.size; if ((n > 12 || sz > 500e6) && !busy.has(x) && n > 1) { x.file = x.a = null; } }
  }
  // brani del socio che stanno per servire: i miei prossimi due in coda e quello che ho selezionato. Uno per volta, così al momento buono sono già qui
  let early = null, selT = 0, selK = null;
  function ahead() {
    if (!linked()) return; const now = performance.now(); if (lib.sel !== selK) { selK = lib.sel; selT = now; }
    const L = jobs().filter(own).slice(0, 2).map((x) => (x.k && byKey(x.k)) || core().mine(x)); if (selK && now - selT > 600) L.push(selK.peer ? shelf.m.get(selK.key) : null);
    for (const t of L) {
      if (!t) continue; if (!t.peer) { if (t.lazy && !t._ah) { t._ah = 1; prepTrack(t); } continue; }
      if (t.file || t._pull || early || !core().bulk || now < (t._no || 0)) continue;
      early = t; pull(t, null, true).catch(() => { t._no = performance.now() + 20000; }).finally(() => { early = null; });
    }
  }
  function drop(why) { for (const a of asks.values()) a.no(new Error(why)); asks.clear(); inn.clear(); }
  // elenco: titolo, artista, dove sta (PC o quale chiavetta), BPM, tonalità, energia, durata, più le playlist. I file restano a casa finché non servono
  function sendLib() {
    const now = performance.now(); if (!core().bulk || now < libT) return; libT = now + 1000;
    const L = opt.share ? lib.tracks.slice(0, 30000) : [], devs = opt.share ? Usb.devs.map((d) => d.name) : []; let ana = 0, at = 0, pk = 0; for (const t of L) { if (t.a) ana++; at += srcsOf(t).length; }
    const N = opt.share ? Playlists.nodes() : []; for (const n of N) pk += n.name.length + (n.keys ? n.keys.length : 0);
    const sg = [L.length, L[0] ? L[0].id : '', at, N.length, pk, Usb.jobs, ...devs].join('|'); if (sg === libSig && (ana === libN || now < libAna)) return;
    libSig = sg; libN = ana; libT = now + 4000; libAna = now + 4000 + L.length * 3; // mentre analizza, le librerie grandi si rimandano più di rado
    const at0 = new Map(L.map((t, i) => [t, i])), find = finder(), dv = new Map(devs.map((d, i) => [d, i + 1])); let left = 400000;
    const tree = (n, g) => { const keys = n.smart ? Smart.keys(n) : n.keys || [], ix = []; for (const k of keys) { const i = at0.get(find(k)); if (i != null && left-- > 0) ix.push(i); } return [n.name, ix, g < 20 ? Playlists.kids(n).map((k) => tree(k, g + 1)) : []]; };
    const P = []; for (const g of [...new Set(N.map((n) => Playlists.group(n)))]) { const [src, dev] = g ? g.split('|') : ['', '']; if (dev && !dv.has(dev)) continue; P.push([dv.get(dev) || 0, Playlists.SRC[src] || '', Playlists.roots(g).map((n) => tree(n, 0))]); }
    ship('lib', {}, enc.encode(JSON.stringify({ d: devs, p: P, t: L.map((t) => { const a = t.a, w = srcsOf(t).map((x) => (x.dev ? dv.get(x.dev) : 0)).filter((x) => x != null), r = [t.key, t.title, t.artist, w]; if (a) r.push(+trackBpm(t).toFixed(2), a.key.camelotNum, a.key.camelotLetter, a.key.name, a.energy, Math.round(a.duration)); return r; }) })));
  }
  function gotLib(M) {
    if (!M || !Array.isArray(M.t)) return; const old = new Map(shelf.m), row = []; shelf.m.clear(); shelf.list = [];
    shelf.devs = (Array.isArray(M.d) ? M.d : []).slice(0, 12).map((d) => str(d, 60) || 'Chiavetta');
    for (const x of M.t.slice(0, 30000)) {
      row.push(null); if (!Array.isArray(x) || typeof x[0] !== 'string') continue; const k = x[0].slice(0, 400); if (shelf.m.has(k)) continue;
      const t = old.get(k) || { id: -++shelf.n, key: k, peer: true, status: 'pronto', a: null, file: null, bpmMult: 1, hot: null, dirs: [], cover: null };
      t.title = str(x[1], 200); t.name = t.title; t.artist = str(x[2], 200); t.on = Array.isArray(x[3]) ? x[3].filter((i) => Number.isInteger(i) && i >= 0 && i <= shelf.devs.length) : [0]; const n = num(x[5], 1, 12, 0) | 0, l = x[6] === 'B' ? 'B' : 'A';
      t.pv = n ? { bpm: num(x[4], 20, 400, 0), key: { camelotNum: n, camelotLetter: l, camelot: n + l, name: str(x[7], 20) }, energy: num(x[8], 0, 10, 0), duration: num(x[9], 0, 86400, 0) } : null;
      shelf.m.set(k, t); shelf.list.push(t); row[row.length - 1] = t;
    }
    // sorgenti del socio: il suo PC e ogni sua chiavetta, con le playlist dentro
    shelf.at.clear(); let left = 20000;
    const node = (v, name, items, kids, ic) => { const n = { v, name, items, kids, ic }; shelf.at.set(v, n); return n; }, mix = (n) => [...new Set([...n.items, ...n.kids.flatMap((k) => k.items)])];
    const grow = (A, v, g) => (Array.isArray(A) && g < 21 ? A : []).map((x, i) => { if (!Array.isArray(x) || --left < 0) return null; const nm = str(x[0], 120) || 'Playlist', w = `${v}/${nm}`, at = shelf.at.has(w) ? w + '#' + i : w, n = node(at, nm, (Array.isArray(x[1]) ? x[1] : []).map((q) => row[q]).filter(Boolean), [], 'pl'); n.kids = grow(x[2], at, g + 1); if (n.kids.length) { n.ic = 'fd'; n.items = mix(n); } return n; }).filter(Boolean);
    const src = ['Computer', ...shelf.devs].map((name, i) => node('b2b:' + i + ':' + name, name, shelf.list.filter((t) => t.on.includes(i)), [], i ? 'usb' : 'pc')), by = new Map();
    for (const g of Array.isArray(M.p) ? M.p.slice(0, 60) : []) if (Array.isArray(g) && src[g[0]]) { const S = src[g[0]]; if (!by.has(S)) by.set(S, []); by.get(S).push(g); }
    for (const [S, G] of by) for (const g of G) { const nm = str(g[1], 40), one = G.length < 2 || !nm, v = one ? S.v : `${S.v}/${nm}`, h = one ? S : node(v, nm, [], [], 'fd'), K = grow(g[2], v, 0); if (one) S.kids.push(...K); else { h.kids = K; h.items = mix(h); if (K.length) S.kids.push(h); } }
    shelf.top = src.filter((n) => n.items.length || n.kids.length);
    if (!shelf.list.length && inShelf()) setLibView('all'); else if (inShelf() && !joined() && lib.view !== 'b2b' && !shelf.at.has(lib.view)) setLibView('b2b');
    side(); if (inShelf()) { renderLibrary(true); updateLibHeader(); } else renderLibraryMarks(); core().paintJam();
  }
  // 'shared' = Libreria condivisa: i miei brani e i suoi in un elenco solo
  const inShelf = () => /^(shared$|b2b(:|$))/.test(lib.view || ''), joined = () => lib.view === 'shared';
  // brani di una vista del socio; le playlist restano nel loro ordine finché non si clicca una colonna
  function tracks(v) { const n = shelf.at.get(v), L = v === 'shared' ? [...lib.tracks, ...others()] : (n ? n.items : shelf.list).slice(); if ((n || v === 'shared') && lib.sort.k === 'idx') lib.pos = new Map(L.map((t, i) => [t.id, i + 1])); return L; }
  // quelli del socio che io non ho: nella libreria condivisa un brano che abbiamo tutti e due c'è una volta sola
  const others = () => { const f = finder(); return shelf.list.filter((t) => !f(t.key)); };
  const byKey = (k) => finder()(k) || shelf.m.get(k) || null;
  // libreria del socio di lato: il suo PC e le sue chiavette, ognuna con le sue playlist
  const SHARED = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 15V5l11-2v10"/><circle cx="6.5" cy="15" r="2.5"/><circle cx="17.5" cy="13" r="2.5"/><path d="M4 21h16"/></svg>';
  const PC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="M5 5h14v10H5zM2.5 19h19"/></svg>';
  // 25 s insieme senza un canale diretto: i router non lo lasciano aprire (il browser ci riprova da solo, più di rado)
  let farAt = 0, apart = false;
  function reach() { const now = performance.now(); if (!linked() || core().bulk) farAt = 0; else if (!farAt) farAt = now; const v = !!farAt && now - farAt > 25000; if (v !== apart) { apart = v; side(); } }
  function side() {
    let el = $('#jamLib'); if (!up) { if (el) el.hidden = true; return; }
    if (!el) {
      el = document.createElement('div'); el.id = 'jamLib'; el.className = 'tree'; $('#sideNav [data-lv="all"]').after(el);
      el.innerHTML = `<div class="jl-h"></div><div class="usbrow"><button data-lv="shared">${SHARED}<span class="nm">Libreria condivisa</span><span class="cnt"></span></button></div>${Usb.swHtml('jamShare', '')}<div class="usbrow"><button data-lv="b2b">${LINK_ICONS.b2b}<span class="nm"></span><span class="cnt"></span></button></div><div class="tree" id="jamTree"></div>`;
      $('#jamShare').onclick = () => { set('share', !opt.share); side(); if (linked()) sendLib(); core().repaint(); toast(opt.share ? `${mate()} vede i tuoi brani e può suonarli` : `${mate()} non vede più i tuoi brani`); };
    }
    el.hidden = false; const b = el.querySelector('[data-lv=b2b]'), s = el.querySelector('[data-lv=shared]'), sg = lib.tracks.length + '|' + shelf.list.length, top = shelf.top || [], O = Playlists.open;
    const no = !shelf.list.length, hd = no ? (core().bulk ? `${mate()} non condivide la sua libreria` : apart ? 'Le vostre reti non si collegano tra loro: i comandi passano, i brani no. Riprovate da un\'altra rete' : 'Unisco le librerie…') : 'In jam con ' + mate(), h0 = el.querySelector('.jl-h'); if (h0.textContent !== hd) h0.textContent = hd;
    for (const x of [b, s]) x.parentNode.hidden = no; Usb.swSet($('#jamShare'), !!opt.share, `Condividi con ${mate()}`, opt.share ? `Vede i tuoi ${lib.tracks.length} brani` : 'Non vede i tuoi brani', opt.share ? `${mate()} vede i tuoi brani, chiavette comprese, e può suonarli. Clicca per tenerli solo per te` : `Fai vedere a ${mate()} i tuoi brani, chiavette comprese`);
    b.querySelector('.nm').textContent = mate(); b.querySelector('.cnt').textContent = shelf.list.length; b.title = `Libreria di ${mate()}: i brani arrivano quando li carichi`; b.classList.toggle('on', lib.view === 'b2b');
    if (s._sg !== sg) { s._sg = sg; s.querySelector('.cnt').textContent = lib.tracks.length + others().length; } s.title = `I tuoi brani e quelli di ${mate()} in un elenco solo, con dentro tutte le chiavette`; s.classList.toggle('on', joined());
    const IC = { pc: PC, usb: Usb.IC, fd: Playlists.IC.fd, pl: Playlists.IC.pl }, row = (n, d) => { const k = n.kids.length, op = k && O.has(n.v), v = escapeHtml(n.v); return `<button data-lv="${v}" ${k ? `aria-expanded="${!!op}"` : ''} class="tn${lib.view === n.v ? ' on' : ''}" style="--d:${d}" title="${escapeHtml(n.name)}"><span class="tw${k ? '' : ' none'}"${k ? ' data-tw="1"' : ''}>${k ? Playlists.IC.ch : ''}</span>${IC[n.ic]}<span class="tnm">${escapeHtml(n.name)}</span><span class="cnt">${n.items.length || ''}</span></button>` + (op ? n.kids.map((x) => row(x, d + 1)).join('') : ''); };
    const h = top.length > 1 || (top[0] && (top[0].ic === 'usb' || top[0].kids.length)) ? top.map((n) => row(n, 0)).join('') : ''; const t = $('#jamTree'); if (t._h !== h) { t._h = h; t.innerHTML = h; }
  }

  // ---------- Automix in due ----------
  // am = com'è messo l'Automix del socio, dal suo ultimo stato. count = brani di fila suonati da me; last = mio ultimo deck in onda
  let am = null, amAt = 0, count = 0, last = null, item = null, asked = null, reqN = 0, mixN = 0, airO = null, airT = 0, sent = null, tension = 0, dead = 0, offAt = 0, qT = 0;
  // brano messo dal DJ su un deck fermo e non ancora suonato (autoT = quello messo dall'Automix): viene prima della coda
  const loaded = (d) => !d.playing && !!d.buffer && d !== Automix.lead && d.autoT !== d.track && !!Automix.spare(d);
  const both = () => linked() && am && am.on, jobs = () => core().jam.filter((x) => !x.played), own = (it) => it.j[0] === core().role[0];
  // lo switch tra due miei deck, con i suoi tempi: il socio ne vede luci e avanzamento sui deck C e D
  function mixInfo() { const t = Automix.trans; if (!t || t.O.remote || t.I.remote) return null; if (!t.view) { const e = (x) => Math.round(core().epochOf(x)); t.view = { o: t.O.id, i: t.I.id, p: e(t.tPrep), s: e(t.tStart), e: e(t.tEnd), bd: +t.bd.toFixed(4), L: t.L, f: Vinyl.twin(t.style), k: t.kind }; } return t.view; }
  const amInfo = () => ({ on: Automix.on && !Automix.oneShot, lead: Automix.lead ? Automix.lead.id : null, tr: !!Automix.trans, ctl: opt.ctl, bk: [bank.A, bank.B], ld: ['A', 'B'].filter((id) => loaded(decks[id])).length, xf: +xfVal.toFixed(3), mx: linked() ? mixInfo() : null });
  let mix = null, mixK = '';
  function seeMix(m) {
    const k = m ? m.o + m.s : ''; if (k === mixK) return; mixK = k; mix = null; if (!m || !SIDE[m.o] || !SIDE[m.i] || m.o === m.i || !fxById(m.f)) return;
    const now = ctx.currentTime, e0 = core().epochOf(now), t = (x) => now + (core().local(num(x, 0, 1e14, 0)) - e0) / 1000, q = { O: decks[SIDE[m.o]], I: decks[SIDE[m.i]], tPrep: t(m.p), tStart: t(m.s), tEnd: t(m.e), bd: num(m.bd, 0.1, 3, 0.5), L: num(m.L, 0, 256, 16), style: m.f, kind: m.k === 'blend' ? 'blend' : 'cut' };
    if (q.O.remote && q.I.remote && q.tEnd > now && q.tEnd < now + 300) mix = q;
  }
  async function trackOf(it) {
    const t = (it.k && byKey(it.k)) || core().mine(it); if (!t) return null;
    try { if (t.peer) await pull(t); else { if (t.lazy) await prepTrack(t); if (!t.a) { Analyzer.bump(t); await wait(() => t.a, 30000); } } } catch (e) { return null; }
    return t.a ? t : null;
  }
  // brano della coda con cui parto io, se è già pronto
  function first() { if (!linked()) return null; const it = jobs().find(own), t = it && ((it.k && byKey(it.k)) || core().mine(it)); if (!t || !t.a || (t.peer && !t.file)) return null; t._jid = it.j; return t; }
  // il deck che riceve può essere rimasto con volume, gain o EQ giù da prima: il brano entrerebbe muto. Si riapre un attimo prima, mentre è ancora zitto
  function open(d) { const m = mixerState[d.id], low = (k, v) => (m[k] ?? 0) < v; if ((m.fader ?? 0.85) < 0.6) mixerSet(d.id, 'fader', 0.85); if (low('trim', -0.3)) mixerSet(d.id, 'trim', 0); for (const k of ['hi', 'mid', 'low']) if (low(k, -0.5)) mixerSet(d.id, k, 0); if (Math.abs(m.filter ?? 0) > 0.15) mixerSet(d.id, 'filter', 0); }
  // chi suona dopo O: prima i brani già sui deck (i miei, poi i suoi), poi la coda nell'ordine in cui è stata riempita (ogni brano sul PC di chi l'ha
  // messo), poi due a testa. Se l'Automix è acceso da uno solo resta sui suoi dischi
  async function turn(O) {
    if (loaded(O.other)) { item = 'hand'; return { t: O.other.track }; }
    if (both() && am.ld) { item = 'hand'; const g = await ask(null); if (g) return { cross: g }; if (!Automix.on) return {}; count = 0; }
    const L = jobs().filter((x) => x.j !== O.track._jid); let it = L.find((x) => own(x) || both());
    if (it ? !own(it) : both() && Math.max(1, count) >= 2) {
      item = it ? it.j : null; const g = await ask(it); if (g) return { cross: g };
      if (!Automix.on) return {}; count = 0; it = L.find(own);
    }
    while (it) { const t = await trackOf(it); if (t && !Same.copy(t, O.track)) { t._jid = item = it.j; return { t }; } core().jamDo({ op: 'played', j: it.j }); toast(`Salto «${it.title}»: non riesco a caricarlo`); L.splice(L.indexOf(it), 1); it = L.find(own); }
    item = null; return {};
  }
  async function ask(it) {
    const q = asked = { n: ++reqN }; Automix.status(`Tocca a ${escapeHtml(mate())}: prepara il prossimo brano…`); send('amReq', { n: q.n, j: it ? it.j : '' });
    const O = Automix.lead, left = O.playing ? (O.buffer.duration - O.pos) / O.rate : 30, r = await wait(() => q.d || q.no || !both() || asked !== q, clamp(left - 12, 3, 25) * 1000); if (asked !== q || !q.d || !r) return null;
    const g = decks[SIDE[q.d]]; return await wait(() => g && g.k === q.k && g.a && g, 6000);
  }
  // il socio in onda mi chiede il prossimo: lo carico sul mio deck libero
  async function onReq(p) {
    const n = p.n, no = () => send('amNo', { n }); asked = null; onReq.n = n;
    if (!await wait(() => Automix.on && !Automix.oneShot && !Automix.trans && Automix.lead && Automix.lead.remote, 3000)) return no();
    const g = Automix.lead, full = $('#amAuto').checked; let I = last ? last.other : decks.A, t = null, j = null;
    if (p.j) { const it = core().jam.find((x) => x.j === p.j); if (it) { t = await trackOf(it); j = it.j; } }
    if (!t) { for (const d of [I, I.other]) if (!t && !d.playing && Automix.spare(d)) { I = d; t = d.track; } }
    if (!t && full) {
      if (!Automix.queue.length) await SetPath.sync(); SetPath.next = null;
      for (let i = 0; !t && i < 12; i++) { const x = Automix.queue.shift() || Automix.pickFresh(g.track); if (!x) break; if (x.a && !Same.song(x, g.track)) t = x; }
      Automix.renderQueue(); if (!t) t = Automix.pickNext(g.track, new Set());
    }
    if (!t || onReq.n !== n || !Automix.on) return no();
    if (I.playing) I = I.other; if (I.playing) return no();
    if (!(I.track === t && I.buffer)) { Automix._loading = true; let ok; I.autoT = t; try { ok = await I.load(t, { force: true }); } finally { Automix._loading = false; } if (!ok) return no(); }
    if (onReq.n !== n || !Automix.on) return;
    t._jid = j; I.stop(); I.rateNow = 1; I.setRate(1); I.ch.resetAuto(); I.ch.autoGain.gain.setValueAtTime(0, ctx.currentTime); I.syncOn = false; I.loop = null; SetPath.next = t; SetPath.sync();
    send('amReady', { n, d: I.id, k: t.key }); Automix.status();
  }
  // "Scambio voce" e "Parola in loop" hanno bisogno dei due brani sullo stesso PC
  function plan(O, I, mode, sel, hold) {
    const p = Automix.makePlan(O, I, mode, sel, hold); if (!I.remote || (!STEM_STYLES.includes(p.style) && p.style !== 'hook' && !p.hook)) return p;
    return Object.assign(Automix.makePlan(O, I, mode, 'echo', hold), { sel: p.sel });
  }
  // istante in cui il nuovo entra: gli stessi conti di rampOut, senza toccare niente
  function startAt(O, p, tPrep) {
    const r0 = O.rate; if (p.far || p.R <= 0 || Math.abs(p.rO - r0) < 1e-4) return O.timeAtPos(O.posOfBeat(p.m));
    let t = tPrep; for (let k = 1; k <= p.R; k++) t += O.a.beatLen / (r0 + (p.rO - r0) * k / p.R); return t;
  }
  // Orologio comune senza singhiozzi: una lettura sola può sbagliare di qualche ms, vale quella di mezzo delle ultime 7 (0,7 s)
  let offs = [];
  function clock() { offs.push(core().epochOf(0)); if (offs.length > 7) offs.shift(); }
  const steady = (ct) => { const now = core().epochOf(0), L = offs.slice().sort((a, b) => a - b), m = L[L.length >> 1]; return (L.length > 2 && Math.abs(now - m) < 40 ? m : now) + ct * 1000; };
  // Lo switch è un accordo su un istante (tr.pact), ma su un PC carico l'audio può incepparsi e da lì in poi restare indietro di 10-30 ms: le due casse
  // si sentirebbero doppie fino alla fine. Ognuno guarda di quanto il suo deck è fuori dall'accordo e lo recupera con una spinta che non si sente (2% al massimo).
  // Con un PC sovraccarico si arriva anche a 200 ms: lì le casse sono già un pasticcio, si recupera al 4% finché ne mancano 60. Oltre 600 è l'orologio che sbaglia
  let grip = null;
  function onTempo() {
    const tr = Automix.trans, d = tr && tr.pact && !tr.far ? (tr.O.remote ? tr.I : tr.O) : null, now = ctx.currentTime;
    if (grip && (grip.tr !== tr || !d || now > tr.lockEnd)) { const g = grip; grip = null; if (g.d.playing && g.d.rateNow === g.set) g.d.setRate(g.base); }
    if (!d || d.remote || !d.playing || now < tr.tStart + 0.05 || now > tr.lockEnd || (tr.lock && d === tr.O)) return; // i brani dal vivo in uscita li tiene phaseLock
    if (!grip) grip = { tr, d, base: d.rateNow, set: d.rateNow, done: 0, t: now, e: [] };
    const g = grip; if (g.off) return; if (d.rateNow !== g.set) { g.off = true; return; } // il DJ lo sta spingendo a mano: comanda lui
    g.done += (now - g.t) * (g.set / g.base - 1) * 1000; g.t = now;
    const e = steady(tr.tStart) - tr.pact - g.done, off = Math.abs(e), top = off > 60 ? 0.04 : 0.02, push = off > 2 && off < 600 ? clamp(e / 800, -top, top) : 0, to = g.base * (1 + push); tr.err = e;
    if (Math.abs(to - g.set) > 1e-5) { d.setRate(to); g.set = d.rateNow; }
  }
  const NUMS = ['m', 'L', 'R', 'inBeat', 'land', 'rO', 'mult', 'oBpm', 'iBpm', 'diff', 'drop', 'keyS'], FLAGS = ['cont', 'ib', 'liked', 'share', 'flow', 'bed'];
  // il riassunto del vecchio e la sua parte del passaggio arrivano dalla rete: si prendono solo se sono della forma giusta. Con un socio che ha
  // la versione di prima mancano, e i due PC usano la divisione fissa
  const three = (a, lo, hi) => Array.isArray(a) && a.length === 3 && a.every((v) => typeof v === 'number' && Number.isFinite(v)) ? a.map((v) => clamp(v, lo, hi)) : null;
  function cleanProf(x, p) {
    if (!x || typeof x !== 'object' || !p.flow || p.L < 12 || p.L > 64) return null;
    const n = Math.floor(p.L / (p.L >= 32 ? 4 : 2)), rows = (a) => { const o = Array.isArray(a) && a.length === n ? a.map((e) => three(e, -120, 20)) : []; return o.every(Boolean) ? o : []; }, e = rows(x.e), b = three(x.b, -120, 20);
    return e.length && b ? { e, b, w: rows(x.w), v: Array.isArray(x.v) && x.v.length === p.L ? x.v.map((v) => num(v, 0, 1, 0)) : [] } : null;
  }
  function cleanMate(x, p) {
    if (!x || typeof x !== 'object' || !p.flow) return null; const k = three(x.k, 0, p.L), O = three(x.O, -14, 0), I = three(x.I, -14, 0);
    return k && O && I ? { k, O, I, half: num(x.half, 1, p.L, p.L / 2), c: x.c && typeof x.c === 'object' ? { c1: !!x.c.c1, c2: !!x.c.c2 } : null } : null;
  }
  // true = il socio è pronto a partire allo stesso istante, si può eseguire
  function ready(O, p, tPrep, now) {
    const left = tPrep - now; if (!both()) { lost(); return false; }
    if (left > 6) return false;
    const tS = startAt(O, p, tPrep);
    if (p.sent && Math.abs(tS - p.tsAt) > 0.008) { if (left < 0.3) return p.ok; p.sent = 0; p.ok = false; } // tempo toccato a mano: si rifà il conto
    if (!p.sent) {
      const o = { far: p.far ? 1 : 0, style: p.style, kind: p.kind, genre: p.genre, pace: p.pace }; for (const k of NUMS) o[k] = p[k]; for (const k of FLAGS) o[k] = p[k] ? 1 : 0; if (p.loopIn) o.loopIn = [p.loopIn.from, p.loopIn.len, p.loopIn.wraps];
      p.hand = p.far ? null : SetMemory.hand(); if (p.hand) o.hand = [p.hand.inn, p.hand.out, p.hand.bass, p.hand.n];
      p.tsAt = tS; p.t0 = p.t0 || now; p.sent = ++mixN; sent = { p, O, n: p.sent }; send('amMix', { n: p.sent, d: SIDE[Automix.cross.id], k: Automix.cross.k, at: (p.pact = steady(tS)), p: o, lv: Automix.heard(O, p.m - 32, p.m + 16), pr: Automix.profile(O, p) || undefined }); return false;
    }
    if (!p.ok) { if (now - p.t0 > 3 || left < 0.12) lost(); return false; }
    if (left < 2.5) { sent = null; return true; } return false;
  }
  function onMix(q) {
    const A = Automix, x = q.p, I = q.d === 'A' || q.d === 'B' ? decks[q.d] : null, O = A.lead; if (!A.on || !O || !O.remote || !O.a || !I || !I.a || !I.track || I.track.key !== q.k || !x || typeof x !== 'object' || !fxById(x.style)) return;
    if (A.trans) { if (!A.trans.mx || ctx.currentTime > A.trans.tStart - 0.05) return; undo(); }
    if (I.playing) return;
    const p = { style: x.style, kind: fxById(x.style).kind, genre: str(x.genre, 20), pace: str(x.pace, 20), far: x.far ? 'loop' : null, hook: null, loopIn: null, where: '', keyLabel: '', mode: 'smart', sel: 'auto' }; for (const k of NUMS) p[k] = num(x[k], -20000, 20000, 0); for (const k of FLAGS) p[k] = !!x[k];
    if (!(p.L >= 1 && p.L <= 128 && p.rO > 0.2 && p.rO < 5)) return;
    if (Array.isArray(x.loopIn)) p.loopIn = { from: num(x.loopIn[0], 0, 20000, 0), len: num(x.loopIn[1], 1, 64, 8), wraps: num(x.loopIn[2], 1, 64, 1) };
    p.hand = Array.isArray(x.hand) ? { inn: num(x.hand[0], 0, 1, null), out: num(x.hand[1], 0, 1, null), bass: num(x.hand[2], 0, 1, null), n: num(x.hand[3], 0, 1000, 0) } : null; p.oLv = num(q.lv, 0, 1, 0); p.prof = cleanProf(q.pr, p);
    const now = ctx.currentTime, tS = p.tS = now + (core().local(num(q.at, 0, 1e14, 0)) - steady(now)) / 1000; if (tS < now + 0.06 || tS > now + 60) return;
    A.plan = p; A.commit(O, I, p, Math.max(now, tS - 0.1)); A.trans.mx = q.n; A.trans.pact = steady(tS); { const f = A.trans.flow; send('amOk', { n: q.n, f: p.prof && f ? f : undefined }); } A.status();
  }
  function undo() { const tr = Automix.trans; if (!tr || !tr.mx || ctx.currentTime > tr.tStart) return; Automix.trans = null; tr.I.stop(); tr.I.loop = null; tr.I.ch.resetAuto(); tr.I.ch.autoGain.gain.setValueAtTime(0, ctx.currentTime); tr.I.pausedPos = tr.I.a ? Math.max(0, tr.I.posOfBeat(tr.I.a.mixIn)) : 0; }
  // il socio non risponde: il prossimo lo metto io
  function lost() { if (sent) { send('amStop', { n: sent.n }); sent = null; } Automix.cross = null; Automix.plan = null; count = 0; dead = performance.now(); toast(`${mate()} non risponde: continuo io`); const O = Automix.lead, keep = am; am = null; Automix.prepareNext(); setTimeout(() => { if (!am && Automix.lead === O) am = keep; }, 50); }
  function passed(O, I) { if (I.remote) { count = 0; if (!O.remote) last = O; } else { count = O.remote ? 1 : Math.max(1, count) + 1; last = I; mark(I); } sent = null; Automix.status(); }
  function mark(d) { const t = d.track; if (t && t._jid) { const j = t._jid; if (jobs().some((x) => x.j === j)) core().jamDo({ op: 'played', j }); } }
  // Automix acceso mentre sta già suonando quello del socio: ci si mette in fila, senza far partire altra musica
  function follow() {
    if (!both() || (am.lead !== 'A' && am.lead !== 'B') || !up) return false; const g = decks[SIDE[am.lead]]; if (!g.track) return false;
    Automix.on = true; Automix.oneShot = false; Automix.broken.clear(); Automix.ui(true); Automix.plan = Automix.cross = null; for (const id of ['A', 'B']) mixerSet(id, 'fader', 0.85); setXfader(0.5);
    bow(g); clearInterval(Automix.timer); Automix.timer = setInterval(() => Automix.tick(), 50); toast(`Sei in fila con ${mate()}: quando tocca a te entri a tempo`); Automix.status(); SetPath.sync(); return true;
  }
  // in onda c'è lui: quello che suona da me sfuma
  function bow(g) {
    for (const d of [decks.A, decks.B]) if (d.playing) { last = d; const t = d.track; d.ch.autoGain.gain.setTargetAtTime(0, ctx.currentTime, 0.6); setTimeout(() => { if (d.track === t && Automix.lead !== d) { d.stop(); d.ch.resetAuto(); } }, 2600); }
    Automix._gen = (Automix._gen || 0) + 1; Automix._loading = false; Automix.plan = Automix.cross = null; Automix.lead = g; count = 0;
  }
  // un giro di Automix mentre è in onda il socio
  function hold(O) {
    const now = performance.now(), A = Automix;
    if (!linked()) { A.status(`Il collegamento è caduto: aspetto che ${escapeHtml(mate())} torni.`); offAt = now; return; }
    if (am && !am.on) { if (!offAt) offAt = now; if (now - offAt > 1500) {
      offAt = 0; A.stop(); if (IDS.some((id) => decks[id].playing)) { toast(`${mate()} ha spento l'Automix`); return; }
      toast(`${mate()} non suona più: riparto io`); A.lead = null; A.start(); // ha ricaricato la pagina: senza di noi resterebbe il silenzio
    } return; } offAt = 0;
    if (am && am.lead && !am.tr) {
      const m = decks[SIDE[am.lead]];
      if (m.remote) { if (m !== O && m.track) A.lead = m; tension = 0; }
      else { if (!tension) tension = now; if (now - tension > 2500) { tension = 0; if (m.playing) { A.lead = last = m; count = 1; A.prepareNext(); } else if (core().role === 'host') { A.stop(); A.start(); } } return; } // ognuno crede che tocchi all'altro
    }
    A.status();
  }
  function watch() {
    const A = Automix, O = A.lead, now = performance.now();
    if (sent && !(A.on && A.plan === sent.p && O === sent.O && O.playing)) { if (!A.trans) send('amStop', { n: sent.n }); sent = null; }
    if (!A.on || A.oneShot || !O) return;
    // il socio ha spento l'Automix dopo che ci eravamo accordati: il mio brano non deve sfumare nel vuoto
    // (o ha ricaricato la pagina a switch in corso: il suo deck è vuoto)
    if (A.trans && A.trans.I.remote && linked() && am && !am.on && (ctx.currentTime < A.trans.tStart || A.trans.I.empty)) { const d = A.trans.O; A.trans = null; d.ch.resetAuto(d.playing); d.rateNow = d.rate; d.setRate(d.rate); A.prepareNext(); return; }
    if (airO !== O) { airO = O; airT = now; } if (!O.remote && O.playing && O.track._jid && !A.trans && now - airT > 3000) mark(O);
    // partiti tutti e due insieme: resta in onda chi ha aperto la jam
    if (!O.remote && !A.trans && both() && !am.tr && (am.lead === 'A' || am.lead === 'B') && decks[SIDE[am.lead]].playing) { if (!tension) tension = now; if (now - tension > 1200) { tension = 0; if (core().role === 'guest') { bow(decks[SIDE[am.lead]]); toast(`In onda c'è ${mate()}: il prossimo tocca a te`); A.status(); } } }
    else if (!O.remote) tension = 0;
  }
  // coda cambiata: ha la precedenza su quello che avevo scelto da solo, se c'è ancora tempo
  function queued() {
    AutomixUI.jam(); clearTimeout(qT); qT = setTimeout(() => {
      const A = Automix, O = A.lead, p = A.plan; if (!A.on || A.oneShot || A.trans || !O || O.remote || !O.a || !O.playing || !linked()) return;
      const f = jobs().find((x) => x.j !== O.track._jid && (own(x) || both())); if (!p) { if (!A._loading && f) A.prepareNext(); return; }
      if (item === 'hand' || p.sent || (f ? f.j : null) === item || (!f && !core().jam.some((x) => x.j === item && x.played) && core().jam.some((x) => x.j === item))) return;
      if (O.timeAtPos(O.posOfBeat(A.prepBeat(p))) - ctx.currentTime > 12) A.prepareNext();
    }, 500);
  }

  // ---------- messaggi e giro ----------
  function msg(ev, p) {
    if (ev === 'cmd') return void run(p); if (ev === 'ui') return gotUi(p); if (ev === 'wv') return gotWave(p);
    if (ev === 'ana') { const k = str(p.k, 400), a = unpack(p.a), x = wvIn.get(k), o = anas.get(k); if (a) { a.wave = x && x.w || o && o.wave || null; redo(k, a); } return; }
    if (ev === 'cov') { const k = str(p.k, 400); if (core().okPhoto(p.img)) { covers.set(k, p.img); if (covers.size > 60) covers.delete(covers.keys().next().value); const t = shelf.m.get(k); if (t) t.cover = p.img; for (const id of IDS) if (decks[id] && decks[id].k === k) decks[id].track.cover = p.img; } return; }
    if (ev === 'get') return void give(p); if (ev === 'soon') { const a = asks.get(p.k); if (a) { a.n = 0; a.at = performance.now(); } return; } if (ev === 'nofile') { const a = asks.get(p.k); if (a) a.no(new Error('Il socio non può mandare questo brano')); return; }
    if (ev === 'amReq') return void onReq(p); if (ev === 'amMix') return onMix(p); if (ev === 'amStop') { if (Automix.trans && Automix.trans.mx === p.n) undo(); return; }
    if (ev === 'amOk') { const q = Automix.plan; if (q && q.sent === p.n) { q.ok = true; q.mate = cleanMate(p.f, q); } return; }
    if (asked && asked.n === p.n) { if (ev === 'amNo') asked.no = true; if (ev === 'amReady' && (p.d === 'A' || p.d === 'B')) { asked.k = str(p.k, 400); asked.d = p.d; } }
  }
  // dal giro di b2b.js, 10 volte al secondo
  let beat = 0, endT = 0;
  const crossing = () => { const t = Automix.trans; return !!t && !!t.O.remote !== !!t.I.remote; };
  function tick(remote) {
    // il socio è caduto un attimo: i suoi deck restano dove sono finché ha il posto tenuto
    const on = linked(); if (on) { pal = core().partner; lostAt = 0; } else if (up && !lostAt) lostAt = performance.now();
    // jam chiusa a metà di uno switch in due: ognuno lo porta in fondo, poi continua solo chi è in onda. Chi ha chiuso non ha più il giro di b2b.js
    const last = up && !on && !core().away && crossing();
    show(on || last || (up && core().away && performance.now() - lostAt < 60000)); clearTimeout(endT); if (up || grip) onTempo(); if (!up) return;
    if (last) endT = setTimeout(() => tick(remote), 150); who(); if (!on) { letGo(); return watch(); }
    if (remote.am && remote.at !== amAt) { amAt = remote.at; const a = remote.am; am = { on: !!a.on, lead: SIDE[a.lead] ? a.lead : null, tr: !!a.tr, ctl: a.ctl !== false, ld: num(a.ld, 0, 2, 0) }; hands(Array.isArray(a.bk) ? a.bk : []); seeMix(a.mx); if (performance.now() - xfT > 500) { mxf = num(a.xf, 0, 1, 0.5); $('#xfaderJ').value = both2() ? mxf : xfVal; } if (any() && !am.ctl) { sel(false); toast(`${mate()} non lascia usare i suoi deck: torni ai tuoi`); } }
    for (const id of IDS) if (remote.at) { const d = decks[id], r = remote[SIDE[id]], t = Automix.trans; d.empty = !r; if (r || !t || (t.O !== d && t.I !== d)) d.apply(r); }
    if (++beat % 5 === 0) ahead();
    for (const d of [decks.A, decks.B]) {
      mirror(d); const t = d.track; if (!t || !d.a || d.loading) continue; const s = sentA[d.id] || (sentA[d.id] = {}), k = t.key;
      if (s.w !== d.a.wave && d.a.wave) { s.w = d.a.wave; s.a = null; sendWave(k, d.a.wave); sendCover(t, k); } if (s.a !== d.a) { s.a = d.a; send('ana', { k, a: pack(d.a) }); }
    }
    sendLib(); reach(); clock(); watch();
  }
  function draw() { if (up) for (const id of IDS) decks[id].draw(); }
  const set = (k, v) => { opt[k] = v; localStorage.mmJam = JSON.stringify(opt); if (k === 'share') { libSig = ''; libT = 0; side(); } };
  return {
    msg, tick, draw, mirrors() { if (linked()) { mirror(decks.A); mirror(decks.B); } }, onBulk, extra, cleanExtra, amInfo, decks: list, tracks, inShelf, side, sel, deck, label, far, touch, jog, xf: xfTo, xfNow, flip, put, place, owner, free, open, rateTo, pick, val, slide, side1: own2, get bank() { return both2(); }, get any() { return any(); }, get mate() { return mate(); }, get joined() { return joined(); }, byId: (n) => shelf.list.find((t) => t.id === n), pull, byKey, queued, opt, set,
    turn, plan, ready, lost, wait: hold, follow, passed, first, press: cmd,
    stopped() { if (sent) { send('amStop', { n: sent.n }); sent = null; } asked = null; count = 0; tension = offAt = 0; },
    waiting: () => { const I = SetPath.next && [decks.A, decks.B].find((d) => d.track === SetPath.next && !d.playing); return I ? AutomixUI.card(I.id, I.track, 'Pronto, tocca a te', 'next') : `<div class="am-msg">In onda c'è ${escapeHtml(mate())}. Quando tocca a te, il tuo brano entra a tempo.</div>`; },
    hand() { item = 'hand'; }, reset() { sentA = {}; sentUi = {}; sentCov.clear(); libSig = ''; libT = 0; },
    get on() { return up; }, get trans() { return up && mix && ctx.currentTime < mix.tEnd ? mix : null; }, get dead() { return dead; }, get shelf() { return shelf; }, get dbg() { return { am, count, last: last && last.id, item, sent, asked }; },
  };
})();
queueMicrotask(() => { if (window.__dj) window.__dj.Jam = Jam; });
