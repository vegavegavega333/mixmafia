// ======================= Console MIDI: il pannello =======================
// Inserito da build.js subito dopo midi.js. Qui sta solo ciò che si vede (Midi.renderPanel chiama ConsoleUI.render): il disegno
// della console che si muove con quella vera, l'elenco dei comandi e la configurazione guidata. Mappe e messaggi restano in midi.js.
const ConsoleUI = {
  tab: 'deck', view: '', pend: new Map(), raf: 0, held: new Map(), spin: { A: 0, B: 0 },
  // schede dell'elenco. Un comando nuovo aggiunto in midi.js e non elencato qui finisce da solo in "Altro"
  TABS: [
    ['deck', 'Deck', ['play', 'cue', 'sync', 'load', 'jog', 'touch', 'vinyl', 'rate', 'bendm', 'bendp', 'keylock', 'bpmback', 'brake', 'censor', 'skipb', 'skipf', 'shift']],
    ['mix', 'Mixer', ['fader', 'trim', 'hi', 'mid', 'low', 'filter', 'xf']],
    ['pad', 'Pad', ['hot1', 'hot2', 'hot3', 'hot4', 'loop', 'loopsel', 'loopin', 'loopoff', 'jumpb', 'jumpf', 'rollsel', 'roll']],
    ['fx', 'Effetti', ['fxsel', 'fxok', 'fxon', 'fxamt', 'fxbeat', 'fxswitch']],
    ['etc', 'Altro', []]
  ],
  // più comandi stanno sullo stesso punto del disegno
  SPOT: { touch: 'jog', vinyl: 'jog', brake: 'jog', bendm: 'rate', bendp: 'rate', bpmback: 'rate', fxbeat: 'fxsel', fxok: 'fxsel', loop: 'loopsel', loopoff: 'loopsel', loopin: 'loopsel', censor: 'jog', shift: 'pads', skipb: 'jumpb', skipf: 'jumpf', view: 'browse', pads: 'pads', roll: 'pads', rollsel: 'pads', listprev: 'browse', listnext: 'browse', loadfree: 'browse', automix: 'auto', mixnow: 'auto', whole: 'auto', fxswitch: 'auto' },
  spot(a, d, i) { a = a.replace(/Lsb$/, ''); if (a === 'pad') a = i < 4 ? 'hot' + (i + 1) : 'pads'; a = this.SPOT[a] || a; return a === 'browse' || a === 'auto' || MIDI_ONE.has(a) ? a : a + (d || ''); },
  // il comando come va letto: "Play / pausa", e su quale deck
  name(a) { const x = [...MIDI_ACTIONS, ...MIDI_GLOBAL, ...MIDI_PHONES].find((y) => y[0] === a); return a === 'pfl' ? 'Ascolta in cuffia' : x ? x[1] : a; },

  // ---------- disegno ----------
  svg() {
    const g = (k, t, s, c = '') => `<g class="ck ${c}" data-k="${k}"><title>${t}</title>${s}</g>`;
    const knob = (k, t, x, y, r) => g(k, t, `<circle class="f" cx="${x}" cy="${y}" r="${r}"/><path class="mv ln" style="transform-origin:${x}px ${y}px" d="M${x} ${y - r * 0.25}V${y - r * 0.85}"/>`, 'kn');
    const btn = (k, t, x, y, w, h, r = 2.5) => g(k, t, `<rect class="f mv" style="transform-origin:${x + w / 2}px ${y + h / 2}px" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`, 'bt');
    const fad = (k, t, x, y, L) => g(k, t, `<path class="tr" d="M${x} ${y}V${y + L}"/><rect class="f mv" data-l="${L}" x="${x - 6}" y="${y + L / 2 - 3.5}" width="12" height="7" rx="2"/>`, 'fd');
    const deck = (d, X) => `<g class="cs-d" style="--c:var(--${d.toLowerCase()})">` + [
      knob('fxsel' + d, 'Effetto', X + 17, 16, 6), knob('fxamt' + d, 'Quantità effetto', X + 35, 16, 6), btn('fxon' + d, 'Effetto acceso', X + 47, 11, 15, 10), knob('loopsel' + d, 'Loop', X + 88, 16, 7), btn('keylock' + d, 'Blocca la tonalità', X + 115, 11, 15, 10),
      g('jog' + d, 'Piatto', `<circle class="f" cx="${X + 56}" cy="70" r="38"/><g class="mv" style="transform-origin:${X + 56}px 70px"><circle class="gr" cx="${X + 56}" cy="70" r="29"/><path class="ln" d="M${X + 56} 35V46"/></g><text x="${X + 56}" y="76.5">${d}</text>`, 'jg'),
      fad('rate' + d, 'Pitch', X + 122, 32, 68), btn('sync' + d, 'Sync', X + 8, 112, 26, 9, 4.5), btn('jumpb' + d, 'Indietro 4 beat', X + 98, 113, 14, 8), btn('jumpf' + d, 'Avanti 4 beat', X + 116, 113, 14, 8),
      g('cue' + d, 'Cue', `<circle class="f mv" style="transform-origin:${X + 19}px 142px" cx="${X + 19}" cy="142" r="11.5"/><text class="s" x="${X + 19}" y="145">CUE</text>`, 'bt'),
      g('play' + d, 'Play', `<circle class="f mv" style="transform-origin:${X + 47}px 142px" cx="${X + 47}" cy="142" r="11.5"/><path class="gl" d="M${X + 44} 137.5v9l7-4.5z"/>`, 'bt'),
      `<g class="ck" data-k="pads${d}"><rect class="f pb" x="${X + 63}" y="130" width="71" height="24" rx="5"/></g>`, ...[0, 1, 2, 3].map((i) => btn('hot' + (i + 1) + d, 'Pad ' + (i + 1), X + 67 + i * 16.5, 134.5, 14, 15, 3))].join('') + '</g>';
    const ch = (d, x) => `<g style="--c:var(--${d.toLowerCase()})">` + [['trim', 'Gain', 36], ['hi', 'Alti', 51], ['mid', 'Medi', 66], ['low', 'Bassi', 81], ['filter', 'Filtro', 96]].map(([k, t, y]) => knob(k + d, t, x, y, 5.6)).join('') + btn('pfl' + d, 'Cuffia', x - 5, 106, 10, 6) + fad('fader' + d, 'Volume', x, 117, 26) + '</g>';
    return `<svg class="cs-svg" viewBox="0 0 372 168" role="img" aria-label="Disegno della console"><rect class="cs-b" x=".5" y=".5" width="371" height="167" rx="13"/><path class="cs-l" d="M143 8V160M229 8V160"/>${deck('A', 0)}${deck('B', 232)}
      ${btn('loadA', 'Carica sul deck A', 154, 12, 13, 8).replace('class="ck', 'style="--c:var(--a)" class="ck')}${btn('loadB', 'Carica sul deck B', 205, 12, 13, 8).replace('class="ck', 'style="--c:var(--b)" class="ck')}${knob('browse', 'Scorri i brani', 186, 16, 9)}${ch('A', 163)}${ch('B', 209)}${knob('hpmix', 'Bilanciamento cuffia', 186, 48, 4.6)}${knob('hpvol', 'Volume cuffia', 186, 64, 4.6)}
      ${g('auto', 'Automix', '<path class="as mv" style="transform-origin:186px 90px" d="M186 82.5V97.5M179.5 86.2L192.5 93.8M192.5 86.2L179.5 93.8"/>', 'bt')}
      ${g('xf', 'Crossfader', '<path class="tr" d="M166 157H206"/><rect class="f mv" data-l="40" x="182.5" y="151.5" width="7" height="11" rx="2"/>', 'fd xf')}</svg>`;
  },
  el(k) { return this.root && this.root.querySelector(`[data-k="${k}"]`); },
  // porta un comando del disegno alla posizione x (0-1)
  put(k, x) {
    const g = this.el(k); if (!g) return; const m = g.querySelector('.mv'); if (!m) return; x = clamp(x, 0, 1);
    if (g.classList.contains('kn')) m.style.transform = `rotate(${(x - 0.5) * 270}deg)`;
    else if (g.classList.contains('fd')) { const o = (x - 0.5) * m.dataset.l; m.style.transform = g.classList.contains('xf') ? `translateX(${o}px)` : `translateY(${k.startsWith('rate') ? o : -o}px)`; }
  },
  lamp(k) { const g = this.el(k); if (!g) return; g.classList.add('hot'); clearTimeout(this.held.get(k)); this.held.set(k, setTimeout(() => { this.held.delete(k); const e = this.el(k); if (e) e.classList.remove('hot'); }, 420)); },
  // le posizioni di adesso, così il disegno non parte da zero
  sync() {
    for (const d of ['A', 'B']) for (const a of ['rate', 'fader', 'trim', 'hi', 'mid', 'low', 'filter']) { const v = Midi.curVal(a, decks[d], d); if (v != null) this.put(a + d, v); }
    this.put('fxamtA', Hands.S.A.fx.amt); this.put('fxamtB', Hands.S.B.fx.amt); for (const a of MIDI_ONE) this.put(a, Midi.curVal(a));
  },
  // ---------- la console si muove ----------
  // Il piatto manda centinaia di messaggi al secondo: si tiene solo l'ultimo di ogni comando e si disegna una volta per fotogramma
  visible() { const f = this.root && this.root.closest('details'); return !!f && f.open && Connect.visible(); },
  heard(info, type, st, no, v, m) {
    if (!this.visible()) return;
    const id = st + '|' + no; let turn = 0;
    if (m && m.a === 'jog') {
      const key = info.name + '|' + id, o = this.pend['j' + key]; this.pend['j' + key] = v;
      if (m.seq || m.abs) { if (o != null && (!m.abs || m.part === m.abs.on)) turn = (((v - o + 192) % 128) - 64) * (m.seq ? 360 / m.seq : m.abs.k / 2); }
      else { const r = Midi.rels.get(key), c = r ? r.c : 2; turn = (c === 64 ? v - 64 : v < 64 ? v : v - 128) / 2; }
    }
    const p = this.pend.get(id); this.pend.set(id, { type, st, no, v, m, turn: turn + (p ? p.turn : 0) });
    if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.flush(); });
  },
  flush() {
    let last = null;
    for (const p of this.pend.values()) {
      if (p.m && p.m.a.endsWith('Lsb')) continue; last = p; if (!p.m) continue;
      const a = p.m.a, k = this.spot(a, p.m.d, p.m.i), g = this.el(k), abs = MIDI_ABS.has(a) && p.type !== 0x90;
      if (abs) this.put(k, p.v / 127); else if (a === 'jog' && g) { this.spin[p.m.d] = (this.spin[p.m.d] + p.turn) % 3600; g.querySelector('.mv').style.transform = `rotate(${this.spin[p.m.d]}deg)`; }
      if (p.v > 0 || p.type !== 0x90) this.lamp(k);
      if (p.v > 0 || p.type !== 0x90) { const b = this.root.querySelector(`.cs-list [data-ml="${a === 'pad' && p.m.i < 4 ? 'hot' + (p.m.i + 1) : a}"]${p.m.d ? `[data-md="${p.m.d}"]` : ''}`); if (b) { b.classList.add('hit'); clearTimeout(b._t); b._t = setTimeout(() => b.classList.remove('hit'), 420); } }
    }
    this.pend.clear(); if (last) this.say(last);
  },
  say(p) {
    const el = $('#midiLast'); if (!el || (p.type === 0x90 && p.v === 0)) return;
    const m = p.m, t = m ? Midi.what(m) : `${p.type === 0xB0 ? 'CC' : p.type === 0xE0 ? 'Pitch bend' : 'Nota'} ${p.no}: nessun comando`;
    el.title = Midi.last; el.querySelector('span').textContent = t; el.querySelector('b').textContent = m && MIDI_ABS.has(m.a) && p.type !== 0x90 ? Math.round(p.v / 1.27) + '%' : '';
    el.className = 'cs-now on' + (m && m.d ? ' d' + m.d : '');
  },

  // ---------- stato, anche per la testata della sezione chiusa ----------
  devs() { // le porte in più della stessa console contano una volta sola
    const L = []; for (const i of Midi.inputs.values()) { const o = L.find((x) => (i.preset ? x.preset === i.preset : x.name === i.name)); if (o) { o.busy = o.busy || i.busy; o.out = o.out || i.out; } else L.push({ name: i.name, preset: i.preset, busy: i.busy, out: i.out, own: false }); }
    for (const d of L) d.own = [...Midi.maps.keys()].some((k) => k.startsWith('L:' + d.name + '|'));
    return L;
  },
  summary() {
    if (!Midi.access) return null; const L = this.devs(); if (!L.length) return null; const bad = L.find((d) => d.busy), un = L.find((d) => !d.preset && !d.own);
    return bad ? ['bad', 'Occupata da un altro programma'] : un ? ['wait', 'Da configurare'] : ['ok', L.map((d) => d.preset ? d.preset.name : d.name).join(', ')];
  },
  // cosa comanda ogni voce: "azione|deck" -> { t: scritta corta, full, own }
  bound() {
    const B = new Map(), add = (st, no, m, own, dev) => {
      if (m.part === 'lo' || m.a.endsWith('Lsb')) return; const a = m.a === 'pad' ? (m.i < 4 ? 'hot' + (m.i + 1) : null) : m.a; if (!a) return;
      const k = a + '|' + (m.d || ''), t = st >> 4; if (B.has(k) && !own) return;
      B.set(k, { t: t === 0xE ? 'Bend' : (t === 0xB ? 'CC ' : 'Nota ') + no, full: `${dev}, canale ${(st & 15) + 1}${own ? ', imparato da te' : ''}`, own });
    };
    for (const i of Midi.inputs.values()) if (i.preset) { Midi.index(i); for (const [k, m] of i.idx) add(k >> 8, k & 255, m, false, i.preset.name); }
    const on = new Set([...Midi.inputs.values()].map((i) => i.name));
    for (const [k, m] of Midi.maps) if (k.startsWith('L:')) { const p = k.slice(2).split('|'), no = +p.pop(), st = +p.pop(), n = p.join('|'); if (on.has(n)) add(st, no, m, true, n); }
    return B;
  },
  marks(B) { for (const k of B.keys()) { const [a, d] = k.split('|'), g = this.el(this.spot(a, d)); if (g) g.classList.add('m'); } },

  // ---------- disegno del pannello ----------
  render(msg) {
    const el = $('#midiPanel'); if (!el) return; this.root = el;
    const G = Midi.guide && Midi.access && !msg; Connect.focus(!!G);
    if (G) this.guide(el); else this.main(el, msg);
    if (Connect.body) Connect.heads(); // e la riga di stato della sezione
  },
  guide(el) {
    const G = Midi.guide, s = G.steps[G.i], n = G.steps.length, back = this.view === 'guide' && G.i < this.gi, moved = this.view !== 'guide' || G.i !== this.gi;
    if (this.view !== 'guide') {
      this.view = 'guide'; el.className = 'cs-guide';
      el.innerHTML = `<div class="mg-top"><span class="mg-w"></span><span class="mg-n"></span><button class="xclose" data-mg="0" title="Finisci qui" aria-label="Finisci qui"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
        <div class="mg-bar"><i></i></div>${this.svg()}<div class="mg-t" aria-live="polite"></div><div class="hint" id="midiCapN"></div>
        <div class="mg-btns"><button data-mg="-1">Indietro</button><button data-mg="1">Salta</button></div>`;
      el.querySelectorAll('[data-mg]').forEach((b) => b.onclick = () => +b.dataset.mg ? Midi.guideGo(+b.dataset.mg) : Midi.endGuide());
      this.sync();
    }
    this.gi = G.i;
    const q = (x) => el.querySelector(x), key = this.spot(s.a, s.d);
    el.style.setProperty('--c', s.d ? `var(--${s.d.toLowerCase()})` : '#fff');
    q('.mg-w').textContent = s.d ? 'Deck ' + s.d : s.hp ? 'Cuffia' : s.lib ? 'Libreria' : 'Mixer'; q('.mg-n').textContent = `${G.i + 1} di ${n}`;
    q('.mg-bar i').style.transform = `scaleX(${(G.i + 1) / n})`; q('[data-mg="-1"]').disabled = !G.i;
    // si accende ciò che la console ha già insegnato: a fine giro il disegno è tutto acceso
    const done = new Set(Object.keys(G.done).map((i) => this.spot(G.steps[i].a, G.steps[i].d)));
    for (const g of el.querySelectorAll('.ck')) { const k = g.dataset.k; g.classList.toggle('m', done.has(k)); g.classList.toggle('ask', k === key); }
    if (moved) this.gesture(s.a, key);
    if (moved) { const t = document.createElement('b'); t.textContent = s.t; t.className = back ? 'p' : 'n'; q('.mg-t').replaceChildren(t); }
    q('#midiCapN').textContent = Midi.inputs.size ? 'Se la tua console non ce l\'ha, premi Salta.' : 'Collega la console via USB.';
  },
  // il gesto da fare, disegnato sul comando: cerchi per premere, frecce per il verso in cui muovere. Va avanti finché non lo fai, il resto si abbassa
  gesture(a, k) {
    const svg = this.root.querySelector('.cs-svg'), g = this.el(k); if (!svg) return; const old = svg.querySelector('.gs'); if (old) old.remove(); svg.classList.toggle('asking', !!g); if (!g) return;
    const turn = a === 'jog' || MIDI_ABS.has(a) && a !== 'brake' || MIDI_ENC.has(a), b = (g.classList.contains('fd') ? g : g.querySelector('.f')).getBBox(), x = b.x + b.width / 2, y = b.y + b.height / 2, N = (v) => v.toFixed(1); let p = '';
    g.classList.toggle('tap', !turn);
    if (!turn) p = [0, 1].map((i) => `<rect class="rip" style="transform-origin:${N(x)}px ${N(y)}px;animation-delay:${i * 0.55}s" x="${N(b.x - 3)}" y="${N(b.y - 3)}" width="${N(b.width + 6)}" height="${N(b.height + 6)}" rx="${N(Math.min(b.width, b.height) / 2 + 3)}"/>`).join('');
    else if (g.classList.contains('xf')) p = `<path class="l" d="M${N(b.x - 5)} ${N(y - 4)}l-5 4l5 4"/><path class="r" d="M${N(b.x + b.width + 5)} ${N(y - 4)}l5 4l-5 4"/>`;
    else if (g.classList.contains('fd')) p = `<path class="u" d="M${N(x - 5)} ${N(b.y - 4)}l5-5l5 5"/><path class="d" d="M${N(x - 5)} ${N(b.y + b.height + 4)}l5 5l5-5"/>`;
    else { // manopole, rotelle e piatto: un arco con la punta
      const r = b.width / 2 + 5, c = r * 0.77, s = r * 0.64;
      p = `<path class="${a === 'jog' ? 'cw' : 'tw'}" style="transform-origin:${N(x)}px ${N(y)}px" d="M${N(x - c)} ${N(y - s)}A${N(r)} ${N(r)} 0 0 1 ${N(x + c)} ${N(y - s)}m-6.2 -.6l6.2 .6l.6 -6.2"/>`;
    }
    const e = document.createElementNS('http://www.w3.org/2000/svg', 'g'); e.setAttribute('class', 'gs'); e.innerHTML = p; svg.append(e);
    if (this.view === 'guide') this.zoom(svg, b);
  },
  // nella guida lo spazio è poco: il disegno si avvicina al comando da muovere, quanto basta per vederlo bene, e scorre da uno all'altro
  zoom(svg, b) {
    const w = svg.clientWidth, h = svg.clientHeight; if (!w || !h) return;
    const H = Math.min(168, Math.max(b.height + 30, h / 1.3)), W = Math.min(372, Math.max(b.width + 40, H * w / h)), at = (v, V, M) => Math.max(0, Math.min(M - V, v - V / 2));
    const to = [at(b.x + b.width / 2, W, 372), at(b.y + b.height / 2, H, 168), W, H], V = svg.viewBox.baseVal, from = [V.x, V.y, V.width, V.height], t0 = performance.now(), id = this.zid = (this.zid || 0) + 1;
    const set = (k) => svg.setAttribute('viewBox', to.map((v, i) => (from[i] + (v - from[i]) * k).toFixed(2)).join(' '));
    if (matchMedia('(prefers-reduced-motion:reduce)').matches) return set(1);
    const go = (t) => { if (id !== this.zid || !svg.isConnected) return; const k = Math.min(1, Math.max(0, (t - t0) / 380)); set(1 - (1 - k) ** 3); if (k < 1) requestAnimationFrame(go); };
    requestAnimationFrame(go);
  },
  main(el, msg) {
    this.view = 'main'; el.className = 'cs-main'; el.style.removeProperty('--c');
    const L = this.devs(), on = !!Midi.access, un = L.some((d) => !d.preset && !d.own), learn = Midi.learn; let h = '';
    if (msg || (!on && Midi.blockedHere())) { el.innerHTML = `<div class="hint warn">${msg || Midi.blockedMsg()}</div>${on || !Midi.supported() || Midi.blockedHere() ? '' : '<button id="midiOn">Riprova</button>'}`; return this.wire(el); }
    if (!on) h = `${this.svg()}<div class="hint">Collega la console via USB e attivala: se la conosco è pronta da sola, altrimenti la configuriamo insieme.</div><button id="midiOn" class="primary">Attiva le console MIDI</button>`;
    else if (!L.length) h = `${this.svg()}<div class="cs-dev"><b>Nessuna console</b><span>Collegala via USB: la riconosco da sola.</span></div>`;
    else {
      // una sola console e tutto a posto: il nome è già nella testata
      if (L.length > 1 || L[0].busy || un) for (const d of L) h += `<div class="cs-dev mdev"><b>${escapeHtml(d.preset ? d.preset.name : d.name)}</b><span class="${d.busy ? 'bad' : ''}">${d.busy ? 'La sta usando un altro programma: chiudilo e ricollega la console' : d.preset ? 'Mappata in automatico' : d.own ? 'Configurata da te' : 'Non la conosco ancora: configurala in pochi minuti'}</span></div>`;
      h += AudioOut.html() + this.svg() + `<div class="cs-now" id="midiLast"><span>${learn ? this.ask(learn) : 'Muovi un comando: lo vedi qui'}</span><b id="${learn ? 'midiCapN' : ''}"></b></div>`;
      h += this.duo(L);
      h += `<button id="midiGuide" class="${un ? 'primary' : 'cs-wide'}">Configura passo per passo</button>`;
      h += `<div class="seg am-seg" id="csTabs" role="group" aria-label="Comandi">${this.TABS.map(([k, t]) => `<button data-t="${k}" class="${k === this.tab ? 'on' : ''}" aria-pressed="${k === this.tab}">${t}</button>`).join('')}</div>${this.list()}`;
    }
    if (on) {
      const sw = (id, t, tip, v) => `<label class="toggle cs-row" title="${tip}"><span>${t}</span><input type="checkbox" id="${id}" ${v ? 'checked' : ''}><span class="sw"></span></label>`;
      h += '<div class="cs-opts">' + sw('midiInv', 'Inverti il pitch', 'Se il cursore del pitch va al contrario', Midi.invertPitch) + sw('midiSoft', 'Aggancio morbido', 'Fader e pitch non fanno saltare il suono se a schermo il valore è diverso', Midi.soft) + (L.some((d) => d.out) ? sw('midiLed', 'Luci dei tasti', 'Accende i tasti sulla console', Midi.lights) : '');
      if (L.length) h += Midi.calib ? `<div class="cs-row cs-cal"><span>Gira un piatto di un giro esatto, poi premi Fatto. Tacche: <b id="jogN">0</b></span><button id="jogCal" class="primary">Fatto</button></div>` : '<div class="cs-row" title="Fa corrispondere un giro del piatto a un giro del disco: serve per uno scratch preciso"><span>Piatto per lo scratch</span><button id="jogCal">Calibra</button></div>';
      if (L.length) h += '<div class="cs-row" title="I numeri mandati da ciò che hai mosso: servono per correggere una mappa"><span>Comandi sentiti</span><button id="midiRep">Copia</button></div>';
      if ([...Midi.maps.keys()].some((k) => k.startsWith('L:'))) h += '<div class="cs-row"><span>Comandi imparati</span><button id="midiClear">Cancella</button></div>';
      h += '</div>';
    }
    el.innerHTML = h; this.marks(L.length ? this.bound() : new Map()); this.sync();
    if (learn) { const k = this.spot(learn.a, learn.d), g = this.el(k); if (g) g.classList.add('ask'); this.gesture(learn.a, k); }
    this.wire(el);
  },
  ask(l) { return `${l.a === 'jog' ? 'Gira il piatto in avanti di un giro' : MIDI_ABS.has(l.a) && l.a !== 'brake' ? 'Muovi da un estremo all\'altro' : 'Premi sulla console'}: ${escapeHtml(l.label)}`; },
  chip(B, a, d) {
    const b = B.get(a + '|' + d), l = Midi.learn, on = l && l.a === a && (l.d || '') === d, t = this.name(a) + (d ? ', deck ' + d : ''); return `<button data-ml="${a}" ${d ? `data-md="${d}"` : ''} class="${on ? 'ask' : b ? 'm' : ''}" title="${escapeHtml(on ? 'Annulla' : b ? b.full + '. Clicca per cambiarlo' : 'Clicca, poi muovi il comando sulla console')}" aria-label="${escapeHtml(t + ': ' + (on ? 'in ascolto' : b ? b.t : 'da imparare'))}">${on ? 'Annulla' : b ? b.t : 'Impara'}</button>`;
  },
  // controllo back to back: il tasto che porta un lato della console sui dischi del socio e lo riporta sui propri
  duo(L) {
    if (!L.length) return ''; const B = this.bound(), w = Jam.on ? escapeHtml(Jam.mate) : '', own = ['A', 'B'].some((d) => (B.get('mate|' + d) || {}).own), I = [...Midi.inputs.values()].filter((i) => i.preset);
    const key = own ? 'Il tasto che hai scelto' : I.some((i) => i.preset === MIDI_PRIME2) ? '<b>SLIP</b>' : I.some((i) => Midi.layers(i)) ? 'Il tasto dei deck 3 e 4' : '';
    return `<div class="cs-list cs-duo"><div class="cs-dt">Controllo back to back</div><p>In jam ognuno comanda i suoi dischi. ${key ? `${key} passa quel lato della console ai dischi ${w ? 'di ' + w : 'del socio'}, e premendolo di nuovo torni ai tuoi.` : `Scegli un tasto che non usi per passare, un lato alla volta, ai dischi ${w ? 'di ' + w : 'del socio'} e tornare ai tuoi. Senza tasto, tocca il deck sullo schermo.`}</p><div class="cs-row"><span>Lato sinistro e destro</span>${this.chip(B, 'mate', 'A') + this.chip(B, 'mate', 'B')}</div></div>`;
  },
  list() {
    const B = this.bound(), T = this.TABS.find((t) => t[0] === this.tab), used = new Set(['mate', ...this.TABS.flatMap((t) => t[2])]), one = new Set(MIDI_GLOBAL.map((x) => x[0]));
    const all = T[2].length ? T[2] : [...MIDI_ACTIONS.map((x) => x[0]), 'pfl', 'hpvol', 'hpmix', ...MIDI_GLOBAL.map((x) => x[0])].filter((a) => !used.has(a)), chip = (a, d) => this.chip(B, a, d);
    return `<div class="cs-list ${all.every((a) => one.has(a) || MIDI_ONE.has(a)) ? 'one' : ''}">${T[0] === 'etc' ? '' : '<div class="cs-h"><span></span><i class="a">A</i><i class="b">B</i></div>'}${all.map((a) => `<div class="cs-row"><span>${this.name(a)}</span>${one.has(a) || MIDI_ONE.has(a) ? chip(a, '') : chip(a, 'A') + chip(a, 'B')}</div>`).join('')}</div>`;
  },
  relist() { const o = this.root.querySelector('.cs-list:not(.cs-duo)'); if (!o) return; o.outerHTML = this.list(); this.wireList(); },
  wireList() {
    this.root.querySelectorAll('[data-ml]').forEach((b) => b.onclick = () => {
      const a = b.dataset.ml, d = b.dataset.md || null, l = Midi.learn;
      if (l && l.a === a && (l.d || null) === d) return this.cancel();
      Midi.startLearn(a, d, this.name(a) + (d ? ', deck ' + d : ''));
    });
  },
  cancel() { if (!Midi.learn || Midi.guide) return false; Midi.arm(null); this.render(); return true; },
  wire(el) {
    const on = (id, f) => { const b = el.querySelector('#' + id); if (b) b[b.type === 'checkbox' ? 'onchange' : 'onclick'] = () => f(b); };
    on('midiOn', () => Midi.init(true)); on('midiDl', () => Midi.download()); on('midiGuide', () => Midi.startGuide()); on('jogCal', () => Midi.calibrate());
    on('midiRep', () => navigator.clipboard.writeText(Midi.report()).then(() => toast(`Copiati ${Midi.seen.size} comandi: incollali in chat`), () => toast('Copia non riuscita')));
    on('midiInv', (b) => { Midi.invertPitch = b.checked; Midi.save(); }); on('midiSoft', (b) => { Midi.soft = b.checked; Midi.save(); }); on('midiLed', (b) => { Midi.lights = b.checked; Midi.save(); Midi.leds(); });
    on('midiClear', (b) => { if (b.dataset.sure) return Midi.clearLearned(); b.dataset.sure = 1; b.textContent = 'Cancella tutto?'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Cancella'; }, 3000); });
    const T = el.querySelector('#csTabs'); if (T) T.onclick = (e) => { const b = e.target.closest('[data-t]'); if (!b) return; this.tab = b.dataset.t; T.querySelectorAll('[data-t]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); this.relist(); };
    this.wireList();
  }
};
