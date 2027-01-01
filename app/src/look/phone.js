// ======================= MixMafia suonata dal telefono (in orizzontale) =======================
// Inserito da build.js dentro app.js, prima di init(). Stessa app, stessi comandi e stesso motore: qui si dispongono per le dita.
// Android e iPhone: su iPhone mancano schermo intero, blocco dell'orientamento e Web MIDI, il resto è uguale.
// Si accende solo su telefono (schermo piccolo e tocco) oppure con ?telefono nell'indirizzo. Sul computer non cambia nulla.
// Tutto l'aspetto è in look/phone.css, sotto html.phone.
const Phone = {
  on: /[?&]telefono\b/.test(location.search) || (Math.min(screen.width, screen.height) < 760 && matchMedia('(pointer:coarse)').matches),
  view: 'mix', want: false, back: false, lock: null,
  ios: /iPhone|iPad|iPod/.test(navigator.userAgent), app: matchMedia('(display-mode:standalone)').matches || navigator.standalone === true,
  I: {
    menu: '<path class="m1" d="M5 7h14"/><path class="m2" d="M5 12h14"/><path class="m3" d="M5 17h14"/>',
    mix: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="2.6"/><path d="M12 6.4a5.6 5.6 0 0 1 5.6 5.6"/>',
    lib: '<path d="M4 6h10M4 11h10M4 16h6"/><path d="M15 18.5V9.5l5-1.2v8.4"/><circle cx="13.3" cy="18.4" r="1.8"/><circle cx="18.3" cy="16.7" r="1.8"/>',
    auto: '<path d="M12 4v16M18.9 8 5.1 16M18.9 16 5.1 8" stroke-width="3.4"/>',
    add: '<circle cx="12" cy="12" r="8.6"/><path d="M12 8v8M8 12h8"/>',
    rec: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="4" fill="currentColor"/>',
    acc: '<circle cx="12" cy="8.5" r="3.9"/><path d="M4.8 20c.7-3.7 3.5-5.8 7.2-5.8s6.5 2.1 7.2 5.8"/>',
    friends: '<circle cx="9" cy="8.5" r="3.6"/><path d="M2.6 19.5c.7-3.4 3.2-5.2 6.4-5.2s5.7 1.8 6.4 5.2"/><path d="M15.6 5.3a3.4 3.4 0 0 1 0 6.4M18 14.9c1.8.8 3 2.3 3.4 4.6"/>',
    full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'
  },
  svg(k) { return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${this.I[k]}</svg>`; },
  // prima di init(): il telefono ha meno memoria e meno core liberi
  early() {
    if (!this.on) return;
    document.documentElement.classList.add('phone'); document.documentElement.dataset.ph = 'mix';
    $('meta[name=viewport]').content = 'width=device-width,initial-scale=1,viewport-fit=cover,user-scalable=no';
    Analyzer.max = Math.min(Analyzer.max, this.ios ? 1 : 2); // Safari chiude le pagine che usano troppa memoria
    if (!this.ios) return;
    // la musica si sente anche con la levetta del silenzioso; dalla schermata Home si apre senza le barre di Safari
    try { navigator.audioSession.type = 'playback'; } catch (e) { }
    for (const [k, v] of [['apple-mobile-web-app-capable', 'yes'], ['apple-mobile-web-app-status-bar-style', 'black-translucent']]) { const m = document.createElement('meta'); m.name = k; m.content = v; document.head.append(m); }
    addEventListener('gesturestart', (e) => e.preventDefault()); // Safari ignora user-scalable
  },
  init() {
    if (!this.on) return;
    this.menu(); this.deck(decks.A); this.deck(decks.B); this.strip(); this.mixer(); this.automix(); this.taps(); this.start();
    const base = showTab; showTab = (n) => { base(n); this.go(n === 'automix' ? 'auto' : 'more'); };
    $('.app').append($('#hpBar'));
    addEventListener('contextmenu', (e) => { if (!e.target.closest('input[type=text],input[type=search]')) e.preventDefault(); });
    // dopo una telefonata o il blocco dello schermo il motore audio resta fermo: riparte tornando qui o al primo tocco
    document.addEventListener('visibilitychange', () => { this.awake(); if (!document.hidden && (decks.A.playing || decks.B.playing)) resumeAudio(); });
    document.addEventListener('touchend', resumeAudio, { capture: true, passive: true });
    document.addEventListener('fullscreenchange', () => this.fsChange());
    // la scelta dei file fa uscire dallo schermo intero: al primo tocco dopo si rientra
    for (const id of ['#fileInput', '#folderInput', '#rbInput']) $(id).addEventListener('click', () => { this.back = this.back || this.want; });
    addEventListener('pointerup', () => { if (this.back && !document.fullscreenElement) { this.back = false; this.full(); } }, true);
    const eb = $('#emptyFiles').closest('.empty,#empty') || $('#emptyFiles').parentNode.parentNode; eb.querySelector('b').textContent = 'Aggiungi la tua musica'; $('#emptyFolder').hidden = this.ios;
    this.go('mix', true);
  },
  // ---- menu a sinistra: chiuso è un tasto solo sulle onde, così i deck restano al centro; aperto ha tutte le funzioni ----
  menu() {
    const own = (s) => { const e = $(s); return e ? e.outerHTML : ''; }, tab = (t) => own(`.tabs [data-tab="${t}"] svg`), sec = (t) => own(`#settings [data-sec="${t}"] svg`), S = (k) => this.svg(k);
    // tre gruppi, dal più usato: dove vai, cosa accendi, il resto. Storico sta in Libreria; backup, account e aiuto in Impostazioni
    const G = [['go', [['mix', 'Suona', S('mix')], ['lib', 'Libreria', S('lib')], ['auto', 'Automix', S('auto')], ['friends', 'Amici', S('friends')]]],
      ['on', [['hp', 'Cuffia', Phones.ICON], ['quant', 'Quantize', own('#quantize svg')], ['rec', 'Registra', S('rec')]]],
      ['etc', [['suoni', 'Suoni', tab('suoni')], ['mashup', 'Brano', tab('mashup')], ['fx', 'Switch', tab('fx')], ['requests', 'Richieste', tab('requests')], ['connect', 'Collega', tab('connect')]]]];
    const b = this.btn = document.createElement('button'); b.id = 'phMenu'; b.innerHTML = this.svg('menu') + '<i></i>'; b.setAttribute('aria-controls', 'phNav'); b.onclick = () => this.open(!this.shown);
    const n = this.nav = document.createElement('nav'); n.id = 'phNav'; n.setAttribute('aria-label', 'Menu'); n.inert = true;
    n.innerHTML = `<div class="ph-top"></div>${G.map(([g, l]) => `<div class="ph-g ${g}">${l.map(([k, t, i]) => `<button data-v="${k}" title="${t}"><i>${i}</i><span>${t}</span></button>`).join('')}</div>`).join('')}`;
    const top = n.firstChild, m = $('.master'); m.title = 'Volume generale'; top.append(m);
    const small = (k, t, i) => { const f = document.createElement('button'); f.dataset.v = k; f.title = t; f.setAttribute('aria-label', t); f.innerHTML = i; top.append(f); };
    if (!this.app) small('full', 'Schermo intero', S('full')); small('soul', 'La tua DJ Soul', '<i class="ph-me"></i>'); small('set', 'Impostazioni', own('#settingsBtn svg'));
    n.onclick = (e) => { const x = e.target.closest('button[data-v]'); if (x) this.pick(x.dataset.v); };
    const veil = document.createElement('div'); veil.id = 'phVeil'; veil.onclick = () => this.open(false);
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.shown) this.open(false); });
    // a destra, di fronte al menu: un tocco solo tra deck e libreria, il passaggio che si fa più spesso
    const w = this.swap = document.createElement('button'); w.id = 'phSwap'; w.onclick = () => this.go(this.view === 'mix' ? 'lib' : 'mix');
    $('.app').append(b, w, veil, n); n.prepend(this.shut = b.cloneNode(true)); this.shut.id = 'phShut'; this.shut.onclick = () => this.open(false); this.open(false);
    setInterval(() => this.lamps(), 300);
  },
  open(v) {
    this.shown = v; document.documentElement.classList.toggle('ph-open', v); this.nav.inert = !v; if (v) this.lamps();
this.btn.title = 'Apri il menu'; this.btn.setAttribute('aria-label', 'Apri il menu'); this.btn.setAttribute('aria-expanded', v); this.shut.title = 'Chiudi il menu'; this.shut.setAttribute('aria-label', 'Chiudi il menu');
    // le voci entrano una dopo l'altra, dalla parte del menu
    if (v && !Motion.still) this.nav.querySelectorAll('.ph-g button').forEach((x, i) => x.animate([{ transform: 'translateX(-26px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 340, delay: 40 + i * 22, easing: Motion.OUT, fill: 'backwards' }));
  },
  // ciò che si accende e si spegne lascia il menu aperto, così si vede; il resto porta dove serve e lo chiude
  pick(k) {
    if (k === 'quant') { $('#quantize').click(); return this.lamps(); }
    if (k === 'rec') { $('#rec').click(); return this.lamps(); }
    this.open(false);
    if (k === 'mix' || k === 'lib' || k === 'friends') this.go(k); else if (k === 'auto') showTab('automix');
    else if (k === 'hp') { this.go('mix'); $('#hpBtn').click(); } else if (k === 'full') this.full(true); else if (k === 'set') $('#settingsBtn').click(); else if (k === 'soul') DjSoul.open();
    else { const b = $(`.tabs [data-tab="${k}"]`); if (b) b.click(); } // Richieste e Collega si preparano al clic sulla loro scheda
  },
  lamps() {
    const rec = $('#rec').classList.contains('on'), am = Automix.on, H = document.documentElement; H.classList.toggle('ph-rec', rec); H.classList.toggle('ph-am', am);
    if (!this.shown) return;
    const at = this.view === 'more' ? this.tab : this.view, Q = $('#quantize').classList.contains('on'), lit = { quant: Q, rec, hp: Phones.live };
    for (const x of this.nav.querySelectorAll('.ph-g button')) { const k = x.dataset.v; x.classList.toggle('on', k === at); if (k === at) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); if (k in lit) { x.classList.toggle('lit', !!lit[k]); x.setAttribute('aria-pressed', !!lit[k]); } }
    const l = $('#rec .lbl').textContent, t = rec ? l : 'Registra', c = this.nav.querySelector('[data-v=rec] span'); if (c.textContent !== t) c.textContent = t;
  },
  go(v, force) {
    if (v === 'more') { const b = $('.tabs button.on'); if (b) this.tab = b.dataset.tab; }
    if (v === this.view && !force) return; if (v !== 'mix' && Phones.box) Phones.close();
    this.view = v; document.documentElement.dataset.ph = v; Friends.show(v === 'friends');
    const to = v === 'mix' ? ['lib', 'Libreria'] : ['mix', 'Torna ai deck']; this.swap.innerHTML = this.svg(to[0]); this.swap.title = to[1]; this.swap.setAttribute('aria-label', to[1]);
    if (!force && !Motion.still) { this.swap.firstChild.animate([{ transform: 'scale(.4) rotate(-60deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: Motion.SPRING }); this.enter(v); }
    if (v === 'mix') requestAnimationFrame(() => { decks.A.renderOverview(); decks.B.renderOverview(); });
  },
  // i deck rientrano dai loro lati e il mixer sale; le altre viste salgono intere. Solo transform e opacity
  enter(v) {
    const go = (e, t) => e && e.animate([{ transform: t, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 360, easing: Motion.OUT });
    if (v === 'mix') { const [l, r] = this.mate ? ['C', 'D'] : ['A', 'B']; go(decks[l].el, 'translateX(-36px)'); go(decks[r].el, 'translateX(36px)'); go($('.mixer'), 'translateY(18px)'); } else go($('.bottom'), 'translateY(18px)');
  },
  // ---- deck: transport sempre a vista, sotto una riga sola che cambia (Cue, Loop, Effetti, Voce, Pitch) ----
  deck(d) {
    const el = d.el, q = (s) => el.querySelector(s), full = q('.full'), K = 'mmPhPg' + d.id;
    const P = [['cue', 'Cue', ['.hot', '.jumps']], ['loop', 'Loop', ['.loopcar', '.rollcar']], ['fx', 'Effetti', ['.fxcar', '.hbeat', '.hamt']], ['stem', 'Voce', ['.trio']], ['pitch', 'Pitch', ['.dmain > .pitch']]];
    const tabs = document.createElement('div'); tabs.className = 'ph-tabs'; tabs.setAttribute('role', 'tablist');
    const show = (k) => { el.dataset.pg = k; for (const b of tabs.children) { b.classList.toggle('on', b.dataset.p === k); b.setAttribute('aria-selected', b.dataset.p === k); } try { localStorage[K] = k; } catch (e) { } };
    tabs.innerHTML = P.map(([k, t]) => `<button role="tab" data-p="${k}">${t}</button>`).join(''); 
    // ritoccando Loop o Effetti già aperti esce l'elenco completo
    tabs.onclick = (e) => { const b = e.target.closest('button'), k = b && b.dataset.p; if (!b) return; if (k !== el.dataset.pg) return show(k); if (k === 'fx' || k === 'loop') FxPop.open(d, k === 'fx' ? 'fx' : 'roll'); };
    const pages = P.map(([k, , list]) => { const pg = document.createElement('div'); pg.className = 'ph-pg'; pg.dataset.p = k; pg.append(...list.map(q)); return pg; });
    full.append(tabs, ...pages); q('.row.cues').remove(); q('.row.hands').remove();
    let k = 'cue'; try { k = localStorage[K]; } catch (e) { } show(P.some((x) => x[0] === k) ? k : 'cue');
    // qui non c'è Maiusc+clic: gli hot cue si cancellano dalle regolazioni del deck
    const row = document.createElement('div'); row.innerHTML = `<span>Cancella cue</span><span class="seg mini">${[1, 2, 3, 4].map((i) => `<button data-hc="${i - 1}">${i}</button>`).join('')}</span>`;
    row.onclick = (e) => { const b = e.target.closest('[data-hc]'); if (b && d.hot[+b.dataset.hc] != null) { d.hotCue(+b.dataset.hc, true); toast('Hot cue ' + (+b.dataset.hc + 1) + ' cancellato'); } }; q('.dmore').append(row);
    // il disco sta al centro; i tasti che si suonano ai lati, quelli del deck B allo specchio, così cue e play stanno sotto i pollici
    const box = (c, ...n) => { const e = document.createElement('div'); e.className = c; e.append(...n); return e; }, info = box('ph-info', q('.title'), q('.artist'), q('.stats'));
    const L = box('ph-side out', q('.cue'), q('.play')), R = box('ph-side in', q('.sync'), q('.transport .hpb')), disc = q('.disc'), jog = box('ph-jog', ...(d.id === 'A' ? [L, disc, R] : [R, disc, L]));
    el.prepend(info, q('.overview'), jog); q('.dhead').hidden = true; q('.row.transport').hidden = true;
    // titolo = libreria. Deck vuoto: qui non si trascina, si tocca. Con la libreria vuota si apre subito la scelta dei file
    const free = () => !d.track && !d.buffer, pick = () => { this.go('lib'); if (!lib.tracks.length) $('#fileInput').click(); };
    q('.title').textContent = 'Scegli un brano'; q('.artist').textContent = 'Tocca il disco'; q('.title').onclick = q('.artist').onclick = pick;
    disc.addEventListener('click', (e) => { if (free()) { e.stopPropagation(); pick(); } }, true);
    this.free = this.free || {}; this.free[d.id] = () => el.classList.toggle('ph-free', free()); this.free[d.id]();
    // pitch: il dito sposta il valore da dov'è, tre volte più fine del cursore
    this.pitch(d);
  },
  pitch(d) {
    const q = (s) => d.el.querySelector(s); this.drag(q('.pitchSl'), q('.pitchSl'), (s, dx, dy, r) => { s.el.value = clamp(s.v + dx / r.width * 2 / 3, -1, 1); s.el.oninput(); }, () => q('.pitchSl').ondblclick());
  },
  // trascinamento relativo: toccare un cursore non lo fa mai saltare. Ogni dito ha il suo, quindi due mani insieme funzionano
  drag(zone, el, move, dbl) {
    let s = null, last = 0;
    zone.addEventListener('pointerdown', (e) => {
      if (s || e.button) return; e.preventDefault(); e.stopPropagation(); zone.setPointerCapture(e.pointerId);
      if (dbl && e.timeStamp - last < 280) { last = 0; dbl(); return; } last = e.timeStamp;
      s = { id: e.pointerId, x: e.clientX, y: e.clientY, el, v: +(el.dataset.v ?? el.value) }; zone.classList.add('held');
    }, true);
    zone.addEventListener('pointermove', (e) => { if (!s || e.pointerId !== s.id) return; e.stopPropagation(); if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 6) last = 0; move(s, e.clientX - s.x, e.clientY - s.y, el.getBoundingClientRect()); }, true);
    const up = (e) => { if (s && e.pointerId === s.id) { s = null; zone.classList.remove('held'); } };
    zone.addEventListener('pointerup', up); zone.addEventListener('pointercancel', up); zone.addEventListener('lostpointercapture', up);
    // il cursore del browser non deve ricevere lo stesso tocco
    zone.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  },
  mixer() {
    // una scritta sola per riga, al centro, che vale per la manopola di A e per quella di B
    const lab = document.createElement('div'); lab.className = 'ph-lab'; lab.setAttribute('aria-hidden', 'true'); lab.innerHTML = ['Gain', 'Hi', 'Mid', 'Low', 'Filter'].map((x) => `<span>${x}</span>`).join(''); $('.ch[data-ch=A]').after(lab);
    $('.ch[data-ch=A]').prepend($('.ch[data-ch=A] .fdc')); $('.ch[data-ch=B]').append($('.ch[data-ch=B] .fdc'));
    for (const ch of $$('.ch')) this.strip1(ch);
    const x = $('#xfader'); this.drag($('.xfade'), x, (s, dx, dy, r) => setXfader(clamp(s.v + dx / Math.max(60, r.width - 20), 0, 1)));
  },
  // fader e manopole di un canale; quelli dei deck del socio mandano il valore al suo PC (k._set, in jam.js)
  strip1(ch) {
      const id = ch.dataset.ch, f = ch.querySelector('.fader');
      this.drag(ch.querySelector('.fd'), f, (s, dx, dy, r) => { f.value = clamp(s.v - dy / Math.max(60, r.height - 16), 0, 1); f.oninput(); });
      for (const kw of ch.querySelectorAll('.kw')) {
        const k = kw.querySelector('.knob'), put = (v) => (k._set ? k._set(v) : mixerSet(id, k.dataset.k, v)), min = +k.dataset.min, max = +k.dataset.max;
        this.drag(kw, k, (s, dx, dy) => { const v = clamp(s.v - dy / 130 * (max - min), min, max); put(Math.abs(v) < 0.05 ? 0 : v); }, () => put(+k.dataset.def));
      }
  },
  // ---- B2B: i deck del socio sono una seconda coppia. La foto accanto alle onde dice di chi sono quelli che si aprono toccandola ----
  jam(on) {
    if (!this.mateBtn) {
      const b = this.mateBtn = document.createElement('button'); b.id = 'phMate'; b.onclick = () => this.pair(!this.mate); $('.app').append(b);
      for (const id of ['C', 'D']) this.guest(decks[id]);
      const x = $('#xfaderJ'); this.drag(x.parentNode, x, (s, dx, dy, r) => { x.value = clamp(s.v + dx / Math.max(60, r.width - 20), 0, 1); x.oninput(); });
      // mentre si guardano i suoi deck, in libreria i tasti A e B diventano C e D
      $('#libBody').addEventListener('click', (e) => {
        const x = this.mate && e.target.closest('[data-act=A],[data-act=B]'); if (!x) return; e.stopPropagation();
        const t = byId(x.closest('tr').dataset.id), d = decks[x.dataset.act === 'A' ? 'C' : 'D']; if (t) d.load(t).then((ok) => ok && toast(`«${t.title}» va sul deck ${d.id}`));
      }, true);
    }
    document.documentElement.classList.toggle('ph-jam', on); this.pair(false, true);
  },
  // C e D nascono come copia di A e B, già disposti: qui si riattaccano le dita
  guest(d) {
    const el = d.el, q = (s) => el.querySelector(s), tabs = q('.ph-tabs'), free = () => !d.track, lib = () => this.go('lib');
    tabs.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; el.dataset.pg = b.dataset.p; for (const x of tabs.children) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); } };
    q('.dmore').addEventListener('click', (e) => { const b = e.target.closest('[data-hc]'); if (b && d.hot && d.hot[+b.dataset.hc] != null) { d.hotCue(+b.dataset.hc, true); toast('Hot cue ' + (+b.dataset.hc + 1) + ' cancellato'); } });
    q('.title').onclick = q('.artist').onclick = lib; q('.disc').addEventListener('click', (e) => { if (free()) { e.stopPropagation(); lib(); } }, true);
    this.free[d.id] = () => el.classList.toggle('ph-free', free()); this.free[d.id](); this.pitch(d); this.strip1($(`.ch[data-ch=${d.id}]`));
  },
  pair(v, still) {
    this.mate = v; document.documentElement.classList.toggle('ph-mate', v); if (Jam.bank !== v) Jam.sel(v); if (Jam.bank !== v) return this.pair(Jam.bank, true); this.face(); // il socio può non volere
    if (this.view === 'mix' && !still && !Motion.still) this.enter('mix');
    requestAnimationFrame(() => { for (const d of Object.values(decks)) d.renderOverview(); });
  },
  face() {
    const b = this.mateBtn; if (!b) return; const a = $(this.mate ? '#deckA .jd-av' : '#deckC .jd-av'), h = a ? a.innerHTML : '', t = this.mate ? 'Torna ai tuoi deck' : 'Deck di ' + Jam.mate;
    if (b.title !== t) { b.title = t; b.setAttribute('aria-label', t); } if (b._h === h) return; b._h = h; b.innerHTML = h;
    if (!Motion.still && b.firstChild) b.firstChild.animate([{ transform: 'scale(.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: Motion.SPRING });
  },
  // elenco di effetti e roll: occupa il suo deck e basta, onde e mixer restano liberi
  list(el, d) {
    const r = d.el.getBoundingClientRect(); for (const k of ['left', 'top', 'width', 'height']) el.style[k] = r[k] + 'px';
    if (!Motion.still) el.animate([{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: Motion.OUT });
  },

  // ---- onde: nelle altre viste diventano una riga sola, con play e tempo che resta ----
  strip() {
    this.tag = {};
    for (const id of ['A', 'B']) {
      const b = document.createElement('button'), d = decks[id]; b.className = 'ph-tag'; b.dataset.d = id; b.innerHTML = `<i>${id}</i><span></span>`;
      b.onclick = () => { if (d.buffer) d.toggle(); }; $('#wave' + id).after(b); this.tag[id] = { b, t: b.lastChild };
    }
    $('#waves').append($('.mout'));
    setInterval(() => this.tick(), 250);
    // toccando le onde nelle altre viste si torna ai deck
    $('#waves').addEventListener('click', (e) => { if (this.view !== 'mix' && !e.target.closest('.ph-tag')) this.go('mix'); });
  },
  tick() {
    for (const k in this.free) this.free[k](); if (Jam.on) this.face();
    if (this.view === 'mix' || document.hidden) return;
    for (const id of ['A', 'B']) {
      const d = decks[id], g = this.tag[id], on = d.playing && !Hold.on, t = d.buffer ? '-' + fmtDur(Math.max(0, d.buffer.duration - d.pos)) : '';
      if (g.v !== t) { g.v = t; g.t.textContent = t; } if (g.on !== on) { g.on = on; g.b.classList.toggle('on', on); g.b.setAttribute('aria-label', (on ? 'Pausa deck ' : 'Play deck ') + id); }
    }
  },
  // Automix su due colonne: comandi a sinistra, coda a destra
  automix() {
    const T = $('#tab-automix'), l = document.createElement('div'), r = document.createElement('div'); l.className = 'ph-l'; r.className = 'ph-r';
    let into = l; for (const n of [...T.childNodes]) { if (n.classList && n.classList.contains('am-qh')) into = r; into.append(n); } T.append(l, r); $('#amMore').open = true; // qui la coda ha la sua colonna: le regolazioni restano aperte
  },
  // Con un dito già giù il browser non manda il "clic" del secondo: play sul deck B mentre si tiene il fader non partirebbe.
  // Qui il clic lo facciamo noi: subito al tocco per ciò che va a tempo, al rilascio per il resto.
  taps() {
    const NOW = '.play,.cue,.sync,.pad,.bj,.ph-tag', OWN = '.nudge,.fxcar .hsel,.rollcar .hsel', held = new Map();
    const fire = (b) => { b._tap = performance.now(); b.click(); };
    document.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return; const b = e.target.closest('.console button,#phSwap,.ph-tag'); if (!b || b.disabled || b.matches(OWN)) return;
      if (b.matches(NOW)) { resumeAudio(); fire(b); } else held.set(e.pointerId, b);
    });
    document.addEventListener('pointerup', (e) => {
      const b = held.get(e.pointerId); if (!b) return; held.delete(e.pointerId);
      const r = b.getBoundingClientRect(); if (e.clientX >= r.left - 8 && e.clientX <= r.right + 8 && e.clientY >= r.top - 8 && e.clientY <= r.bottom + 8) fire(b);
    });
    document.addEventListener('pointercancel', (e) => held.delete(e.pointerId));
    // il clic vero che il browser manda dopo è un doppione
    document.addEventListener('click', (e) => { if (!e.isTrusted || !e.detail) return; const b = e.target.closest('button'); if (b && b._tap && performance.now() - b._tap < 1200) { b._tap = 0; e.stopPropagation(); e.preventDefault(); } }, true);
  },
  // ---- schermo intero, orizzontale e sempre acceso ----
  async full(ask) {
    const R = document.documentElement;
    if (!R.requestFullscreen) { if (ask) toast('Tocca Condividi, poi Aggiungi alla schermata Home', 5000); return this.awake(); }
    this.want = true;
    try { if (!document.fullscreenElement && R.requestFullscreen) await R.requestFullscreen({ navigationUI: 'hide' }); } catch (e) { }
    try { if (screen.orientation && screen.orientation.lock) await screen.orientation.lock('landscape'); } catch (e) { }
    this.awake();
  },
  fsChange() { const on = !!document.fullscreenElement; document.documentElement.classList.toggle('ph-full', on); if (!on && !this.back) this.want = false; },
  async awake() {
    if (document.hidden || !navigator.wakeLock || (this.lock && !this.lock.released)) return;
    try { this.lock = await navigator.wakeLock.request('screen'); } catch (e) { }
  },
  start() {
    const ov = document.createElement('div'); ov.className = 'ph-start'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'MixMafia');
    ov.innerHTML = `<div class="ph-logo"><svg viewBox="62 204 388 104" aria-hidden="true"><defs><linearGradient id="phG" gradientUnits="userSpaceOnUse" x1="214" y1="214" x2="298" y2="298"><stop offset="0" stop-color="#3fa2ff"/><stop offset=".5" stop-color="#a78bfa"/><stop offset="1" stop-color="#ff7a3d"/></linearGradient></defs><path d="M82 302V210L130 256L178 210V302M334 302V210L382 256L430 210V302" fill="none" stroke="#fff" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/><path d="M256 214V298M292.4 235L219.6 277M292.4 277L219.6 235" stroke="url(#phG)" stroke-width="28" stroke-linecap="round"/></svg></div><h1>Suona dal telefono</h1><button class="primary">Inizia</button>${this.ios && !this.app ? '<p>A schermo intero: Condividi, poi Aggiungi alla schermata Home.</p>' : ''}<p>Per comandare il computer inquadra il QR nella sua scheda Collega.</p>`;
    ov.querySelector('button').onclick = () => { resumeAudio(); ov.remove(); this.full(); };
    const turn = document.createElement('div'); turn.className = 'ph-turn'; turn.innerHTML = '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="20" width="48" height="26" rx="5"/><path d="M49 30v6"/></svg><b>Gira il telefono</b>';
    document.body.append(ov, turn);
  }
};
Phone.early();
