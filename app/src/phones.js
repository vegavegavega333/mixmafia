// ======================= Cuffia: preascolto dei deck =======================
// Il deck si sente prima del fader (con gain, EQ, filtro e scratch), qualunque cosa senta il pubblico. Deck e master passano dallo
// stesso limitatore, così in cuffia restano allineati fra loro. Tre strade: un'altra uscita del computer, i canali 3-4 della
// console, un cavo a Y (casse a sinistra, cuffia a destra). outBus non cambia mai: la registrazione è sempre quella del master.
// In Automix il brano in attesa è fermo: col tasto acceso si sente solo in cuffia, dal punto in cui entrerà.
const Phones = {
  K: 'mmPhones', s: { mode: 'off', dev: '', devName: '', main: '', mainName: '', mix: 0.3, vol: 0.7 }, cue: { A: false, B: false },
  n: null, devs: [], live: false, why: '', want: null, layout: 'st', extra: [], el: null, elDev: '', pk: null, timer: null, box: null,
  ICON: '<svg class="hpi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 13.5V12a7.5 7.5 0 0 1 15 0v1.5"/><rect class="pl" x="3" y="13" width="4.6" height="7" rx="2" fill="currentColor"/><rect class="pr" x="16.4" y="13" width="4.6" height="7" rx="2" fill="currentColor"/></svg>',
  MAIN0: 'Quelle del computer',

  init() {
    try {
      const v = JSON.parse(localStorage.getItem(this.K) || '{}');
      for (const k of ['mode', 'dev', 'devName', 'main', 'mainName']) if (typeof v[k] === 'string') this.s[k] = v[k];
      for (const k of ['mix', 'vol']) if (v[k] >= 0 && v[k] <= 1) this.s[k] = +v[k];
    } catch (e) { }
    if (!['off', 'dev', 'ch34', 'split'].includes(this.s.mode)) this.s.mode = 'off';
    const c = audio(), G = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
    const n = this.n = { A: G(0), B: G(0), cue: G(1), mas: G(0), lim: c.createDynamicsCompressor(), out: G(0) };
    n.lim.threshold.value = -4; n.lim.knee.value = 0; n.lim.ratio.value = 20; n.lim.attack.value = 0.002; n.lim.release.value = 0.12;
    for (const id of ['A', 'B']) { decks[id].ch.pfl.connect(n[id]); n[id].connect(n.cue); }
    master.connect(n.mas); n.cue.connect(n.lim); n.mas.connect(n.lim); n.lim.connect(n.out);
    for (const b of $$('.hpb')) b.innerHTML = this.ICON;
    $('#hpBtn').innerHTML = this.ICON;
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-pfl]'); if (b) this.toggle(b.dataset.pfl); });
    $('#hpBtn').onclick = () => this.box ? this.close() : this.open();
    const md = navigator.mediaDevices; if (md && md.addEventListener) md.addEventListener('devicechange', () => this.find().then(() => this.route()));
    this.levels(); this.find().then(() => this.route());
  },
  save() { try { localStorage.setItem(this.K, JSON.stringify(this.s)); } catch (e) { } },

  // ---------- cosa si sente ----------
  toggle(id, v) {
    const on = v == null ? !this.cue[id] : v;
    if (on && !this.live) { this.want = id; this.open(); return; } // prima serve un'uscita: appena la scegli il deck si accende
    this.cue[id] = on; this.levels();
  },
  levels() {
    const n = this.n, t = ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.012), a = Math.cos(this.s.mix * Math.PI / 2), m = Math.sin(this.s.mix * Math.PI / 2);
    for (const id of ['A', 'B']) set(n[id].gain, this.cue[id] ? 1 : 0);
    set(n.cue.gain, a); set(n.mas.gain, m); set(n.out.gain, this.live ? this.s.vol * this.s.vol : 0);
    const any = this.cue.A || this.cue.B; clearInterval(this.timer); this.timer = any ? setInterval(() => this.peek(), 120) : null; this.peek(); this.paint();
  },
  // Automix: il brano che aspetta sul deck libero, solo in cuffia. Il deck non si muove; appena parte davvero si sente lui
  peek() {
    const O = Automix.on && !Automix.trans && !Hold.on ? Automix.lead : null, d = O && O.other;
    const ok = d && this.live && this.cue[d.id] && !d.playing && !d.loading && d.buffer && d.track && O.playing;
    if (this.pk && (!ok || this.pk.t !== d.track)) { const { s, g } = this.pk; this.pk = null; g.gain.setTargetAtTime(0, ctx.currentTime, 0.02); try { s.stop(ctx.currentTime + 0.15); } catch (e) { } }
    if (!ok || this.pk) return;
    const p = Automix.plan, at = p && d.a ? Math.max(0, d.posOfBeat(p.inBeat)) : d.pausedPos, c = ctx;
    // i brani già separati hanno la voce sui canali 3-4: qui serve solo il brano intero (1-2)
    const s = c.createBufferSource(), w = c.createGain(), sp = c.createChannelSplitter(4), mg = c.createChannelMerger(2), g = c.createGain();
    w.channelCount = 4; w.channelCountMode = 'explicit'; w.channelInterpretation = 'discrete'; s.buffer = d.buffer; g.gain.value = 0; g.gain.setTargetAtTime(d.ch.input.gain.value, c.currentTime, 0.02);
    s.connect(w); w.connect(sp); sp.connect(mg, 0, 0); sp.connect(mg, 1, 1); mg.connect(g); g.connect(this.n.cue);
    s.start(0, Math.min(at, d.buffer.duration - 0.1)); s.onended = () => g.disconnect(); this.pk = { s, g, t: d.track, at };
  },

  // ---------- uscite ----------
  // i nomi delle uscite il browser li dà solo dopo il permesso audio: si chiede quando servono e il microfono si chiude subito
  async find(ask) {
    const md = navigator.mediaDevices; if (!md || !md.enumerateDevices) return ask ? 'none' : '';
    let r = '';
    if (ask) try { (await md.getUserMedia({ audio: true })).getTracks().forEach((t) => t.stop()); } catch (e) { r = e && e.name === 'NotFoundError' ? 'nomic' : 'denied'; }
    try { this.devs = (await md.enumerateDevices()).filter((d) => d.kind === 'audiooutput' && d.deviceId); } catch (e) { }
    return r;
  },
  outs() { return this.devs.filter((d) => d.deviceId !== 'default' && d.deviceId !== 'communications'); },
  // l'uscita salvata, anche se il browser le ha cambiato codice
  pick(id, name) { const o = this.outs(); return id ? o.find((d) => d.deviceId === id) || (name && o.find((d) => d.label === name)) || null : null; },
  // l'uscita vera dietro "quella del computer"
  sys() { const f = this.devs.find((d) => d.deviceId === 'default'), o = this.outs(), g = f && o.filter((d) => d.groupId && d.groupId === f.groupId); return f && (o.find((d) => d.label && f.label.endsWith(d.label)) || (g.length === 1 && g[0])) || null; },
  mainDev() { return this.pick(this.s.main, this.s.mainName) || this.sys(); },
  route() { return this._r = (this._r || Promise.resolve()).then(() => this.wire()).catch((e) => console.warn('Cuffia:', e)); },
  // cambiando uscita il browser ferma il motore per qualche millesimo: si aspetta che riparta, perché un secondo cambio in quel momento lo lascerebbe fermo
  async sink(id) {
    const run = ctx.state === 'running'; try { await ctx.setSinkId(id); } finally {
      for (let i = 0; run && ctx.state !== 'running' && i < 40; i++) await new Promise((r) => setTimeout(r, 5));
      if (run && ctx.state !== 'running' && !Hold.on) ctx.resume();
    }
  },
  async wire() {
    const c = ctx, n = this.n, D = c.destination, s = this.s; let why = '';
    // casse: se l'uscita scelta non c'è più la musica passa subito su quella del computer, e torna quando la ricolleghi
    if (c.setSinkId) { const m = this.pick(s.main, s.mainName), id = m ? m.deviceId : ''; if ((c.sinkId || '') !== id) try { await this.sink(id); } catch (e) { why = 'main'; try { if (c.sinkId) await this.sink(''); } catch (x) { } } }
    let dev = null;
    if (s.mode === 'dev') {
      dev = this.pick(s.dev, s.devName); const m = this.mainDev();
      if (!dev) why = 'gone'; else if (m && m.deviceId === dev.deviceId) { why = 'same'; dev = null; } // mai il preascolto nelle casse del pubblico
    }
    if (s.mode === 'ch34' && D.maxChannelCount < 4) why = 'two';
    // l'uscita master si ricollega solo se cambia davvero il giro dei canali
    const lay = s.mode === 'ch34' && why !== 'two' ? 'ch34' : s.mode === 'split' ? 'split' : 'st';
    if (lay !== this.layout) {
      try { outBus.disconnect(this.direct || D); } catch (e) { } try { n.out.disconnect(); } catch (e) { }
      for (const x of this.extra) x.disconnect(); this.extra = []; this.direct = null; this.drop();
      const wide = lay === 'ch34'; try { D.channelCount = wide ? 4 : Math.min(2, D.maxChannelCount || 2); D.channelInterpretation = wide ? 'discrete' : 'speakers'; } catch (e) { }
      if (lay === 'ch34') {
        const m = c.createChannelMerger(4), a = c.createChannelSplitter(2), b = c.createChannelSplitter(2);
        a.connect(m, 0, 0); a.connect(m, 1, 1); b.connect(m, 0, 2); b.connect(m, 1, 3); m.connect(D); outBus.connect(a); n.out.connect(b); this.direct = a; this.extra = [a, b, m];
      } else if (lay === 'split') {
        const mono = () => { const g = c.createGain(); g.channelCount = 1; g.channelCountMode = 'explicit'; return g; }, a = mono(), b = mono(), m = c.createChannelMerger(2);
        a.connect(m, 0, 0); b.connect(m, 0, 1); m.connect(D); outBus.connect(a); n.out.connect(b); this.direct = a; this.extra = [a, b, m];
      } else outBus.connect(D);
      this.layout = lay;
    }
    if (dev && this.elDev !== dev.deviceId) {
      this.drop(); const st = c.createMediaStreamDestination(), el = new Audio(); el.srcObject = st.stream;
      try { if (!el.setSinkId) throw new Error('setSinkId'); await el.setSinkId(dev.deviceId); n.out.connect(st); this.el = el; this.st = st; this.elDev = dev.deviceId; } catch (e) { why = 'fail'; dev = null; }
    }
    if (!dev) this.drop();
    if (this.el && this.el.paused) { const el = this.el; el.play().catch(() => document.addEventListener('pointerdown', () => { if (this.el === el) el.play().catch(() => { }); }, { once: true })); }
    const was = this.live; this.why = why; this.live = s.mode !== 'off' && (lay !== 'st' || !!this.el);
    if (was && !this.live && s.mode !== 'off') toast(why === 'same' ? 'Cuffia spenta: ora è la stessa uscita delle casse' : 'Cuffia scollegata', 4000);
    if (this.live && this.want) { this.cue[this.want] = true; this.want = null; }
    if (s.mode === 'off') this.cue.A = this.cue.B = false;
    this.levels();
  },
  drop() { if (!this.el) return; this.el.pause(); this.el.srcObject = null; try { this.n.out.disconnect(this.st); } catch (e) { } this.el = this.st = null; this.elDev = ''; },
  // un colpetto, per capire da dove esce
  test(ph) {
    resumeAudio(); const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + 0.05; o.frequency.value = ph ? 880 : 440;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g); g.connect(ph ? this.n.out : this.direct || ctx.destination); o.start(t); o.stop(t + 0.6); o.onended = () => g.disconnect(); // non passa dalla registrazione
  },
  // scelta dal menu: 'off', 'ch34', 'split', 'find' oppure 'd:' + uscita
  async choose(v) {
    const s = this.s, S = this.set || (this.set = {});
    if (v === 'find') {
      const r = await this.find(true); this.paint();
      if (!this.outs().length) { S.note = r === 'denied' ? 'Consenti il microfono per vedere le uscite. Non registro niente.' : 'Il browser non mostra altre uscite. Usa il cavo a Y o l\'app per Windows.'; return this.paint(); }
      S.note = ''; await this.route(); return this.menuOut();
    }
    S.note = '';
    if (v.startsWith('d:')) { const d = this.outs().find((x) => 'd:' + x.deviceId === v); if (!d) return; s.mode = 'dev'; s.dev = d.deviceId; s.devName = d.label; } else s.mode = v;
    if (v === 'off') this.want = null;
    this.save(); await this.route();
  },
  async chooseMain(v) { const d = this.outs().find((x) => x.deviceId === v); this.s.main = d ? v : ''; this.s.mainName = d ? d.label : ''; this.save(); await this.route(); },

  // ---------- riquadro ----------
  html() {
    const vol = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/>';
    const row = (k, name) => `<div class="hp-row"><span>${name}</span><button class="hp-out" data-hp="${k}" aria-haspopup="listbox" aria-expanded="false"><b></b>${AutomixUI.svg('M7 10l5 5 5-5')}</button><button class="qb" data-hp="t${k}" title="Prova: ${name.toLowerCase()}" aria-label="Prova: ${name.toLowerCase()}">${AutomixUI.svg('M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z')}</button></div>`;
    return `<div class="hp-mix"><svg class="hp-arc" viewBox="0 0 280 128" aria-hidden="true">
        <defs><linearGradient id="hpD" gradientUnits="userSpaceOnUse" x1="44" x2="200"><stop class="pc" offset="0"/><stop class="pc" offset="1" stop-opacity="0"/></linearGradient><linearGradient id="hpM" gradientUnits="userSpaceOnUse" x1="80" x2="236"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>
        <path class="bg" d="M44 100a96 96 0 0 1 192 0"/><path class="dk" d="M44 100a96 96 0 0 1 192 0" stroke="url(#hpD)"/><path class="ms" d="M44 100a96 96 0 0 1 192 0" stroke="url(#hpM)"/>
        <g class="cup l"><rect x="29" y="82" width="30" height="44" rx="12"/><rect class="lit" x="29" y="82" width="30" height="44" rx="12"/></g><g class="cup r"><rect x="221" y="82" width="30" height="44" rx="12"/><rect class="lit" x="221" y="82" width="30" height="44" rx="12"/></g>
        <g class="kn"><circle cx="44" cy="100" r="11"/></g><rect class="hit" width="280" height="128"/></svg>
      <input type="range" data-hp="mix" min="0" max="1" step="0.01" aria-label="In cuffia: dal deck al master">
      <div class="hp-src" role="group" aria-label="Deck in cuffia"><button data-pfl="A">A</button><button data-pfl="B">B</button></div><span class="hp-mas">Master</span></div>
      <label class="hp-vol" title="Volume della cuffia">${vol}</svg><input type="range" data-hp="vol" min="0" max="1" step="0.01" aria-label="Volume della cuffia">${vol}<path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18.5 6.5a8 8 0 0 1 0 11"/></svg></label>
      ${row('out', 'Cuffia')}${ctx.setSinkId ? row('main', 'Casse') : ''}<p class="hp-note" role="status"></p>`;
  },
  open() {
    if (this.box) return this.paint();
    const btn = $('#hpBtn'), m = this.box = document.createElement('div'); m.className = 'hp-box'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Cuffia'); m.innerHTML = this.html(); document.body.append(m);
    const r = btn.getBoundingClientRect(), w = m.offsetWidth, x = clamp(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8);
    m.style.left = x + 'px'; m.style.top = r.bottom + 8 + 'px'; m.style.transformOrigin = r.left + r.width / 2 - x + 'px 0'; btn.setAttribute('aria-expanded', 'true');
    const arc = m.querySelector('.hp-arc'), hit = arc.querySelector('.hit'), inp = m.querySelector('[data-hp=mix]');
    const drag = (e) => { const b = arc.getBoundingClientRect(), k = 280 / b.width, dx = (e.clientX - b.left) * k - 140, dy = 100 - (e.clientY - b.top) * k; let v = 1 - Math.atan2(Math.max(dy, 0), dx) / Math.PI; for (const z of [0, 0.5, 1]) if (Math.abs(v - z) < 0.025) v = z; this.mix(v); };
    hit.onpointerdown = (e) => { hit.setPointerCapture(e.pointerId); arc.classList.add('drag'); inp.focus({ preventScroll: true }); drag(e); e.preventDefault(); };
    hit.onpointermove = (e) => { if (hit.hasPointerCapture(e.pointerId)) drag(e); }; hit.onpointerup = hit.onpointercancel = () => arc.classList.remove('drag');
    hit.ondblclick = () => this.mix(0.3); inp.oninput = () => this.mix(+inp.value);
    m.querySelector('[data-hp=vol]').oninput = (e) => { this.s.vol = +e.target.value; this.levels(); this.save(); };
    m.addEventListener('click', (e) => { const b = e.target.closest('button[data-hp]'), k = b && b.dataset.hp; if (k === 'out') this.menuOut(); else if (k === 'main') this.menuMain(); else if (k) this.test(k === 'tout'); });
    this._out = (e) => { if (!m.contains(e.target) && !btn.contains(e.target) && !e.target.closest('.am-menu,[data-pfl]')) this.close(); };
    this._key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.close(); btn.focus({ preventScroll: true }); } }; this._rs = () => this.close();
    addEventListener('pointerdown', this._out, true); m.addEventListener('keydown', this._key); addEventListener('resize', this._rs);
    this.paint();
  },
  close() {
    const m = this.box; if (!m) return; this.box = null; this.want = null; if (this.set) this.set.note = '';
    removeEventListener('pointerdown', this._out, true); removeEventListener('resize', this._rs); $('#hpBtn').setAttribute('aria-expanded', 'false'); m.classList.add('bye'); setTimeout(() => m.remove(), 150);
  },
  mix(v) { this.s.mix = Math.round(clamp(v, 0, 1) * 100) / 100; this.levels(); this.save(); },
  // manopole della console: si muovono anche col riquadro chiuso
  knob(k, v) { v = Math.round(clamp(v, 0, 1) * 100) / 100; if (v === this.s[k]) return; this.s[k] = v; this.levels(); this.save(); },
  menuOut() {
    if (!this.box) return; const a = this.box.querySelector('[data-hp=out]'), s = this.s, m = this.mainDev(), o = this.outs();
    const list = [['off', 'Nessuna'], ...o.filter((d) => !m || d.deviceId !== m.deviceId).map((d) => ['d:' + d.deviceId, d.label || 'Uscita senza nome'])];
    if (!o.length) list.push(['find', 'Un\'altra uscita del computer…']);
    if (ctx.destination.maxChannelCount >= 4) list.push(['ch34', 'Canali 3 e 4 della console']);
    list.push(['split', 'Cavo a Y']);
    const d = this.pick(s.dev, s.devName); AutomixUI.pop(a, 'Uscita della cuffia', list, s.mode === 'dev' ? d ? 'd:' + d.deviceId : '' : s.mode, (v) => this.choose(v));
  },
  async menuMain() {
    if (!this.outs().length) { await this.choose('find'); if (!this.outs().length || !this.box) return; if (AutomixUI.close) AutomixUI.close(); }
    const a = this.box.querySelector('[data-hp=main]'), m = this.pick(this.s.main, this.s.mainName);
    AutomixUI.pop(a, 'Uscita delle casse', [['', this.MAIN0], ...this.outs().map((d) => [d.deviceId, d.label || 'Uscita senza nome'])], m ? m.deviceId : '', (v) => this.chooseMain(v));
  },
  NOTE: { gone: 'Cuffia scollegata. Riprende da sola quando la ricolleghi.', same: 'Casse e cuffia sono la stessa uscita: cambiane una, o il pubblico sente tutto.', two: 'Questa scheda audio ha solo due canali.', fail: 'Non riesco a usare questa uscita. Provane un\'altra.', main: 'Uscita delle casse non disponibile: uso quella del computer.' },
  paint() {
    const { A, B } = this.cue, c = A && B ? 'ab' : A ? 'a' : B ? 'b' : '';
    for (const b of $$('[data-pfl]')) { const on = this.cue[b.dataset.pfl]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    const h = $('#hpBtn'); h.classList.toggle('on', this.live); h.dataset.c = c;
    const m = this.box; if (!m) return; const s = this.s, q = (x) => m.querySelector(x);
    m.dataset.c = c; m.classList.toggle('off', !this.live);
    const o = q('.hp-arc').style; o.setProperty('--r', s.mix * 180 + 'deg'); o.setProperty('--d', c ? Math.cos(s.mix * Math.PI / 2).toFixed(3) : 0); o.setProperty('--m', Math.sin(s.mix * Math.PI / 2).toFixed(3));
    const ix = q('[data-hp=mix]'); ix.value = s.mix; ix.setAttribute('aria-valuetext', s.mix < 0.03 ? 'Solo il deck' : s.mix > 0.97 ? 'Solo il master' : Math.round(s.mix * 100) + '% master'); q('[data-hp=vol]').value = s.vol;
    const d = this.pick(s.dev, s.devName), name = { off: 'Scegli dove è collegata', ch34: 'Canali 3 e 4 della console', split: 'Cavo a Y', dev: d ? d.label : s.devName || 'Uscita scollegata' }[s.mode];
    const out = q('[data-hp=out]'); out.querySelector('b').textContent = name; out.title = name; out.classList.toggle('ask', !this.live); q('[data-hp=tout]').disabled = !this.live;
    const mb = q('[data-hp=main] b'); if (mb) { const x = this.pick(s.main, s.mainName); mb.textContent = x ? x.label : this.MAIN0; mb.parentNode.title = mb.textContent; }
    const nt = q('.hp-note'), t = (this.set && this.set.note) || this.NOTE[this.why] || (s.mode === 'split' ? 'Casse sul canale sinistro, cuffia sul destro.' : ''); if (nt.textContent !== t) nt.textContent = t; nt.hidden = !t;
  }
};
