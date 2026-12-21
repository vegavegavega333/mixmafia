// ======================= Console MIDI =======================
// Web MIDI: quando colleghi una console la riconosce dal nome e la mappa da sola.
// Le console sconosciute si configurano con "Impara" (MIDI learn). Le mappature imparate restano salvate.
const MIDI_ACTIONS = [
  ['play', 'Play / pausa'], ['cue', 'Cue'], ['sync', 'Sync'], ['rate', 'Pitch (tempo)'], ['jog', 'Jog wheel'],
  ['fader', 'Volume canale'], ['trim', 'Gain'], ['hi', 'EQ alti'], ['mid', 'EQ medi'], ['low', 'EQ bassi'], ['filter', 'Filtro'],
  ['hot1', 'Hot cue 1'], ['hot2', 'Hot cue 2'], ['hot3', 'Hot cue 3'], ['hot4', 'Hot cue 4'], ['loop', 'Loop 4 beat'], ['load', 'Carica brano selezionato'],
  ['touch', 'Piatto: tocco (scratch)'], ['fxsel', 'Rotella: scegli effetto'], ['fxon', 'Effetto on/off'], ['fxamt', 'Quantità effetto'],
  ['rollsel', 'Rotella: scegli roll'], ['roll', 'Roll (tieni premuto)'], ['loopoff', 'Esci dal loop'], ['brake', 'Stop vinile (tasto o manopola)'], ['bpmback', 'BPM originale piano piano']
];
const MIDI_GLOBAL = [['xf', 'Crossfader'], ['automix', 'Avvia/ferma Automix'], ['mixnow', 'Mixa ora'], ['fxswitch', 'Switch con effetto'], ['livemash', 'Mashup live']];
const Midi = {
  access: null, turn: {}, calib: null, inputs: new Map(), maps: new Map(), learn: null, msb: new Map(), invertPitch: false, last: '',
  supported() { return !!navigator.requestMIDIAccess; },
  // la pagina è dentro un riquadro che non permette il MIDI (es. anteprima/link condiviso)?
  blockedHere() {
    try { const fp = document.permissionsPolicy || document.featurePolicy; if (fp && fp.allowsFeature && !fp.allowsFeature('midi')) return true; } catch (e) { }
    return false;
  },
  // scarica la pagina stessa: aperta da file in Chrome/Edge il MIDI funziona
  download() {
    const html = window.__MM_SRC || ('<!DOCTYPE html>\n' + document.documentElement.outerHTML);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' })); a.download = 'MixMafia.html';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  },
  blockedMsg() { return 'In questo link il browser non lascia usare le console MIDI (la pagina è aperta dentro un riquadro protetto). Scarica MixMafia e aprilo con Chrome o Edge: lì la console viene riconosciuta da sola. <button id="midiDl" class="big" style="margin-top:8px">Scarica MixMafia</button>'; },
  async init(fromUser) {
    if (!this.supported()) { this.renderPanel('Il tuo browser non supporta le console MIDI. Usa Chrome o Edge, oppure l\'app desktop di MixMafia.'); return false; }
    if (this.access) { this.scan(); return true; }
    if (this.blockedHere()) { this.renderPanel(this.blockedMsg()); return false; }
    try {
      // se il permesso non arriva mai (riquadri senza prompt) non resta appeso
      this.access = await Promise.race([navigator.requestMIDIAccess({ sysex: false }), new Promise((_, rj) => setTimeout(() => rj(new Error('timeout')), 8000))]);
    } catch (e) {
      const framed = (() => { try { return window.top !== window; } catch (x) { return true; } })();
      this.renderPanel(framed ? this.blockedMsg() : (fromUser ? 'Accesso alle console MIDI negato. Consenti l\'accesso MIDI dall\'icona accanto all\'indirizzo, poi riprova.' : ''));
      return false;
    }
    const saved = await DB.get('meta', '__midi');
    if (saved) { this.turn = saved.turn || {}; this.invertPitch = !!saved.invertPitch; for (const [k, v] of Object.entries(saved.learned || {})) this.maps.set('L:' + k, v); }
    this.access.onstatechange = () => this.scan(true);
    this.scan(false);
    return true;
  },
  save() {
    const learned = {};
    for (const [k, v] of this.maps) if (k.startsWith('L:')) learned[k.slice(2)] = v;
    DB.put('meta', '__midi', { invertPitch: this.invertPitch, learned, turn: this.turn });
  },
  // trova il preset dal nome della porta MIDI (es. "DDJ-FLX4", "DJControl Inpulse 200 MIDI 1", "MC7000")
  findPreset(portName) {
    const words = ' ' + (portName || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
    const flat = words.replace(/ /g, '');
    let best = null, bs = 0, bh = 0;
    for (const p of MIDI_PRESETS) {
      const toks = p.match;
      const hit = toks.filter(t => words.includes(' ' + t + ' ') || (t.length >= 4 && /\d/.test(t) && flat.includes(t))).length;
      const s = hit / toks.length;
      if (s >= 0.75 && (hit > bh || (hit === bh && s > bs))) { bs = s; bh = hit; best = p; }
    }
    return best;
  },
  scan(announce) {
    if (!this.access) return;
    const seen = new Set();
    for (const inp of this.access.inputs.values()) {
      seen.add(inp.id);
      if (this.inputs.has(inp.id)) continue;
      const preset = this.findPreset(inp.name);
      const info = { input: inp, name: inp.name, preset };
      this.inputs.set(inp.id, info);
      inp.onmidimessage = (e) => this.onMsg(info, e.data);
      if (announce !== false) toast(preset ? `Console collegata: ${preset.name}. Mappata in automatico.` : `Console collegata: ${inp.name}. Non la conosco ancora: usa "Impara" nel pannello Console.`, 5000);
    }
    for (const id of [...this.inputs.keys()]) if (!seen.has(id)) { const i = this.inputs.get(id); this.inputs.delete(id); toast('Console scollegata: ' + i.name); }
    this.renderPanel();
  },
  lookup(info, st, no) {
    const k = info.name + '|' + st + '|' + no;
    if (this.maps.has('L:' + k)) return this.maps.get('L:' + k);
    if (info.preset) {
      if (!info.idx) { info.idx = new Map(); for (const m of info.preset.map) info.idx.set(m[0] * 256 + m[1], { a: m[2], d: m[3] || null }); }
      return info.idx.get(st * 256 + no) || null;
    }
    return null;
  },
  onMsg(info, data) {
    let [st, no, v] = data; if (data.length < 3) v = 0;
    let type = st & 0xF0;
    if (type === 0x80) { type = 0x90; st = 0x90 | (st & 0x0F); v = 0; } // note-off come note-on a velocità 0
    if (type !== 0x90 && type !== 0xB0 && type !== 0xE0) return;
    this.last = `${info.name}: ${type === 0xB0 ? 'CC' : type === 0xE0 ? 'Pitch bend' : 'Nota'} ${no} (canale ${(st & 0x0F) + 1}) = ${v}`;
    const lastEl = $('#midiLast'); if (lastEl) lastEl.textContent = this.last;
    if (this.learn) {
      if (type === 0x90 && v === 0) return; // aspetta la pressione, non il rilascio
      const L = this.learn; this.learn = null;
      this.maps.set('L:' + info.name + '|' + st + '|' + no, { a: L.a, d: L.d });
      this.save(); toast(`Imparato: ${L.label}`); this.renderPanel(); return;
    }
    const m = this.lookup(info, st, no); if (!m) return;
    resumeAudio();
    let a = m.a; const d = m.d ? decks[m.d] : focusDeck;
    // valori continui: 7 bit, o 14 bit quando arriva anche il byte basso (LSB)
    if (a.endsWith('Lsb')) {
      const base = a.slice(0, -3), key = info.name + base + (m.d || '');
      const hi = this.msb.get(key); if (hi == null) return;
      return this.cont(base, d, m.d, (hi * 128 + v) / 16383);
    }
    if (type === 0xE0) return this.cont(a, d, m.d, (v * 128 + no) / 16383);
    if (['fader', 'trim', 'hi', 'mid', 'low', 'filter', 'rate', 'xf', 'fxamt'].includes(a) || (a === 'brake' && type === 0xB0)) {
      this.msb.set(info.name + a + (m.d || ''), v);
      return this.cont(a, d, m.d, v / 127);
    }
    if (a === 'jog') return this.jog(d, v, info);
    // comandi da tenere premuti: serve anche il rilascio
    if (a === 'touch') { if (v > 0) Hands.scratchStart(d); else Hands.scratchEnd(d); return; }
    if (a === 'roll') return Hands.roll(d, v > 0);
    if (a === 'fxon') return v > 0 ? Hands.fxDown(d) : Hands.fxUp(d);
    // rotelle: valore relativo; se è un tasto passa al successivo
    if (a === 'fxsel' || a === 'rollsel') {
      const k = type === 0xB0 ? Math.sign(this.rel(v)) : v > 0 ? 1 : 0, h = Hands.S[d.id]; if (!k) return;
      if (a === 'fxsel') Hands.setFx(d, h.fx.sel + k); else Hands.setRoll(d, type === 0xB0 ? h.roll + k : (h.roll + 1) % HAND_ROLLS.length); return;
    }
    if (type === 0x90 && v === 0) { if (a === 'cue' && d._midiCueHeld) { d._midiCueHeld = false; } return; } // rilascio
    switch (a) {
      case 'play': d.toggle(); break;
      case 'cue': d.cueBtn(); break;
      case 'sync': d.syncBtn(); break;
      case 'hot1': case 'hot2': case 'hot3': case 'hot4': d.hotCue(+a.slice(3) - 1, false); break;
      case 'loop': d.loop ? d.exitLoop() : d.setLoop(4); updateDeckUI(d); break;
      case 'load': if (lib.sel) d.load(lib.sel); else toast('Seleziona un brano in libreria'); break;
      case 'automix': Automix.toggle(); break;
      case 'mixnow': Automix.mixNow(); break;
      case 'fxswitch': Automix.fxSwitch(Automix.fxChoice); break;
      case 'loopoff': if (v > 0) Hands.loopOff(d); break;
      case 'bpmback': if (v > 0) Hands.bpmBack(d); break;
      case 'brake': Hands.brakeStep(d); break;
      case 'livemash': if (v > 0) LiveMash.toggle(); break;
    }
  },
  cont(a, d, id, x) {
    x = clamp(x, 0, 1);
    switch (a) {
      case 'xf': setXfader(x); break;
      case 'fxamt': Hands.setAmt(d, x); break;
      case 'brake': Hands.setBrake(d, x * x * 4); break;
      case 'fader': mixerSet(id || d.id, 'fader', x); break;
      case 'trim': case 'hi': case 'mid': case 'low': case 'filter': {
        let v = x * 2 - 1; if (Math.abs(v) < 0.03) v = 0; // centro con un po' di zona morta
        mixerSet(id || d.id, a, v); break;
      }
      case 'rate': {
        let v = (this.invertPitch ? -1 : 1) * (x * 2 - 1); if (Math.abs(v) < 0.01) v = 0;
        // stessa convenzione delle mappature di riferimento: valore basso = più veloce
        const r = 1 - v * d.range; d.syncOn = false; d.rateNow = r; d.setRate(r); updateDeckUI(d); break;
      }
    }
  },
  // jog: valori relativi, centrati su 64 (Pioneer) o in complemento a due (Numark, Hercules)
  rel(v) { return v >= 44 && v <= 84 ? v - 64 : v < 64 ? v : v - 128; },
  jog(d, v, info) {
    const delta = this.rel(v);
    if (this.calib) { this.calib.n += delta; this.calib.name = info.name; const c = $('#jogN'); if (c) c.textContent = Math.abs(this.calib.n); return; }
    if (!delta || !d.buffer) return;
    // mano sul piatto: scratch. Tacche per giro misurate con "Calibra piatto" (720 se non è stato fatto)
    if (d.scr) return Hands.scratchMove(d, delta / ((info && this.turn[info.name]) || 720) * TURN);
    if (d.playing) {
      // spinta come sul piatto: ogni tacca sposta il brano di ~0,8 ms, qualunque sia la velocità con cui giri
      // (la console manda più o meno messaggi a seconda della velocità). Lo spostamento si fa con un pitch bend
      // breve e morbido, poi il tempo torna esattamente quello di prima.
      d._jogS = clamp((d._jogS || 0) + delta * 0.0008, -0.25, 0.25);
      if (!d._jogBase) d._jogBase = d.rate;
      if (!d._jogLoop) {
        let last = performance.now();
        d._jogLoop = setInterval(() => {
          const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
          if (!d.playing || Math.abs(d._jogS) < 0.0002) { clearInterval(d._jogLoop); d._jogLoop = null; if (d._jogBase) d.setRate(d._jogBase); d._jogBase = null; d._jogS = 0; return; }
          const e = clamp(d._jogS / 0.06, -0.1, 0.1);
          d.setRate(d._jogBase * (1 + e)); d._jogS -= d._jogBase * e * dt;
        }, 10);
      }
    } else {
      const step = d.a ? d.a.beatLen / 32 : 0.01;
      d.pausedPos = clamp(d.pausedPos + delta * step, 0, d.buffer.duration - 0.05); d.cue = d.pausedPos; updateDeckLive && updateDeckLive(d);
    }
  },
  calibrate() {
    if (!this.calib) { this.calib = { n: 0 }; this.renderPanel(); return; }
    const c = this.calib, n = Math.abs(c.n); this.calib = null;
    if (n >= 24) { this.turn[c.name] = n; this.save(); toast(`Piatto calibrato: ${n} tacche per giro`); } else toast('Il piatto non ha mandato dati: controlla che "Jog wheel" sia mappato');
    this.renderPanel();
  },
  startLearn(a, d, label) { this.learn = { a, d, label }; this.renderPanel(); },
  clearLearned() { for (const k of [...this.maps.keys()]) if (k.startsWith('L:')) this.maps.delete(k); this.save(); this.renderPanel(); toast('Mappature imparate cancellate'); },
  renderPanel(msg) {
    const el = $('#midiPanel'); if (!el) return;
    const devs = [...this.inputs.values()];
    let h = '';
    if (msg) h += `<div class="hint warn">${msg}</div>`;
    if (!this.access && !msg && this.blockedHere()) h += `<div class="hint warn">${this.blockedMsg()}</div>`;
    else if (!this.access) h += `<button id="midiOn" class="big">Attiva le console MIDI</button><div class="hint">Il browser ti chiederà il permesso di usare i dispositivi MIDI.</div>`;
    else if (!devs.length) h += '<div class="hint">Nessuna console collegata. Collegala via USB: la riconosco da sola.</div>';
    for (const i of devs) h += `<div class="mdev"><b>${escapeHtml(i.name)}</b><span class="${i.preset ? 'ok' : 'hint'}">${i.preset ? 'Mappata in automatico (' + escapeHtml(i.preset.name) + ')' : 'Non riconosciuta: usa Impara qui sotto'}</span></div>`;
    if (this.access) {
      h += `<div class="hint" id="midiLast">${escapeHtml(this.last || 'Muovi un controllo della console per vederlo qui.')}</div>`;
      h += `<label class="hint"><input type="checkbox" id="midiInv" ${this.invertPitch ? 'checked' : ''}> inverti il pitch (se il cursore va al contrario)</label>`;
      h += this.calib ? `<div class="hint"><b>Gira un piatto di un giro esatto, senza fermarti, poi premi Fatto.</b> Tacche: <span id="jogN">0</span></div><button id="jogCal" class="big">Fatto</button>` : '<button id="jogCal" title="Fa corrispondere un giro del piatto a un giro del disco: serve per uno scratch preciso">Calibra piatto per lo scratch</button>';
      h += `<div class="sideh">Impara (MIDI learn)</div><div class="hint">${this.learn ? `<b>Ora muovi o premi sulla console il controllo per: ${escapeHtml(this.learn.label)}</b>` : 'Clicca un comando, poi muovi il controllo sulla console.'}</div>`;
      h += '<div class="mlearn">' + ['A', 'B'].map(id => `<div><div class="hint">Deck ${id}</div>` + MIDI_ACTIONS.map(([a, l]) => `<button data-ml="${a}" data-md="${id}" class="${this.learn && this.learn.a === a && this.learn.d === id ? 'on' : ''}">${l}</button>`).join('') + '</div>').join('') +
        `<div><div class="hint">Generale</div>` + MIDI_GLOBAL.map(([a, l]) => `<button data-ml="${a}" class="${this.learn && this.learn.a === a ? 'on' : ''}">${l}</button>`).join('') + `<button id="midiClear">Cancella imparati</button></div></div>`;
    }
    h += '<div class="hint foot">Display e jog HD di alcuni modelli (HID) arrivano con l\'app desktop.</div>';
    el.innerHTML = h;
    const on = $('#midiOn'); if (on) on.onclick = () => this.init(true);
    const dl = $('#midiDl'); if (dl) dl.onclick = () => this.download();
    const jc = $('#jogCal'); if (jc) jc.onclick = () => this.calibrate();
    const inv = $('#midiInv'); if (inv) inv.onchange = () => { this.invertPitch = inv.checked; this.save(); };
    const cl = $('#midiClear'); if (cl) cl.onclick = () => this.clearLearned();
    el.querySelectorAll('[data-ml]').forEach(b => b.onclick = () => this.startLearn(b.dataset.ml, b.dataset.md || null, (b.dataset.md ? 'Deck ' + b.dataset.md + ' · ' : '') + b.textContent));
  }
};
