// ======================= Cuffia: preascolto dei deck =======================
// Il deck si sente prima del fader (con gain, EQ, filtro e scratch), qualunque cosa senta il pubblico. Deck e master passano dallo
// stesso limitatore, così in cuffia restano allineati fra loro. Le strade: il jack della console
// (casse e cuffia insieme sulla sua scheda), un'altra uscita del computer, i canali 3-4, un cavo a Y (casse a sinistra, cuffia a destra). outBus non cambia mai: la registrazione è sempre quella del master.
// In Automix il brano in attesa è fermo: col tasto acceso si sente solo in cuffia, dal punto in cui entrerà.
const Phones = {
  K: 'mmPhones', s: { mode: 'off', dev: '', devName: '', main: '', mainName: '', mix: 0.3, vol: 0.7, card: '', pair: 2, soft: false, seen: false }, cue: { A: false, B: false },
  n: null, devs: [], live: false, why: '', want: null, layout: 'st', extra: [], auto: false, el: null, elDev: '', pk: null, timer: null, box: null,
  ICON: '<svg class="hpi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 13.5V12a7.5 7.5 0 0 1 15 0v1.5"/><rect class="pl" x="3" y="13" width="4.6" height="7" rx="2" fill="currentColor"/><rect class="pr" x="16.4" y="13" width="4.6" height="7" rx="2" fill="currentColor"/></svg>',

  init() {
    try {
      const v = JSON.parse(localStorage.getItem(this.K) || '{}');
      for (const k of ['mode', 'dev', 'devName', 'main', 'mainName', 'card']) if (typeof v[k] === 'string') this.s[k] = v[k];
      for (const k of ['mix', 'vol']) if (v[k] >= 0 && v[k] <= 1) this.s[k] = +v[k];
      for (const k of ['soft', 'seen', 'asked']) this.s[k] = v[k] === true; if ([4, 6].includes(v.pair)) this.s.pair = v.pair;
    } catch (e) { }
    if (!['off', 'con', 'dev', 'ch34', 'split'].includes(this.s.mode)) this.s.mode = 'off';
    const c = audio(), G = (v) => { const g = c.createGain(); g.gain.value = v; return g; };
    const n = this.n = { A: G(0), B: G(0), cue: G(1), mas: G(0), lim: c.createDynamicsCompressor(), out: G(0) };
    n.lim.threshold.value = -4; n.lim.knee.value = 0; n.lim.ratio.value = 20; n.lim.attack.value = 0.002; n.lim.release.value = 0.12;
    for (const id of ['A', 'B']) { decks[id].ch.pfl.connect(n[id]); n[id].connect(n.cue); }
    master.connect(n.mas); n.cue.connect(n.lim); n.mas.connect(n.lim); n.lim.connect(n.out);
    for (const b of $$('.hpb')) b.innerHTML = this.ICON;
    $('#hpBtn').innerHTML = this.ICON;
    document.addEventListener('click', (e) => { const b = e.target.closest('[data-pfl]'); if (b) this.toggle(b.dataset.pfl, null, b); });
    $('#hpBtn').onclick = () => this.box ? this.close() : this.open();
    const md = navigator.mediaDevices; if (md && md.addEventListener) md.addEventListener('devicechange', () => { this.tried = false; this.find().then(() => this.route()).then(() => { again(0); AudioOut.meet(); }); });
    this.levels(); this.find().then(() => this.route());
  },
  save() { try { localStorage.setItem(this.K, JSON.stringify(this.s)); } catch (e) { } },

  // ---------- cosa si sente ----------
  // accendendo un deck i comandi si aprono da soli nella barra in alto, e con l'ultimo spento si richiudono (se non li hai aperti tu)
  // con = tasto premuto sulla console: la prima volta cuffia e casse passano al suo jack, poi vale quello che scegli dal menu
  toggle(id, v, from, con) {
    if (this._con) { const w = new Set(this.want || ''); if (v == null ? !w.has(id) : v) w.add(id); else w.delete(id); this.want = [...w].join('') || null; return; } // mentre cambia uscita i tasti premuti si ricordano tutti
    const on = v == null ? !this.cue[id] : v, again = !this.tried || performance.now() - this.tried > 4000;
    // dalla console, se la sua uscita non era pronta (scheda ancora spenta, Windows appena regolato) ogni pressione riprova
    if (on && ctx.setSinkId && this.card() && (con && !this.live ? again && (this.s.mode === 'con' || !this.s.seen) : (!this.live || con) && !this.s.seen && !this.tried && this.s.mode !== 'con')) { this.console(id).then((ok) => { if (!ok) this.toggle(id, true, from); }); return; }
    if (on && !this.live) { this.want = id; this.open(true); if (!AutomixUI.close) this.menuOut(); return; } // prima serve un'uscita: appena la scegli il deck si accende
    this.cue[id] = on; if (on) this.open(true); this.levels();
    if (on && from) this.spark(id, from); if (!this.cue.A && !this.cue.B && this.auto) this.close();
  },
  levels() {
    const n = this.n, t = ctx.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.012), hw = this.hw(), a = hw ? 1 : Math.cos(this.s.mix * Math.PI / 2), m = hw ? 0 : Math.sin(this.s.mix * Math.PI / 2);
    for (const id of ['A', 'B']) set(n[id].gain, this.cue[id] ? 1 : 0);
    set(n.cue.gain, a); set(n.mas.gain, m); set(n.out.gain, !this.live ? 0 : hw ? 1 : this.s.vol * this.s.vol);
    const any = this.cue.A || this.cue.B; clearInterval(this.timer); this.timer = any ? setInterval(() => this.peek(), 120) : null; this.peek(); this.paint();
  },
  // Automix: il brano che aspetta sul deck libero, solo in cuffia. Il deck non si muove; appena parte davvero si sente lui
  peek() {
    const O = Automix.on && !Automix.trans && !Hold.on ? Automix.lead : null, d = O && !O.remote && O.other;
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
  // ---------- jack della console ----------
  // la console collegata via MIDI ha anche una scheda audio: la si trova dal nome
  card() {
    let g = null; for (const i of Midi.inputs.values()) { const k = i.preset && i.preset.audio || driverFor(i.name); if (k) return k; g = g || { name: Midi.port(i.name).replace(/^MIDI\d+\s*\((.*)\)$/i, '$1').replace(/^\d+- /, '') }; }
    return g && g.name.length > 3 ? g : null;
  },
  cardOf(name) { const p = MIDI_PRESETS.find((x) => x.audio && x.audio.name === name); return p ? p.audio : DRIVERS.find((x) => x.name === name) || { name }; },
  // Windows può mostrarla come una scheda a più canali o come più uscite a due canali: main = casse, cue = uscita della cuffia se è separata
  plan(c = this.cardOf(this.s.card)) {
    if (!c.name) return null; const N = (t) => t.toLowerCase().replace(/[^a-z0-9]/g, ''), o = this.outs().filter((d) => d.label && (c.re ? c.re.test(d.label) : N(d.label).includes(N(c.name)))); if (!o.length) return null;
    const cue = o.length > 1 && o.find((d) => /(^|\D)3\s*[-/|&+]\s*4(\D|$)|head|phone|cuff|\bcue\b/i.test(d.label)) || null, r = o.filter((d) => d !== cue);
    return { main: r.find((d) => /(^|\D)1\s*[-/|&+]\s*2(\D|$)|main|master/i.test(d.label)) || r[0], cue, alt: r[1] || null };
  },
  // la console mescola da sola deck e master con le sue manopole: qui le si manda soltanto il deck, a volume pieno
  hw() { return this.live && this.s.mode === 'con' && !this.s.soft && !!this.cardOf(this.s.card).mix; },
  byHand() { if (!this.hw()) return false; toast('Con la cuffia nella console si regola dalle sue manopole'); this.paint(); return true; },
  async console(id) {
    const c = this.card(), s = this.s, old = [s.mode, s.card]; if (!c || this._con) return false; this._con = true; this.tried = performance.now(); this.want = id || null;
    try {
      await this.find(); if (!this.plan(c)) await this.find(true);
      if (!this.plan(c)) { AudioOut.show(true); return false; } // il riquadro dice cosa manca e come rimediare
      if (s.mode !== 'con') this.back = s.mode; s.mode = 'con'; s.card = c.name; await this.route();
      if (!this.live) { await new Promise((r) => setTimeout(r, 350)); await this.route(); } // appena collegata la scheda può metterci un attimo
      const why = this.why; this.fix = why === 'con2';
      // Windows dà solo due canali: la musica esce lo stesso dalla console, manca soltanto la cuffia
      if (why === 'con2') { this.want = null; s.seen = s.asked = true; toast(`La musica esce dalla ${c.name}. ${this.NOTE.con2}`, 14000); this.open(true); return true; }
      if (!this.live) { [s.mode, s.card] = old; await this.route(); toast(this.NOTE[why] || this.NOTE.fail, 14000); return false; }
      s.seen = s.asked = true; toast(`Casse e cuffia ora escono dalla ${c.name}`, 4000); return true;
    } finally { this._con = false; this.save(); this.paint(); AudioOut.paint(); }
  },
  mainDev() { if (this.s.mode === 'con') { const p = this.plan(); return p && p.main; } return this.pick(this.s.main, this.s.mainName) || this.sys(); },
  route() { return this._r = (this._r || Promise.resolve()).then(() => this.wire()).catch((e) => console.warn('Cuffia:', e)); },
  // cambiando uscita il browser ferma il motore per qualche millesimo: si aspetta che riparta, perché un secondo cambio in quel momento lo lascerebbe fermo
  async sink(id) {
    const run = ctx.state === 'running'; try { await ctx.setSinkId(id); } finally {
      for (let i = 0; run && ctx.state !== 'running' && i < 40; i++) await new Promise((r) => setTimeout(r, 5));
      if (run && ctx.state !== 'running' && !Hold.on) ctx.resume();
    }
  },
  async wire() {
    const c = ctx, n = this.n, D = c.destination, s = this.s, con = s.mode === 'con' ? this.plan() : null; let why = s.mode === 'con' && !con ? 'nocon' : '';
    // casse: se l'uscita scelta non c'è più la musica passa subito su quella del computer, e torna quando la ricolleghi
    if (c.setSinkId) { const m = con ? con.main : this.pick(s.main, s.mainName), id = m ? m.deviceId : ''; if ((c.sinkId || '') !== id) try {
      if (/^ch/.test(this.layout)) { this.layout = ''; try { D.channelCount = 2; } catch (e) { } } // quattro canali su un'uscita che ne ha due non partirebbero
      await this.sink(id); } catch (e) { why = 'main'; try { if (c.sinkId) await this.sink(''); } catch (x) { } } }
    let dev = null;
    if (s.mode === 'dev') {
      dev = this.pick(s.dev, s.devName); const m = this.mainDev();
      if (!dev) why = 'gone'; else if (m && m.deviceId === dev.deviceId) { why = 'same'; dev = null; } // mai il preascolto nelle casse del pubblico
    }
    const wide4 = D.maxChannelCount >= 4;
    if (con && !why) { dev = con.cue || (!wide4 && con.alt) || null; if (!dev && !wide4) why = 'con2'; }
    if (s.mode === 'ch34' && D.maxChannelCount < 4) why = 'two';
    // l'uscita master si ricollega solo se cambia davvero il giro dei canali
    const pair = D.maxChannelCount >= s.pair + 2 ? s.pair : 2, multi = s.mode === 'ch34' && why !== 'two' || con && !why && !dev;
    const lay = multi ? pair > 2 ? 'ch' + pair : 'ch34' : s.mode === 'split' ? 'split' : 'st';
    if (lay !== this.layout) {
      try { outBus.disconnect(this.direct || D); } catch (e) { } try { n.out.disconnect(); } catch (e) { }
      for (const x of this.extra) x.disconnect(); this.extra = []; this.direct = null; this.drop();
      const wide = multi; try { D.channelCount = wide ? pair > 2 ? D.maxChannelCount : 4 : Math.min(2, D.maxChannelCount || 2); D.channelInterpretation = wide ? 'discrete' : 'speakers'; } catch (e) { }
      if (multi) {
        const m = c.createChannelMerger(pair + 2), a = c.createChannelSplitter(2), b = c.createChannelSplitter(2);
        a.connect(m, 0, 0); a.connect(m, 1, 1); b.connect(m, 0, pair); b.connect(m, 1, pair + 1); m.connect(D); outBus.connect(a); n.out.connect(b); this.direct = a; this.extra = [a, b, m];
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
    if (this.live && this.want) { for (const id of this.want) this.cue[id] = true; this.want = null; }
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
    const s = this.s;
    if (v === 'find') {
      const r = await this.find(true); this.paint();
      if (!this.outs().length) return toast(r === 'denied' ? 'Consenti il microfono per vedere le uscite. Non registro niente.' : this.NONE, 4500);
      await this.route(); return this.menuOut();
    }
    if (v === 'panel') { mmSound.panel(); window.addEventListener('focus', () => { this.tried = false; this.console(); }, { once: true }); return toast('Riproduzione: scegli la console, premi Configura e poi Quadrifonico. Quando torni qui riprovo da solo.', 14000); }
    if (v === 'con') { this.tried = false; if (!await this.console() && !this.live) this.open(true); return; }
    if (v === 'soft') { s.soft = !s.soft; this.save(); this.levels(); return toast(s.soft ? 'Bilanciamento e volume della cuffia: li fa MixMafia' : 'Bilanciamento e volume della cuffia: li fa la console'); }
    if (v.startsWith('p:')) { s.pair = +v.slice(2); this.save(); return this.route(); }
    s.seen = true;
    if (v.startsWith('d:')) { const d = this.outs().find((x) => 'd:' + x.deviceId === v); if (!d) return; s.mode = 'dev'; s.dev = d.deviceId; s.devName = d.label; } else s.mode = v;
    if (v === 'off') this.want = null;
    const was = this.live; this.save(); await this.route(); if (!was || this.live) this.say(); // se si è appena spenta l'avviso c'è già
  },
  async chooseMain(v) { const d = this.outs().find((x) => x.deviceId === v), was = this.live; this.s.main = d ? v : ''; this.s.mainName = d ? d.label : ''; this.save(); await this.route(); if (!was || this.live) this.say(); },
  say() { const t = this.NOTE[this.why] || (this.s.mode === 'split' ? 'Cavo a Y: casse sul canale sinistro, cuffia sul destro' : ''); if (t) toast(t, 4500); },

  // ---------- comandi nella barra in alto ----------
  // Escono dal tasto della cuffia verso sinistra, dove non c'è niente: non coprono onde, deck e libreria, e possono restare aperti mentre suoni.
  // L'archetto è un arco di cerchio: 160 di corda, 12 di altezza, quindi il pallino ci corre sopra ruotando attorno al centro
  ARC: { r: 272.7, a: 17.06 },
  html() {
    const vol = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18.5 6.5a8 8 0 0 1 0 11"/></svg>';
    const d = 'M32 20A272.7 272.7 0 0 1 192 20';
    // le lettere stanno nei padiglioni: A e B sono i deck in cuffia, M il master. Quello verso cui vai si accende e cresce
    const cup = (c, x, t) => { const r = `x="${x}" y="9" width="24" height="24" rx="8"/>`; return `<g class="cup ${c}"><rect ${r}<rect class="lit" ${r}<text x="${x + 12}" y="25.6" text-anchor="middle">${t}</text></g>`; };
    return `<span class="hp-mix" title="Verso A e B senti di più i deck, verso M il master"><svg class="hp-arc" viewBox="0 0 224 34" aria-hidden="true">
        <defs><linearGradient id="hpD" gradientUnits="userSpaceOnUse" x1="32" x2="167"><stop class="pc" offset="0"/><stop class="pc" offset="1" stop-opacity="0"/></linearGradient><linearGradient id="hpM" gradientUnits="userSpaceOnUse" x1="57" x2="192"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>
        <path class="bg" d="${d}"/><path class="dk" d="${d}" stroke="url(#hpD)"/><path class="ms" d="${d}" stroke="url(#hpM)"/>${cup('l', 2, 'AB')}${cup('r', 198, 'M')}
        <g class="kn"><circle cx="112" cy="8" r="7.5"/></g><rect class="hit" width="224" height="34"/></svg>
      <input type="range" data-hp="mix" min="0" max="1" step="0.01" aria-label="In cuffia: dal deck al master"></span>
      <label class="hp-vol" title="Volume della cuffia">${vol}<input type="range" data-hp="vol" min="0" max="1" step="0.01" aria-label="Volume della cuffia"></label>
      <button class="hp-out" data-hp="out" aria-haspopup="listbox" aria-expanded="false"><b></b>${AutomixUI.svg('M7 10l5 5 5-5')}</button>`;
  },
  // lasciati stare, i comandi si richiudono da soli (Vega, 31/12). Ogni tocco, anche dalla console, fa ripartire il tempo
  IDLE: 8000,
  // se aspetta che tu scelga l'uscita resta aperta quattro volte tanto, poi si chiude lo stesso
  alive(again) { if (!again) this.wait = 0;
    clearTimeout(this.idle); if (!this.box) return;
    this.idle = setTimeout(() => { const m = this.box; if (!m) return; if ((this.want && ++this.wait < 4) || this._con || m.querySelector('.drag') || (AutomixUI.close && m.contains(AutomixUI.close.a))) return this.alive(true); this.close(); }, this.IDLE);
  },
  open(auto) {
    if (this.box) return this.paint();
    const btn = $('#hpBtn'), bar = $('#hpBar'), m = this.box = document.createElement('div'); this.auto = !!auto; m.className = 'hp-box'; m.setAttribute('role', 'group'); m.setAttribute('aria-label', 'Cuffia'); m.innerHTML = this.html();
    for (const x of bar.querySelectorAll('.hp-box')) x.remove(); bar.prepend(m); btn.setAttribute('aria-expanded', 'true'); document.body.classList.add('hp-open');
    const arc = m.querySelector('.hp-arc'), hit = arc.querySelector('.hit'), inp = m.querySelector('[data-hp=mix]'), { r, a } = this.ARC;
    const drag = (e) => { const b = arc.getBoundingClientRect(), dx = (e.clientX - b.left) * 224 / b.width - 112; let v = (Math.asin(clamp(dx / r, -1, 1)) * 180 / Math.PI + a) / (2 * a); for (const z of [0, 0.5, 1]) if (Math.abs(v - z) < 0.025) v = z; this.mix(v); };
    hit.onpointerdown = (e) => { hit.setPointerCapture(e.pointerId); arc.classList.add('drag'); inp.focus({ preventScroll: true }); drag(e); e.preventDefault(); };
    hit.onpointermove = (e) => { if (hit.hasPointerCapture(e.pointerId)) drag(e); }; hit.onpointerup = hit.onpointercancel = () => arc.classList.remove('drag');
    hit.ondblclick = () => this.mix(0.3); inp.oninput = () => this.mix(+inp.value);
    m.querySelector('[data-hp=vol]').oninput = (e) => { if (this.byHand()) return; this.s.vol = +e.target.value; this.levels(); this.save(); };
    m.querySelector('[data-hp=out]').onclick = () => this.menuOut();
    m.onpointerdown = m.onpointermove = () => this.alive();
    m.onkeydown = (e) => { this.alive(); if (e.key === 'Escape') { e.stopPropagation(); this.close(); btn.focus({ preventScroll: true }); } };
    this.paint(); this.unroll(m);
  },
  // si srotola dal tasto; poi i padiglioni si chiudono sull'archetto con lo stesso scatto dell'icona
  unroll(m) {
    if (Motion.still) return; const w = m.offsetWidth, O = 'cubic-bezier(.16,1,.3,1)', S = 'cubic-bezier(.34,1.6,.5,1)';
    m.animate([{ clipPath: 'inset(-8px 0 -8px 100%)' }, { clipPath: 'inset(-8px 0 -8px -8px)' }], { duration: 420, easing: O });
    [...m.children].forEach((x, i, l) => x.animate([{ transform: i === l.length - 1 ? 'none' : `translateX(${Math.min(60, w / 8)}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, delay: (l.length - 1 - i) * 35, easing: O, fill: 'backwards' }));
    for (const [c, x] of [['l', -11], ['r', 11]]) m.querySelector('.cup.' + c).animate([{ transform: `translate(${x}px,3px)` }, { transform: 'none' }], { duration: 460, delay: 220, easing: S, fill: 'backwards' });
  },
  // dal tasto del deck al padiglione: una goccia della sua luce mostra dove sono finiti i comandi
  spark(id, from) {
    if (Motion.still || !this.box) return; const c = this.box.querySelector('.cup.l'), a = from.getBoundingClientRect(), b = c.getBoundingClientRect(); if (!a.width || !b.width) return;
    const x = b.left + b.width / 2 - 6, y = b.top + b.height / 2 - 6, e = document.createElement('i'), n = e.appendChild(document.createElement('i')), T = 460; e.className = 'hp-spark'; e.style.cssText = `left:${x}px;top:${y}px;--pc:var(--${id.toLowerCase()})`; document.body.append(e);
    e.animate([{ transform: `translateX(${a.left + a.width / 2 - 6 - x}px)` }, { transform: 'none' }], { duration: T, easing: 'cubic-bezier(.45,0,.3,1)' });
    n.animate([{ transform: `translateY(${a.top + a.height / 2 - 6 - y}px) scale(1.6)` }, { transform: 'none' }], { duration: T, easing: 'cubic-bezier(.5,-.3,.35,1)' });
    setTimeout(() => e.remove(), T); c.animate([{ transform: 'none' }, { transform: 'scale(1.35,1.18)' }, { transform: 'none' }], { duration: 420, delay: T - 40, easing: 'cubic-bezier(.34,1.45,.5,1)' });
  },
  close() {
    const m = this.box; if (!m) return; this.box = null; this.want = null; if (AutomixUI.close && AutomixUI.close.a && m.contains(AutomixUI.close.a)) AutomixUI.close();
    $('#hpBtn').setAttribute('aria-expanded', 'false'); document.body.classList.remove('hp-open'); m.classList.add('bye'); if (Motion.still) return m.remove();
    m.animate([{ clipPath: 'inset(-8px 0 -8px -8px)', opacity: 1 }, { clipPath: 'inset(-8px 0 -8px 100%)', opacity: 0.4 }], { duration: 240, easing: 'cubic-bezier(.5,0,.75,.3)', fill: 'forwards' }); setTimeout(() => m.remove(), 240);
  },
  mix(v) { if (this.byHand()) return; this.s.mix = Math.round(clamp(v, 0, 1) * 100) / 100; this.levels(); this.save(); },
  // manopole della console: si muovono anche coi comandi chiusi
  knob(k, v) { v = Math.round(clamp(v, 0, 1) * 100) / 100; if (v === this.s[k]) return; this.s[k] = v; this.levels(); this.save(); },
  // tutto quello che si sceglie una volta sola sta in questo menu: dove è la cuffia, la prova, dove sono le casse
  menuOut() {
    if (!this.box) return; const a = this.box.querySelector('[data-hp=out]'), s = this.s, m = this.mainDev(), o = this.outs();
    const cd = ctx.setSinkId && (this.card() || s.mode === 'con' && this.cardOf(s.card)), ch = ctx.destination.maxChannelCount;
    const list = [['off', 'Nessuna cuffia'], ...(cd ? [['con', `Nella console: ${cd.name}`]] : []), ...o.filter((d) => !m || d.deviceId !== m.deviceId).map((d) => ['d:' + d.deviceId, d.label || 'Uscita senza nome'])];
    if (this.fix && window.mmSound) list.push(['panel', 'Apri l\'audio di Windows']);
    if (!o.length && (!Phone.on || ctx.setSinkId)) list.push(['find', Phone.on ? 'Un\'altra uscita…' : 'Un\'altra uscita del computer…']);
    if (ch >= 4 && s.mode !== 'con') list.push(['ch34', 'Canali 3 e 4 della console']);
    list.push(['split', 'Cavo a Y']);
    if (this.live && ch >= 6 && /^ch/.test(this.layout)) for (const k of [2, 4, 6]) if (ch >= k + 2 && k !== s.pair) list.push(['p:' + k, `Passa ai canali ${k + 1} e ${k + 2}`]);
    if (this.live && s.mode === 'con' && cd.mix) list.push(['soft', s.soft ? 'Fai mescolare alla console' : 'Fai mescolare a MixMafia']);
    if (this.live) list.push(['test', 'Prova il suono in cuffia']); if (ctx.setSinkId && s.mode !== 'con') list.push(['main', 'Cambia uscita delle casse…']);
    const d = this.pick(s.dev, s.devName); AutomixUI.pop(a, 'Dove è collegata la cuffia', list, s.mode === 'dev' ? d ? 'd:' + d.deviceId : '' : s.mode, (v) => v === 'test' ? this.test(true) : v === 'main' ? this.menuMain() : this.choose(v));
    const sep = $(`.am-menu [data-v="${this.live ? 'test' : 'main'}"]`); if (sep) { sep.classList.add('sep'); sep.parentNode.style.maxHeight = parseFloat(sep.parentNode.style.maxHeight) + 10 + 'px'; }
  },
  async menuMain() {
    if (!this.outs().length) { await this.find(true); await this.route(); if (!this.outs().length) return toast(this.NONE, 4500); if (!this.box) return; }
    const a = this.box.querySelector('[data-hp=out]'), m = this.pick(this.s.main, this.s.mainName);
    AutomixUI.pop(a, 'Uscita delle casse', [['', 'Casse: quelle del computer'], ...this.outs().map((d) => [d.deviceId, d.label || 'Uscita senza nome'])], m ? m.deviceId : '', (v) => this.chooseMain(v));
  },
  // per la segnalazione: cosa vede davvero il browser delle uscite audio
  report() { const D = ctx.destination; return [`Cuffia: ${this.s.mode}${this.s.card ? ' ' + this.s.card : ''} | attiva: ${this.live ? 'sì' : 'no'}${this.why ? ' (' + this.why + ')' : ''} | canali: ${this.layout}, massimo ${D.maxChannelCount} | A ${this.cue.A ? 1 : 0} B ${this.cue.B ? 1 : 0} | mix ${this.s.mix} volume ${this.s.vol}${this.hw() ? ' (li fa la console)' : ''}`, ...this.outs().map((d) => `Uscita: ${d.label || 'senza nome'}${d.deviceId === ctx.sinkId ? ' (casse)' : ''}`)]; },
  NONE: 'Il browser non mostra altre uscite. Usa il cavo a Y o l\'app per Windows.',
  NOTE: { nocon: 'La console non è collegata, o a Windows manca il suo driver audio.', con2: 'Per la cuffia ne servono quattro canali e Windows ne usa due. Apri il Pannello di controllo audio, scegli la console, premi Configura e poi Quadrifonico. Poi riprova.', gone: 'Cuffia scollegata. Riprende da sola quando la ricolleghi.', same: 'Casse e cuffia sono la stessa uscita: cambiane una, o il pubblico sente tutto.', two: 'Questa scheda audio ha solo due canali.', fail: 'Non riesco a usare questa uscita. Provane un\'altra.', main: 'Uscita delle casse non disponibile: uso quella del computer.' },
  paint() {
    const { A, B } = this.cue, c = A && B ? 'ab' : A ? 'a' : B ? 'b' : '';
    for (const b of $$('[data-pfl]')) { const on = this.cue[b.dataset.pfl]; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
    const h = $('#hpBtn'); h.classList.toggle('on', this.live); h.dataset.c = c;
    const m = this.box; if (!m) return; this.alive(); const s = this.s, q = (x) => m.querySelector(x);
    m.dataset.c = c; // sempre accesi, anche senza cuffia o deck scelti: si regolano prima. Che manca l'uscita lo dice il tasto bianco
    const o = q('.hp-arc').style; o.setProperty('--r', (s.mix * 2 - 1) * this.ARC.a + 'deg'); o.setProperty('--d', Math.cos(s.mix * Math.PI / 2).toFixed(3)); o.setProperty('--m', Math.sin(s.mix * Math.PI / 2).toFixed(3));
    // la lettera diventa scura quando il suo padiglione e' abbastanza acceso da leggerla
    q('.cup.l').classList.toggle('on', s.mix < 0.4); q('.cup.r').classList.toggle('on', s.mix > 0.4);
    for (const x of m.querySelectorAll('.cup.l text')) x.textContent = A === B ? 'AB' : A ? 'A' : 'B';
    const ix = q('[data-hp=mix]'); ix.value = s.mix; ix.setAttribute('aria-valuetext', s.mix < 0.03 ? 'Solo il deck' : s.mix > 0.97 ? 'Solo il master' : Math.round(s.mix * 100) + '% master'); q('[data-hp=vol]').value = s.vol;
    const d = this.pick(s.dev, s.devName), name = this.live ? { con: s.card, ch34: `Canali ${s.pair + 1} e ${s.pair + 2}`, split: 'Cavo a Y', dev: d ? d.label : s.devName }[s.mode] : s.mode === 'off' ? 'Collega la cuffia' : { nocon: 'Console senza audio', con2: 'Cuffia da sistemare', gone: 'Cuffia scollegata', same: 'Uguale alle casse' }[this.why] || 'Cambia uscita';
    const out = q('[data-hp=out]'); out.querySelector('b').textContent = name; out.title = this.NOTE[this.why] || 'Dove è collegata la cuffia: ' + name; out.classList.toggle('ask', !this.live);
  }
};

// ======================= Da dove esce la musica: computer o console =======================
// Tasti e audio di una console viaggiano separati: senza il driver audio Windows riceve i tasti ma non ha un'uscita su cui suonare.
// La scelta sta in Collega › Console MIDI e in un riquadro che compare quando colleghi la console, solo se c'è qualcosa da decidere o da sistemare.
const AudioOut = {
  el: null, t: 0, shut: false,
  win: /Windows/i.test(navigator.userAgent),
  can() { return !!ctx && !!ctx.setSinkId && !!Phones.card(); },
  // la musica adesso esce dalla console? Conta l'uscita vera del motore, non quella scelta: se il cambio non riesce suona il computer. Vale anche se è lei l'uscita di Windows
  now() { const c = Phones.card(), p = c && Phones.plan(c), y = Phones.sys(), id = ctx.sinkId || y && y.deviceId; return p && id === p.main.deviceId ? 'con' : 'pc'; },
  named() { return Phones.outs().some((d) => d.label); }, // senza permesso il browser non dice i nomi: non si può sapere se manca
  // la console ha una scheda audio sua ma il sistema non la mostra
  lacks() { const c = Phones.card(); return !!(c && c.re && this.named() && !Phones.plan(c)); },
  meet() { clearTimeout(this.t); this.t = setTimeout(async () => {
    if (!Phones.n || !this.can()) return this.hide(); await Phones.find(); this.paint();
    if (Phones.plan(Phones.card())) { if (this.el && this.el.dataset.k === 'no') this.hide(); if (!Phones.s.asked && this.now() !== 'con' && !this.shut) this.show(); }
    else if (this.lacks() && !this.shut) this.show();
  }, 900); },
  gone() { clearTimeout(this.t); this.shut = false; this.hide(); }, // staccata: la prossima volta si ricomincia
  async pick(v) {
    const s = Phones.s, c = Phones.card();
    if (v === 'con') { const ok = await Phones.console(); if (ok) this.hide(); return this.paint(); }
    // il computer: la sua uscita, o la prima che non è la console se Windows ha scelto lei come predefinita
    s.seen = s.asked = true; if (s.mode === 'con') s.mode = Phones.back && Phones.back !== 'con' ? Phones.back : 'off';
    const p = c && Phones.plan(c), con = new Set(p ? [p.main, p.cue, p.alt].filter(Boolean).map((d) => d.deviceId) : []), sy = Phones.sys(), m = Phones.pick(s.main, s.mainName);
    if (m && con.has(m.deviceId)) s.main = s.mainName = '';
    if (!s.main && sy && con.has(sy.deviceId)) { const o = Phones.outs().filter((d) => !con.has(d.deviceId)), d = o.find((x) => /altoparlant|speaker|realtek/i.test(x.label)) || o[0]; if (d) { s.main = d.deviceId; s.mainName = d.label; } }
    Phones.save(); this.shut = true; this.hide(); await Phones.route(); toast('La musica esce dal computer'); this.paint();
  },
  // cosa fare quando la scheda audio non c'è
  fix() {
    const c = Phones.card(), D = DriverGet, st = D.state(c);
    if (this.win && (c.driver || c.page)) {
      if (D.busy() && st !== 'none') return `<p>Scarico il driver ${c.by} dal sito ufficiale.</p>` + D.html();
      if (st === 'ready') return '<p>Il driver è pronto. Installalo quando la musica è ferma.</p>';
      if (st === 'open') return `<p>Segui la finestra di installazione di ${c.by}.</p><ol><li>Alla fine spegni e riaccendi la console${c.cm ? ', poi rimettila in Computer Mode' : ''}.</li><li>Torna qui: la trovo da sola.</li></ol>`;
      if (st === 'error') return `<p>Non sono riuscito a ${D.s.at === 'open' ? 'aprire' : 'scaricare'} il driver. Riprova, o prendilo dal sito di ${c.by}.</p>`;
      const g = c.driver && window.mmDriver; return `<p>I tasti funzionano, ma Windows non vede la sua scheda audio. Di solito manca il driver ${c.by}.</p><ol><li>${g ? 'Premi Installa il driver: lo scarico dal sito ufficiale.' : 'Scarica il driver dal sito ufficiale e installalo.'}</li><li>Spegni e riaccendi la console${c.cm ? ', poi rimettila in Computer Mode' : ''}.</li><li>Torna qui: la trovo da sola.</li></ol>`;
    }
    return '<p>I tasti funzionano, ma il computer non vede la sua scheda audio. Controlla che sia in Computer Mode, poi stacca e riattacca il cavo USB.</p>';
  },
  seg() { const n = this.now(); return `<div class="seg am-seg ao-seg" role="group" aria-label="Da dove esce la musica">${[['pc', 'Computer'], ['con', 'Console']].map(([k, t]) => `<button data-ao="${k}" class="${n === k ? 'on' : ''}" aria-pressed="${n === k}">${t}</button>`).join('')}</div>`; },
  acts() {
    const c = Phones.card(), st = DriverGet.state(c), B = (k, t, p) => `<button${p ? ' class="primary"' : ''} data-ao="${k}">${t}</button>`; if (this.win && ['down', 'check'].includes(st)) return '';
    const drv = this.win && (c.driver || c.page) ? st === 'error' ? B('drv', 'Riprova il driver', 1) + B('site', 'Apri il sito') : B('drv', st === 'open' ? 'Riapri installazione' : c.driver && window.mmDriver ? 'Installa il driver' : c.driver ? 'Scarica il driver' : 'Vai al driver', st !== 'open') : '';
    return drv + B('try', 'Riprova') + (Phones.outs().length && st !== 'error' ? B('list', 'Scegli dall\'elenco') : '');
  },
  // lo scaricamento è andato avanti: si ridisegnano riquadro e pannello
  redo() { this.paint(); if (this.el && this.el.dataset.k === 'no') this.show(true); },
  // sezione dentro Collega › Console MIDI
  html() {
    if (!Phones.n || !this.can()) return ''; const no = this.lacks();
    return `<div class="ao"><div class="cs-dt">Da dove esce la musica</div>${this.seg()}${no ? `<div class="ao-no">${this.fix()}<div class="ao-b">${this.acts()}</div></div>` : ''}</div>`;
  },
  paint() { const e = $('#midiPanel .ao'); if (e) { const h = this.html(); if (e._h !== h) { const t = document.createElement('div'); t.innerHTML = h; const n = t.firstElementChild; if (n) { n._h = h; e.replaceWith(n); } else e.remove(); } } if (this.el && this.el.dataset.k === 'no' && !this.lacks()) this.hide(); },
  // riquadro in basso, sopra la libreria: mai su onde e deck
  show(asked) {
    const c = Phones.card(); if (!c) return; const no = asked ? !Phones.plan(c) : this.lacks(); let e = this.el;
    if (!e) { e = this.el = document.createElement('section'); e.className = 'aocard'; e.setAttribute('role', 'dialog'); document.body.append(e); if (!Motion.still) e.animate([{ transform: 'translate(-50%,24px)', opacity: 0 }, { transform: 'translate(-50%,0)', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(.16,1,.3,1)' }); }
    e.dataset.k = no ? 'no' : 'ask'; const h = no ? `La musica non può ancora uscire dalla ${escapeHtml(c.name)}` : 'Da dove esce la musica?'; e.setAttribute('aria-label', h);
    e.innerHTML = `<button class="xclose" data-ao="x" title="Chiudi" aria-label="Chiudi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button><h3>${h}</h3>${no ? this.fix() + `<div class="ao-b">${this.acts()}</div>` : `<div class="ao-two"><button data-ao="pc"><b>Computer</b><span>Le casse del PC</span></button><button data-ao="con"><b>Console</b><span>Le casse attaccate alla ${escapeHtml(c.name)}, con la cuffia</span></button></div>`}`;
  },
  hide() { const e = this.el; if (!e) return; this.el = null; if (Motion.still) return e.remove(); e.animate([{ opacity: 1 }, { transform: 'translate(-50%,16px)', opacity: 0 }], { duration: 180, fill: 'forwards' }); setTimeout(() => e.remove(), 180); },
  click(v, b) {
    if (v === 'pc' || v === 'con') return this.pick(v);
    if (v === 'x') { this.shut = true; return this.hide(); }
    if (v === 'drv') return DriverGet.start(Phones.card());
    if (v === 'site') { const c = Phones.card(); return window.open(c.page || { Denon: DENON_DL, Numark: 'https://www.numark.com' }[c.by], '_blank', 'noopener'); }
    if (v === 'list') { this.shut = true; this.hide(); Phones.open(); return Phones.menuMain(); }
    Phones.find(true).then(() => { if (Phones.plan(Phones.card())) return this.pick('con'); toast('Ancora niente: la scheda audio della console non compare', 4000); });
  }
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-ao]'); if (b) AudioOut.click(b.dataset.ao, b); });
