// ======================= Console MIDI =======================
// Web MIDI: quando colleghi una console la riconosce dal nome e la mappa da sola.
// Le console sconosciute si configurano con "Impara" (MIDI learn). Le mappature imparate restano salvate.
const MIDI_ACTIONS = [
  ['play', 'Play / pausa'], ['cue', 'Cue'], ['sync', 'Sync'], ['rate', 'Pitch (tempo)'], ['jog', 'Jog wheel'],
  ['fader', 'Volume canale'], ['trim', 'Gain'], ['hi', 'EQ alti'], ['mid', 'EQ medi'], ['low', 'EQ bassi'], ['filter', 'Filtro'],
  ['hot1', 'Hot cue 1'], ['hot2', 'Hot cue 2'], ['hot3', 'Hot cue 3'], ['hot4', 'Hot cue 4'], ['loop', 'Loop acceso/spento'], ['loopsel', 'Rotella: lunghezza del loop'], ['load', 'Carica brano selezionato'],
  ['touch', 'Piatto: tocco (scratch)'], ['fxsel', 'Rotella: scegli effetto'], ['fxok', 'Rotella premuta: conferma effetto'], ['fxon', 'Effetto on/off'], ['fxamt', 'Quantità effetto'],
  ['rollsel', 'Rotella: scegli roll'], ['roll', 'Roll (tieni premuto)'], ['loopoff', 'Esci dal loop, o chiudilo (LOOP OUT)'], ['brake', 'Stop vinile (tasto o manopola)'], ['bpmback', 'BPM originale'], ['keylock', 'Blocca la tonalità'],
  ['jumpb', 'Salta indietro di 4 beat'], ['jumpf', 'Salta avanti di 4 beat'], ['bendm', 'Rallenta finché tieni premuto'], ['bendp', 'Accelera finché tieni premuto'], ['vinyl', 'Vinile: il tocco fa lo scratch'], ['fxbeat', 'Rotella: tempo dell\'effetto'],
  ['loopin', 'Inizio del loop (LOOP IN)'], ['censor', 'Al contrario finché tieni premuto (CENSOR)'], ['skipb', 'Torna all\'inizio del brano'], ['skipf', 'Carica il brano dopo in elenco'], ['shift', 'Shift: col pad cancella l\'hot cue'], ['mate', 'Controllo back to back']
];
const MIDI_GLOBAL = [['xf', 'Crossfader'], ['automix', 'Avvia/ferma Automix'], ['mixnow', 'Mixa ora'], ['whole', 'Lascia finire il brano'], ['fxswitch', 'Switch con effetto'], ['browse', 'Rotella: scorri i brani'], ['loadfree', 'Carica sul deck libero'], ['listprev', 'Playlist precedente'], ['listnext', 'Playlist successiva'], ['view', 'Ingrandisci la libreria'], ['bank', 'In B2B: i tuoi due deck o i due del socio']];
// comandi di un deck che valgono anche sui deck del socio in B2B (li esegue il suo PC) e, tra questi, quelli da tenere premuti
const MIDI_DECK = new Set(['play', 'cue', 'sync', 'hot1', 'hot2', 'hot3', 'hot4', 'loop', 'loopsel', 'fxsel', 'rollsel', 'roll', 'fxon', 'loopoff', 'loopin', 'brake', 'bpmback', 'keylock', 'jumpb', 'jumpf', 'bendm', 'bendp', 'fxbeat', 'censor', 'skipb', 'pad']);
const MIDI_HOLD = new Set(['touch', 'roll', 'fxon', 'cue', 'bendm', 'bendp', 'pad', 'censor', 'shift']);
const MIDI_ENC = new Set(['fxsel', 'rollsel', 'loopsel', 'fxbeat', 'browse']); // rotelle senza fine corsa
// la cuffia sta insieme: i tasti dei due deck e le due manopole (sulle console CUE/MIX e PHONES LEVEL)
const MIDI_PHONES = [['pfl', 'Ascolta deck A', 'A'], ['pfl', 'Ascolta deck B', 'B'], ['hpvol', 'Volume cuffia'], ['hpmix', 'Bilanciamento deck / master']];
// comandi che portano un valore assoluto (manopole e cursori)
const MIDI_ABS = new Set(['fader', 'trim', 'hi', 'mid', 'low', 'filter', 'rate', 'xf', 'fxamt', 'brake', 'hpvol', 'hpmix']);
const MIDI_PICK = { fader: 'Volume', trim: 'Gain', hi: 'Alti', mid: 'Medi', low: 'Bassi', filter: 'Filtro', rate: 'Pitch', xf: 'Crossfader', hpvol: 'Volume cuffia', hpmix: 'Bilanciamento cuffia' };
const MIDI_ONE = new Set(['xf', 'hpvol', 'hpmix']); // uno solo per tutta la console, non per deck
// configurazione guidata: i comandi si chiedono in quest'ordine, prima per il deck A poi per il B
const MIDI_GUIDE = [
  ['play', 'Premi PLAY'], ['cue', 'Premi CUE'], ['sync', 'Premi SYNC'], ['jog', 'Gira il piatto in avanti di un giro intero'],
  ['rate', 'Muovi il pitch da un estremo all\'altro'], ['fader', 'Muovi il volume del canale da un estremo all\'altro'],
  ['trim', 'Gira il gain (trim) da un estremo all\'altro'], ['hi', 'Gira gli alti da un estremo all\'altro'], ['mid', 'Gira i medi da un estremo all\'altro'], ['low', 'Gira i bassi da un estremo all\'altro'], ['filter', 'Gira il filtro da un estremo all\'altro'],
  ['hot1', 'Premi il pad 1 (hot cue)'], ['hot2', 'Premi il pad 2'], ['hot3', 'Premi il pad 3'], ['hot4', 'Premi il pad 4'], ['loop', 'Premi il tasto del loop'], ['load', 'Premi il tasto che carica il brano'], ['pfl', 'Premi il tasto della cuffia, vicino al volume del canale']
];
// pad a 8: cosa fanno dipende dal tasto sopra (HOT CUE, LOOP, ROLL, SLICER = suoni di kit.js). Il valore è il colore: due bit a testa per rosso, verde e blu
const MIDI_PADS = { cue: 56, loop: 12, roll: 35, snd: 51 };
// Denon DJ Prime 2 in modalità computer. Numeri presi dalle assegnazioni della console (JC16) in Engine OS; le stesse tabelle
// di Prime 4 e Prime GO coincidono con le mappature provate su quelle console. Da confermare sulla Prime 2 vera.
// Quinto elemento: hi = numero del primo byte (qui il secondo non è +32), on/off = valori delle luci (1 = fioca).
const MIDI_PRIME2 = (() => {
  const dim = { off: 1 }, m = [[0x9F, 1, 'load', 'A', dim], [0x9F, 2, 'load', 'B', dim], [0x9F, 3, 'listprev'], [0x9F, 4, 'listnext'], [0xBF, 5, 'browse'], [0x9F, 6, 'loadfree'], [0x9F, 7, 'view'], [0xBF, 12, 'hpmix'], [0xBF, 13, 'hpvol'], [0xBF, 14, 'xf']];
  ['A', 'B'].forEach((d, i) => {
    const n = 0x92 + i, c = 0xB2 + i, xn = 0x90 + i, xc = 0xB0 + i, fn = 0x94 + i, fc = 0xB4 + i;
    m.push([n, 8, 'sync', d, dim], [n, 9, 'cue', d, dim], [n, 10, 'play', d, dim], [n, 6, 'jumpb', d], [n, 7, 'jumpf', d], [n, 1, 'censor', d], [n, 4, 'skipb', d], [n, 5, 'skipf', d], [n, 28, 'shift', d, dim], [n, 37, 'loopin', d, dim], [n, 29, 'bendm', d], [n, 30, 'bendp', d],
      [n, 34, 'keylock', d, dim], [n, 35, 'vinyl', d, dim], [n, 36, 'mate', d, dim], [n, 38, 'loopoff', d], [n, 39, 'loop', d, dim], [c, 32, 'loopsel', d], [c, 37, 'brake', d],
      [n, 33, 'touch', d], [c, 0x4D, 'jog', d, { seq: 1000 }], [c, 0x1F, 'rate', d, { fine: true }], [c, 0x4B, 'rateLsb', d, { hi: 0x1F }],
      [xc, 3, 'trim', d], [xc, 4, 'hi', d], [xc, 6, 'mid', d], [xc, 8, 'low', d], [xc, 11, 'filter', d], [xc, 14, 'fader', d], [xn, 13, 'pfl', d, dim],
      [fn, 6, 'fxon', d, dim], [fc, 33, 'fxsel', d], [fn, 7, 'fxok', d], [fc, 34, 'fxbeat', d], [fc, 4, 'fxamt', d, { any: true }]);
    ['cue', 'loop', 'roll', 'snd'].forEach((k, j) => m.push([n, 11 + j, 'pads', d, { mode: k, on: MIDI_PADS[k], off: 21 }]));
    for (let k = 0; k < 8; k++) m.push([n, 15 + k, 'pad', d, { i: k }]);
  });
  // livelli dei canali: CC 10 sui canali del mixer, undici gradini con le soglie in dB scritte nelle assegnazioni della console
  const vu = { A: 0xB0, B: 0xB1, cc: 10, db: [-34, -31, -27, -22, -21, -19, -15, -9.5, -4.9, 0, 15], v: [14, 27, 40, 53, 66, 79, 92, 105, 117, 127, 127] };
  return { name: 'Denon DJ Prime 2', vu, audio: { name: 'Prime 2', re: /prime[\s_-]*2(?![\d.])|jc16/i, mix: true, by: 'Denon', cm: true, driver: 'https://cdn.inmusicbrands.com/denondj/Prime2/Install-DENON-DJ-PRIME-2-1_0_3.exe' }, match: [], re: /(^|[^a-z0-9])prime[\s_-]*2(?![\d.])|jc16/i, map: m };
})();
MIDI_PRESETS.push(MIDI_PRIME2);
const Midi = {
  guide: null, cap: null,
  soft: true, lights: true, ctl: new Map(), rels: new Map(), ledT: null,
  access: null, turn: {}, calib: null, inputs: new Map(), maps: new Map(), seen: new Map(), pad: { A: 'cue', B: 'cue' }, vinyl: { A: true, B: true }, shift: { A: false, B: false }, jd: {}, learn: null, msb: new Map(), invertPitch: false, last: '',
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
    if (saved) { this.turn = saved.turn || {}; this.soft = saved.soft !== false; this.lights = saved.lights !== false; this.invertPitch = !!saved.invertPitch; for (const [k, v] of Object.entries(saved.learned || {})) this.maps.set('L:' + this.pbKey(k), v); }
    this.access.onstatechange = () => this.scan(true);
    this.scan(false);
    return true;
  },
  save() {
    const learned = {};
    for (const [k, v] of this.maps) if (k.startsWith('L:')) learned[k.slice(2)] = v;
    DB.put('meta', '__midi', { invertPitch: this.invertPitch, learned, turn: this.turn, soft: this.soft, lights: this.lights });
  },
  // nel pitch bend il primo byte è parte del valore, non il numero del comando: si salva sempre 0
  // (le mappature imparate con le versioni vecchie avevano dentro un numero a caso)
  pbKey(k) { const p = k.split('|'), st = +p[p.length - 2]; if ((st & 0xF0) === 0xE0) p[p.length - 1] = '0'; return p.join('|'); },
  // trova il preset dal nome della porta MIDI (es. "DDJ-FLX4", "DJControl Inpulse 200 MIDI 1", "MC7000")
  findPreset(portName) {
    const words = ' ' + (portName || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ') + ' ';
    const flat = words.replace(/ /g, '');
    const own = MIDI_PRESETS.find(p => p.re && p.re.test(portName || '')); if (own) return own;
    let best = null, bs = 0, bh = 0;
    for (const p of MIDI_PRESETS) {
      const toks = p.match; if (!toks.length) continue;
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
      if (inp.state === 'disconnected') continue; // Chrome tiene in elenco anche le porte staccate
      seen.add(inp.id);
      if (this.inputs.has(inp.id)) continue;
      const preset = this.findPreset(inp.name);
      const info = { input: inp, name: inp.name, preset, out: null, led: new Map(), echo: new Map(), held: new Map() };
      this.inputs.set(inp.id, info);
      inp.onmidimessage = (e) => this.onMsg(info, e.data);
      // su Windows una porta MIDI è di un programma solo: se la tiene un altro qui non arriva niente, e bisogna dirlo
      if (inp.open) Promise.resolve(inp.open()).then(() => { if (info.busy) { info.busy = false; this.renderPanel(); } }, () => { info.busy = true; this.renderPanel(); toast(`${inp.name} è occupata da un altro programma: chiudi Engine DJ, VirtualDJ o simili, poi ricollega la console`, 7000); });
      const twin = preset && [...this.inputs.values()].some(i => i !== info && i.preset === preset); // più porte della stessa console: un avviso solo
      if (announce !== false && !twin) toast(preset ? `Console collegata: ${preset.name}. Mappata in automatico.` : `Console collegata: ${inp.name}. Non la conosco ancora: apri Collega, poi Console MIDI, e premi "Configura passo per passo".`, 5000);
    }
    for (const id of [...this.inputs.keys()]) if (!seen.has(id)) { const i = this.inputs.get(id); this.inputs.delete(id); this.letGo(i); toast('Console scollegata: ' + i.name); }
    // uscita con lo stesso nome: serve per le luci
    const outs = [...(this.access.outputs ? this.access.outputs.values() : [])].filter(o => o.state !== 'disconnected');
    for (const i of this.inputs.values()) { i.noteMap = null; const o = outs.find(x => x.name === i.name) || outs.find(x => this.port(x.name) === this.port(i.name)) || null; if (o !== i.out) { i.out = o; i.led.clear(); } }
    clearInterval(this.ledT); this.ledT = [...this.inputs.values()].some(i => i.out) ? setInterval(() => { this.leds(); this.meters(); }, 60) : null;
    this.renderPanel(); if (typeof AudioOut !== 'undefined') { if (this.inputs.size) AudioOut.meet(); else AudioOut.gone(); }
  },
  // Windows chiama le porte in più "MIDIIN2 (nome)" in entrata e "MIDIOUT2 (nome)" in uscita: sono la stessa
  port(n) { return (n || '').replace(/^MIDI(IN|OUT)(?=\d)/i, 'MIDI'); },
  // tasti della console collegati a un comando: { status, nota, azione, deck }
  noteMap(info) {
    const L = new Map();
    if (info.preset) { this.index(info); for (const [k, m] of info.idx) if (k >> 8 >= 0x90 && k >> 8 <= 0x9F) L.set(k, m); }
    for (const [k, m] of this.maps) { if (!k.startsWith('L:' + info.name + '|')) continue; const p = k.split('|'), no = +p.pop(), st = +p.pop(); if (st >= 0x90 && st <= 0x9F) L.set(st * 256 + no, m); }
    return L;
  },
  // tasto della console da cui arriva: Shift, vinile e modo dei pad sono della console, non del brano
  ph(d) { return Jam.side1(d.id); },
  lit(a, d, m) {
    switch (a) {
      case 'bank': return Jam.bank;
      case 'vinyl': return this.vinyl[this.ph(d)];
      case 'fxon': return Hands.S[d.id].fx.on;
      case 'load': return !!d.buffer;
      case 'pads': return this.pad[this.ph(d)] === m.mode;
      case 'pad': if (this.pad[this.ph(d)] === 'snd') return Kit.light(m.i); { const rl = d.remote ? Hands.S[d.id].rl : !!d._roll, k = this.pad[this.ph(d)], i = m.i, on = k === 'cue' ? d.hot[i] != null : k === 'loop' ? !!(d.loop && !rl && HAND_LOOPS[i] && d.loop.beats === HAND_LOOPS[i][0]) : !!(rl && HAND_ROLLS[i] && d.loop && d.loop.beats === HAND_ROLLS[i][0]);
        const there = k === 'cue' ? i < 4 : k === 'loop' ? HAND_LOOPS[i] : HAND_ROLLS[i]; return on ? (k === 'cue' ? MIDI_PADS.cue : 63) : !there ? 0 : k === 'cue' ? 21 : MIDI_PADS[k]; }
      case 'play': return d.playing && !Hold.on && !d._midiCueHeld;
      case 'cue': return !!d.buffer && (d._midiCueHeld || (!d.playing && Math.abs(d.pausedPos - d.cue) < 0.02));
      case 'sync': return !!d.syncOn;
      case 'keylock': return Keylock.on[d.id];
      case 'loop': return !!d.loop;
      case 'loopin': return !!d._in && d._in.a === d.a && !d.loop;
      case 'shift': return this.shift[this.ph(d)];
      case 'mate': return !!d.remote;
      case 'pfl': return Phones.cue[d.id];
      case 'hot1': case 'hot2': case 'hot3': case 'hot4': return d.hot[+a.slice(3) - 1] != null;
      case 'automix': return !!Automix.on;
    }
    return null;
  },
  // luci: quasi tutte le console accendono il tasto che riceve indietro la sua stessa nota. Si manda solo ciò che cambia.
  leds(off) {
    if (!this.lights && !off) return;
    for (const i of this.inputs.values()) {
      if (!i.out || (i.preset && !i.heard && [...this.inputs.values()].some(o => o !== i && o.preset === i.preset))) continue; // console con più porte: le luci solo a quella dei comandi
      if (!i.noteMap) i.noteMap = this.noteMap(i);
      for (const [k, m] of i.noteMap) {
        const v = this.lit(m.a, Jam.deck(m.d || (focusDeck || decks.A).id), m); if (v == null) continue;
        const x = !this.lights || off ? 0 : typeof v === 'number' ? v : v ? m.on || 127 : m.off || 0; if ((i.led.get(k) || 0) === x) continue;
        i.led.set(k, x); i.echo.set(k, { v: x, t: performance.now() });
        try { i.out.send([k >> 8, k & 255, x]); } catch (e) { }
      }
    }
  },
  // la barra dei livelli sulla console segue quella a schermo
  meters() {
    for (const i of this.inputs.values()) {
      const u = i.preset && i.preset.vu; if (!u || !i.out || !i.heard) continue; i.vu = i.vu || {};
      for (const id of ['A', 'B']) {
        const d = Jam.deck(id), x = d.remote ? (d.lv[1] - 100) * 0.48 : Levels.S[id].db, n = !this.lights || !d.playing || x == null ? 0 : u.db.filter((t) => x >= t).length, v = n ? u.v[n - 1] : 0; if ((i.vu[id] || 0) === v) continue;
        i.vu[id] = v; try { i.out.send([u[id], u.cc, v]); } catch (e) { }
      }
    }
  },
  index(info) {
    if (info.idx) return; info.idx = new Map();
    for (const m of info.preset.map) {
      const t = m[0] & 0xF0, a = m[2].replace(/Lsb$/, '');
      // nei preset c'è qualche tasto segnato come manopola (es. "reset pitch"): premerlo farebbe saltare il pitch
      if (t < 0xB0 && (a === 'jog' || (MIDI_ABS.has(a) && a !== 'brake'))) continue;
      info.idx.set(m[0] * 256 + (t === 0xE0 ? 0 : m[1]), { a: m[2], d: m[3] || null, ...m[4] });
    }
  },
  lookup(info, st, no) {
    const k = info.name + '|' + st + '|' + no;
    if (this.maps.has('L:' + k)) return this.maps.get('L:' + k);
    if (info.preset) {
      this.index(info);
      return info.idx.get(st * 256 + no) || null;
    }
    return null;
  },
  // cavo staccato con un comando ancora premuto: il rilascio non arriverà più, lo si fa qui (piatto, roll, effetto, pad, spinta del tempo e CUE non restano appesi)
  letGo(info) { for (const [k, m] of info.held) { info.held.delete(k); try { this.release(m.a, m.d, m.o); } catch (e) { console.warn('Console, rilascio:', e); } } },
  // in B2B cambia il deck di un lato (L): quello che è premuto resta sul deck dov'era fino al rilascio (info.held), manopole e cursori di quel lato
  // si riagganciano passando dal valore del deck nuovo, così niente salta
  handover(L) { const re = new RegExp(`\\|(xf\\||[a-z]+\\|[${L.map((s) => (s === 'A' ? 'AC' : 'BD')).join('')}]$)`); for (const k of [...this.ctl.keys()]) if (re.test(k)) this.ctl.delete(k); },
  // il piatto resta del deck su cui hai la mano, anche se intanto ne tocchi un altro, e finché non ha smesso di girare
  plate(info, d, P) { const now = performance.now(), j = this.jd[P], h = [...info.held.values()].find((x) => x.a === 'touch' && this.ph(x.d) === P), t = h ? h.d : j && now - j.t < 300 ? j.d : d; this.jd[P] = { d: t, t: now }; return t; },
  // una mano è ancora su questo lato: piatto che gira o tasto tenuto
  busy(s) { const j = this.jd[s]; return !!j && performance.now() - j.t < 300 || [...this.inputs.values()].some((i) => [...i.held.values()].some((x) => x.a !== 'shift' && this.ph(x.d) === s)); },
  // Console a due lati con i deck 3 e 4 dietro un tasto (DDJ-SB2, DDJ-SB3, DJ-505...): passando dall'altra parte i comandi arrivano su un altro canale.
  // In B2B quel tasto porta il lato dal mio deck a quello del socio e indietro. lay = canale -> [lato, 0 o 1]; all = il canale cambia per tutto, mixer compreso
  layers(info) {
    if (info.lay !== undefined) return info.lay; info.lay = null; const c = { A: [], B: [] };
    if (info.preset) for (const [s, , a, d] of info.preset.map) if (a === 'play' && c[d] && (s & 0xF0) === 0x90 && !c[d].includes(s & 15)) c[d].push(s & 15);
    const [p, q] = c.A, [r, t] = c.B; if (c.A.length === 2 && c.B.length === 2 && q === p + 2 && r === p + 1 && t === p + 3) info.lay = { m: new Map([[p, ['A', 0]], [q, ['A', 1]], [r, ['B', 0]], [t, ['B', 1]]]), all: /DDJ-SB[23]/.test(info.preset.name), at: { A: 0, B: 0 } };
    return info.lay;
  },
  layer(info, type, st, v, m) {
    const L = this.layers(info), x = L && L.m.get(st & 15); if (!x || L.at[x[0]] === x[1] || (type === 0x90 && !v) || !(L.all || (type === 0x90 && m && m.a !== 'pfl'))) return;
    L.at[x[0]] = x[1]; if (Jam.on) Jam.flip(x[0]);
  },
  release(a, d, o) {
    if (a === 'shift') { this.shift[this.ph(d)] = false; return; }
    if (a === 'pad' && o && o.mode === 'snd') return Kit.hit(o.i, false);
    if (d.remote) return a === 'touch' ? Jam.touch(d, false) : Jam.far(d, a, false, o);
    if (a === 'touch') Hands.scratchEnd(d); else if (a === 'roll') Hands.roll(d, false); else if (a === 'fxon') Hands.fxUp(d);
    else if (a === 'censor') Hands.censor(d, false); else if (a === 'bendm' || a === 'bendp') this.bend(d, 0); else if (a === 'pad') this.padOff(d);
    else if (a === 'cue' && d._midiCueHeld) { d._midiCueHeld = false; if (d.playing) d.pause(); d.pausedPos = d.cue; updateDeckUI(d); }
  },
  onMsg(info, data) {
    if (typeof Awake !== 'undefined' && Awake.draw) Awake.draw(); // schermo a riposo: torna subito a pieno ritmo
    let [st, no, v] = data; if (data.length < 3) v = 0;
    let type = st & 0xF0;
    if (type === 0x80) { type = 0x90; st = 0x90 | (st & 0x0F); v = 0; } // note-off come note-on a velocità 0
    if (type !== 0x90 && type !== 0xB0 && type !== 0xE0) return;
    // porte virtuali: la luce appena mandata torna indietro come se fosse un tasto premuto
    const ec = type === 0x90 && info.echo.get(st * 256 + no); if (ec) { info.echo.delete(st * 256 + no); if (v > 0 && ec.v === v && performance.now() - ec.t < 30) return; }
    let lsb = 0; if (type === 0xE0) { lsb = no; no = 0; }
    info.heard = true; const learn = this.learn, m = learn ? null : this.lookup(info, st, no) || this.pairedLsb(info, st, no); this.note(info, type, st, no, v, m);
    if (learn) return this.capture(info, st, no, v, type);
    this.layer(info, type, st, v, m); if (!m) return;
    resumeAudio();
    this.act(info, m, type, st, no, v, lsb);
    if (type === 0x90 && this.ledT) this.leds(); // la luce risponde al tasto subito, non al prossimo giro
  },
  // ultimo comando sentito e riassunto di tutti, per capire cosa manda una console.
  note(info, type, st, no, v, m) {
    const key = info.name + '|' + st + '|' + no; let s = this.seen.get(key); if (!s) { if (this.seen.size > 600) return; this.seen.set(key, s = { n: 0, lo: v, hi: v, first: [] }); }
    s.n++; if (v < s.lo) s.lo = v; if (v > s.hi) s.hi = v; if (s.first.length < 12) s.first.push(v); s.m = m;
    this._l = [info.name, type, st, no, v, m]; if (typeof ConsoleUI !== 'undefined') ConsoleUI.heard(info, type, st, no, v, m);
  },
  what(m) { if (!m) return 'non assegnato'; const a = m.a.replace(/Lsb$/, ''), h = [...MIDI_ACTIONS, ...MIDI_GLOBAL, ...MIDI_PHONES].find(x => x[0] === a); return (a === 'pad' ? 'Pad ' + (m.i + 1) : a === 'pads' ? 'Pad: ' + { cue: 'hot cue', loop: 'loop', roll: 'roll', snd: 'suoni' }[m.mode] : a === 'pfl' ? 'Ascolta in cuffia' : h ? h[1] : a) + (m.d ? ', deck ' + m.d : ''); },
  get last() { if (!this._l) return ''; const [name, type, st, no, v, m] = this._l; return `${name}: ${type === 0xB0 ? 'CC' : type === 0xE0 ? 'Pitch bend' : 'Nota'} ${no} (canale ${(st & 0x0F) + 1}) = ${v} → ${this.what(m)}`; },
  report() {
    const L = ['MixMafia, comandi sentiti dalla console']; for (const i of this.inputs.values()) L.push(`Porta: ${i.name} | luci: ${i.out ? i.out.name : 'no'} | mappa: ${i.preset ? i.preset.name : 'nessuna'}${i.busy ? ' | OCCUPATA' : ''}`);
    for (const [k, s] of this.seen) { const p = k.split('|'), no = p.pop(), st = +p.pop(); L.push(`${p.join('|')} | ${st.toString(16)} ${no} | ${s.n} volte, da ${s.lo} a ${s.hi} | ${s.first.join(' ')} | ${this.what(s.m)}`); }
    L.push(...Phones.report()); return L.join('\n');
  },
  act(info, m, type, st, no, v, lsb) {
    // in B2B il deck sinistro e destro della console sono quelli della riga scelta. Un tasto si lascia sempre sul deck dove è stato premuto
    let a = m.a; const hk = st * 256 + no, was = v === 0 && info.held.get(hk), d = was ? was.d : Jam.deck(m.d || (focusDeck || decks.A).id), id = m.d ? d.id : null, P = this.ph(d);
    // --- manopole e cursori ---
    if (a.endsWith('Lsb') || (MIDI_ABS.has(a) && type !== 0x90)) {
      const lo = a.endsWith('Lsb'); if (lo) a = a.slice(0, -3);
      if (type === 0xE0) return this.abs(info, a, d, id, (v * 128 + lsb) / 16383);
      const key = info.name + '|' + st + '|' + (lo ? m.hi || no - 32 : no); let c = this.msb.get(key); if (!c) this.msb.set(key, c = { hi: null, two: false, t: 0, at: 0 });
      clearTimeout(c.t);
      if (lo) { c.lo = v; if (c.hi == null) return; c.two = true; return this.abs(info, a, d, id, (c.hi * 128 + v) / 16383); }
      if (m.any && this.isRel(c, v)) return this.cont(a, d, id, clamp((d.remote ? Jam.val(d, 'fxamt') : Hands.S[d.id].fx.amt) + (v < 64 ? v : v - 128) / 50, 0, 1));
      c.hi = v; c.at = performance.now();
      // 14 bit: la posizione vera arriva col secondo byte, subito dopo. Usare il primo da solo farebbe tremare il pitch.
      if (c.two) { c.t = setTimeout(() => this.abs(info, a, d, id, (v * 128 + (c.lo == null ? 64 : c.lo)) / 16383), 6); return; }
      return this.abs(info, a, d, id, v / 127);
    }
    if (m.abs) return this.jogAbs(info, m, this.plate(info, d, P), v);
    if (m.seq) return this.jogSeq(info, m, this.plate(info, d, P), v, st, no);
    if (a === 'jog') return this.jog(this.plate(info, d, P), this.rel(v, info.name + '|' + st + '|' + no), info);
    // comandi da tenere premuti: serve anche il rilascio
    const on = v > 0, enc = type === 0xB0 && MIDI_ENC.has(a), o = { i: m.i, mode: this.pad[P], sh: this.shift[P], k: enc ? Math.sign(this.rel(v, info.name + '|' + st + '|' + no)) : null };
    if (MIDI_HOLD.has(a)) { if (on) info.held.set(hk, { a, d, o }); else { info.held.delete(hk); if (was) Object.assign(o, was.o); } }
    if (a === 'touch') { this.jd[P] = { d, t: performance.now() }; if (on && !this.vinyl[P]) return; if (d.remote) return Jam.touch(d, on); if (on) Hands.scratchStart(d); else Hands.scratchEnd(d); return; }
    if (a === 'shift') { this.shift[P] = on; return; }
    if (a === 'browse') { const k = type === 0xB0 ? this.rels.get(info.name + '|' + st + '|' + no).last : on ? 1 : 0; if (k) this.browse(k); return; }
    if (enc ? !o.k : !on && !MIDI_HOLD.has(a)) return; // rotella ferma, o rilascio di un tasto (anche di quelli che mandano CC)
    if (a === 'pad' && o.mode === 'snd') return Kit.hit(o.i, on, o.sh); // i suoni sono di tutta la console, non di un deck: anche in B2B escono da qui
    if (MIDI_DECK.has(a)) {
      if (!d.remote) return this.key(d, a, enc || on, o);
      if (a === 'skipb' && Guard.on && d.air) return toast(`${Jam.label(d)} è in onda: mettilo in pausa per tornare all'inizio`);
      if (a === 'cue' && on && Guard.on && d.playing) toast(`${Jam.label(d)} sta suonando: mettilo in pausa per usare CUE`);
      Jam.far(d, a, enc || on, o); if (a === 'fxsel') { FxPop.peek(d, 'fx'); FxPop.hold(d); } return;
    }
    switch (a) {
      case 'pfl': if (d.remote) toast(`In cuffia senti solo i tuoi deck: quelli di ${Jam.mate} suonano dal suo PC`); else Phones.toggle(d.id, null, null, true); break;
      case 'fxok': FxPop.confirm(d); break;
      case 'pads': if (!d.remote) this.padOff(d); this.pad[P] = m.mode; Kit.pads8(this.pad.A === 'snd' || this.pad.B === 'snd'); break;
      case 'vinyl': this.vinyl[P] = !this.vinyl[P]; if (!this.vinyl[P] && !d.remote) Hands.scratchEnd(d); toast(this.vinyl[P] ? `Deck ${P}: il tocco del piatto fa lo scratch` : `Deck ${P}: il piatto spinge soltanto`); break;
      case 'loadfree': this.loadFree(); break;
      case 'listprev': this.list(-1); break;
      case 'listnext': this.list(1); break;
      case 'load': if (lib.sel) Jam.put(lib.sel, P); else toast('Seleziona un brano in libreria'); break;
      case 'automix': Automix.toggle(); break;
      case 'mixnow': Automix.mixNow(); break;
      case 'whole': if (Automix.setWhole(!Automix.whole)) toast(Automix.whole ? 'Questo brano finisce, poi parte lo switch' : 'Switch di nuovo automatico'); break;
      case 'fxswitch': Automix.fxSwitch(Automix.pick && Automix.pick.id); break;
      case 'skipf': this.loadNext(d); break;
      case 'bank': Jam.sel(!Jam.bank); break;
      case 'mate': if (Jam.on) Jam.flip(P); else toast('Controllo back to back: in jam questo tasto passa ai dischi del socio, e di nuovo ai tuoi'); break;
      case 'view': if (Jam.on && (this.shift.A || this.shift.B)) { for (const s of ['A', 'B']) if (this.shift[s]) Jam.flip(s); break; } { const b = $('#viewSeg button:not(.on)'); if (b) b.click(); break; }
    }
  },
  // un comando su un mio deck, dalla mia console o da quella del socio (jam.js). o.k = scatto della rotella (null = è un tasto), o.i, o.mode = pad e loro modo, o.sh = Shift
  key(d, a, on, o) {
    if (a === 'roll') return Hands.roll(d, on);
    if (a === 'fxon') return on ? Hands.fxDown(d) : Hands.fxUp(d);
    if (a === 'censor') return Hands.censor(d, on);
    if (a === 'bendm' || a === 'bendp') return this.bend(d, on ? (a === 'bendp' ? 1 : -1) : 0);
    if (a === 'pad') return this.padHit(d, o.i, on, o.mode, o.sh);
    if (!on) { if (a === 'cue') this.release(a, d); return; }
    const h = Hands.S[d.id];
    switch (a) {
      case 'play': if (d._midiCueHeld && d.playing) { d._midiCueHeld = false; updateDeckUI(d); } else d.toggle(); break; // CUE tenuto + PLAY = resta in play
      case 'cue':
        // come sui CDJ: fermo sul cue, suona finché tieni premuto
        if (d.buffer && !d.playing && Math.abs(d.pausedPos - d.cue) < 0.02) { d.play(null, d.cue); d._midiCueHeld = true; } else d.cueBtn();
        break;
      case 'sync': d.syncBtn(); break;
      case 'hot1': case 'hot2': case 'hot3': case 'hot4': { const i = +a.slice(3) - 1; if (!o.sh || d.hot[i] != null) d.hotCue(i, o.sh); break; }
      // rotelle: uno scatto per volta; se è un tasto passa al successivo
      case 'fxsel': Hands.setFx(d, h.fx.sel + (o.k || 1)); FxPop.hold(d); break;
      case 'rollsel': Hands.setRoll(d, o.k ? h.roll + o.k : (h.roll + 1) % HAND_ROLLS.length); break;
      case 'loopsel': Hands.setLoopLen(d, o.k ? h.loop + o.k : (h.loop + 1) % HAND_LOOPS.length); break;
      case 'fxbeat': Hands.setBeat(d, o.k || 1); break;
      case 'loop': Hands.loopBtn(d); updateDeckUI(d); break;
      case 'loopoff': Hands.loopOut(d); break;
      case 'loopin': Hands.loopIn(d); break;
      case 'jumpb': d.beatJump(-4); break;
      case 'jumpf': d.beatJump(4); break;
      case 'skipb': this.toStart(d); break;
      case 'bpmback': Hands.bpmBack(d); break;
      case 'keylock': Keylock.toggle(d); break;
      case 'brake': Hands.brakeStep(d); break;
    }
  },
  // manopola che può essere a fine corsa o senza fine: quella senza fine manda solo valori vicini a 1 e a 127, mai lo zero
  isRel(c, v) { if (v === 0 || (v > 8 && v < 120)) c.abs = true; return !c.abs; },
  // i tasti PITCH BEND: più veloce o più lento finché li tieni, come quelli a schermo
  bend(d, k) {
    if (d._nudgeBase) { d.setRate(d._nudgeBase); d._nudgeBase = null; }
    if (k && d.playing && !d.scr && !d._jogBase) { d._nudgeBase = d.rate; d.setRate(d._nudgeBase * (1 + k * 0.04)); }
  },
  padOff(d) { if (d._midiPad != null) { d._midiPad = null; Hands.roll(d, false); } },
  padHit(d, i, on, k, sh) {
    if (!on) { if (d._midiPad === i) this.padOff(d); return; }
    if (k === 'cue') { if (i < 4 && (!sh || d.hot[i] != null)) d.hotCue(i, sh); return; }
    if (k === 'roll') { if (!HAND_ROLLS[i]) return; d._midiPad = i; Hands.setRoll(d, i); return Hands.roll(d, true); }
    if (!HAND_LOOPS[i] || (d.loop && d.loop.beats === HAND_LOOPS[i][0])) return Hands.loopOff(d);
    const was = !!d.loop; Hands.setLoopLen(d, i); if (!was) Hands.loopBtn(d);
  },
  // scorre la libreria: la riga si accende subito, le schede a lato (più pesanti) quando la rotella si ferma
  browse(n) {
    const L = LibRows.arr; if (!L.length) return;
    const i = L.indexOf(lib.sel), j = i < 0 ? 0 : clamp(i + n, 0, L.length - 1), t = L[j], box = $('#lib'); if (i === j) return;
    const long = !!LibRows.up && LibRows.hh > 0, top = box.scrollTop, find = () => $(`#libBody tr[data-id="${t.id}"]`); // si legge prima di toccare la pagina
    lib.sel = t; let tr = find();
    if (!tr) { box.scrollTop = Math.max(0, j * LibRows.h - LibRows.view() / 2); LibRows.scroll(); tr = find(); }
    else if (long) { // righe tutte alte uguali: la posizione si calcola, senza rimisurare la tabella a ogni scatto
      const y = j * LibRows.h, room = LibRows.view() - LibRows.hh - LibRows.h; if (y < top) box.scrollTop = y; else if (y > top + room) box.scrollTop = y - room;
    }
    for (const x of $$('#libBody tr.sel')) markRow(x);
    if (tr) { markRow(tr); if (!long) { const r = tr.getBoundingClientRect(), b = box.getBoundingClientRect(), hd = 34; if (r.top < b.top + hd) box.scrollTop -= b.top + hd - r.top; else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom; } }
    clearTimeout(this._selT); this._selT = setTimeout(() => { if (lib.sel === t) selectTrack(t); }, 140);
  },
  // TRACK SKIP: indietro torna all'inizio, avanti carica il brano dopo nell'elenco aperto. Mai mentre il pubblico sente quel deck
  toStart(d) {
    if (!d.buffer) return; if (Guard.on && Guard.onAir(d)) return toast(`Il deck ${d.id} è in onda: mettilo in pausa per tornare all'inizio`);
    if (d.playing) d.seek(0); else { d.pausedPos = 0; updateDeckUI(d); }
  },
  loadNext(d) {
    const L = LibRows.arr, i = d.track ? L.findIndex((x) => x === d.track || x.key === d.track.key) : -1, t = i < 0 ? lib.sel : L[i + 1]; if (!t) return toast(i < 0 ? 'Seleziona un brano in libreria' : 'Era l\'ultimo brano dell\'elenco');
    Jam.put(t, this.ph(d));
  },
  loadFree(t = lib.sel) {
    const m = Jam.owner(t), A = m == null ? Jam.deck('A') : decks[m ? 'C' : 'A'], B = m == null ? Jam.deck('B') : decks[m ? 'D' : 'B']; if (!t) return toast('Seleziona un brano in libreria');
    const d = A.playing && B.playing ? [A, B].find(x => Automix.swaps(x)) : A.playing ? B : B.playing ? A : !A.buffer ? A : !B.buffer ? B : (focusDeck || decks.A).id === 'B' ? B : A;
    if (d) Jam.place(d, t); else toast('I due deck stanno suonando: mettine uno in pausa per caricare');
  },
  list(k) {
    const V = $$('#sideNav [data-lv]').filter(b => b.offsetParent), i = V.findIndex(b => b.dataset.lv === (lib.view || 'all')), b = V[clamp(i + k, 0, V.length - 1)];
    if (b && b.dataset.lv !== lib.view) { $('#lib').scrollTop = 0; setLibView(b.dataset.lv); requestAnimationFrame(() => { const x = $('#sideNav [data-lv].on'); if (x) x.scrollIntoView({ block: 'nearest' }); }); }
  },
  // Secondo byte (14 bit) di un controllo senza preset o imparato: numero = primo byte + 32. Vale solo se arriva sempre
  // attaccato al primo, così una manopola qualunque con quel numero non viene scambiata per lui.
  pairedLsb(info, st, no) {
    if ((st & 0xF0) !== 0xB0 || no < 32 || no > 63) return null;
    const m = this.lookup(info, st, no - 32); if (!m || !MIDI_ABS.has(m.a)) return null;
    const c = this.msb.get(info.name + '|' + st + '|' + (no - 32)); if (!c) return null;
    const near = performance.now() - c.at < 6 && c.seen !== c.at; c.seen = c.at; c.n = near ? (c.n || 0) + 1 : c.n >= 4 ? c.n : 0;
    return c.n >= 4 ? { a: m.a + 'Lsb', d: m.d } : null;
  },
  // valore attuale a schermo, 0-1 come lo manderebbe la console
  curVal(a, d, id) {
    if (a === 'xf') return Jam.on ? Jam.xfNow() : +$('#xfader').value;
    if (a === 'hpvol' || a === 'hpmix') return Phones.s[a.slice(2)];
    if (a === 'rate') { const r = d.remote ? Jam.val(d, a) : d._jogBase || d.rateNow; return ((this.invertPitch ? -1 : 1) * (1 - r) / d.range + 1) / 2; }
    const v = d.remote ? Jam.val(d, a) : mixerState[id || d.id][a]; return v == null ? null : a === 'fader' ? v : (v + 1) / 2;
  },
  // Aggancio morbido: se il valore a schermo è cambiato (SYNC, Automix, mouse, telefono) il cursore vero non lo
  // fa saltare: comanda di nuovo da quando ci passa sopra. A deck fermo prende subito la posizione vera.
  abs(info, a, d, id, x) {
    const one = MIDI_ONE.has(a), hp = a === 'hpvol' || a === 'hpmix', live = hp ? Phones.live : one ? Jam.deck('A').playing || Jam.deck('B').playing : d.playing;
    if (a === 'xf' && !Jam.any && Automix.on && Guard.on) return this.cont(a, d, id, x); // in Automix non muove il volume: fa partire lo switch (setXfader)
    if (this.soft && MIDI_PICK[a] && !(hp && (a === 'hpmix' || Phones.hw()))) { // il bilanciamento lo senti solo tu: segue subito la manopola. Il volume no, per non saltare forte nelle orecchie
      const key = info.name + '|' + a + '|' + (one ? '' : id || d.id), c = this.ctl.get(key) || {}, cur = this.curVal(a, d, id); this.ctl.set(key, c);
      const mine = c.set != null && cur != null && Math.abs(cur - c.set) < 0.004;
      const prev = c.x; c.x = x;
      if (live && cur != null && !mine && !(Math.abs(x - cur) < (a === 'rate' ? 0.004 : 0.02) || (prev != null && (prev - cur) * (x - cur) <= 0))) {
        const now = performance.now();
        if (Math.abs(x - (c.say == null ? 9 : c.say)) > 0.08 && now - (this._pickT || -9e9) > 4000) { this._pickT = now; toast(hp ? `${MIDI_PICK[a]}: gira verso ${x < cur ? 'destra' : 'sinistra'} e si aggancia` : `${MIDI_PICK[a]}${one ? '' : ' ' + (d.remote ? Jam.label(d) : id || d.id)}: portalo sul valore a schermo (${x < cur ? 'alza' : 'abbassa'}) e si aggancia`, 2600); }
        c.say = x; return;
      }
      this.cont(a, d, id, x); c.set = this.curVal(a, d, id); return;
    }
    this.cont(a, d, id, x);
  },
  // la stessa manopola sui deck del socio: il valore va al suo PC (true = fatto)
  contFar(a, d, x) {
    const ch = $(`.ch[data-ch="${d.id}"]`);
    if (a === 'fxamt') d.el.querySelector('.hamt')._set(x); else if (a === 'brake') Jam.slide({ d: d.id, a: 'brk', v: x * x * 4 });
    else if (a === 'fader') { const f = ch.querySelector('.fader'); f.value = x; f.oninput(); }
    else if (a === 'rate') { let v = (this.invertPitch ? -1 : 1) * (x * 2 - 1); if (Math.abs(v) < 0.01) v = 0; Jam.rateTo(d, 1 - v * d.range); }
    else if (MIDI_ONE.has(a)) return false; else { const v = x * 2 - 1; ch.querySelector(`[data-k="${a}"]`)._set(Math.abs(v) < 0.03 ? 0 : v); }
    return true;
  },
  cont(a, d, id, x) {
    x = clamp(x, 0, 1); if (d && d.remote && this.contFar(a, d, x)) return;
    switch (a) {
      case 'xf': if (Jam.any) Jam.xf(x); else setXfader(x); break;
      case 'hpvol': case 'hpmix': Phones.knob(a.slice(2), x); break;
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
        const r = 1 - v * d.range; if (d._brk) break;
        if (d._nudgeBase) d._nudgeBase = r;
        d.syncOn = d._mixed = false; if (d._jogBase) { d._jogBase = r; d.rateNow = r; } else { d.rateNow = r; d.setRate(r); } updateDeckUI(d); break;
      }
    }
  },
  // Valori relativi (jog, rotelle): centrati su 64 (Pioneer) o in complemento a due (Numark, Hercules). La codifica si
  // capisce dal primo movimento, che è sempre lento, e poi resta quella anche girando veloce: a indovinare a ogni
  // messaggio, un giro svelto in avanti diventava un colpo all'indietro.
  rel(v, key) {
    let r = this.rels.get(key); const slow64 = v >= 58 && v <= 70, slow2 = v > 0 && (v <= 6 || v >= 122);
    if (!r) this.rels.set(key, r = { c: slow64 ? 64 : slow2 ? 2 : v >= 44 && v <= 84 ? 64 : 2, last: 0 });
    // si ricrede solo davanti a un salto impossibile da fermo (da quasi zero a 60 tacche in un colpo)
    else if (Math.abs(r.last) < 20 && (r.c === 2 ? v >= 62 && v <= 66 : slow2)) r.c = r.c === 2 ? 64 : 2;
    return r.last = r.c === 64 ? v - 64 : v < 64 ? v : v - 128;
  },
  // piatto che manda la posizione (e non lo spostamento): si confronta con la posizione di prima, anche a cavallo dello zero.
  // Le tacche si riportano a 720 per giro, come le altre console.
  jogAbs(info, m, d, v) {
    const J = m.abs, key = info.name + '|' + J.id, c = this.msb.get(key) || {}; this.msb.set(key, c); c[m.part] = v;
    if (m.part !== J.on || c.hi == null || (J.two && c.lo == null)) return;
    const M = J.two ? 16384 : 128, p = J.two ? c.hi * 128 + c.lo : c.hi, o = c.p; c.p = p; if (o == null) return;
    const k = ((p - o + M * 1.5) % M) - M / 2; if (Math.abs(k) > M / 4) return; // salto: mano rimessa altrove
    this.jog(d, k * J.k, info);
  },
  // posizione a 14 bit letta dal solo byte basso: funziona in qualunque ordine arrivino i due byte. Girando veloce si tiene conto della corsa di prima
  jogSeq(info, m, d, v, st, no) {
    const key = info.name + '|' + st + '|' + no, c = this.msb.get(key) || {}, now = performance.now(), o = c.p; this.msb.set(key, c);
    if (now - (c.t || 0) > 80) c.v = 0; c.t = now; c.p = v; if (o == null) return;
    let k = (v - o + 192) % 128 - 64; if (Math.abs(c.v) > 40) k += 128 * Math.round((c.v - k) / 128); c.v = k;
    this.jog(d, k * 720 / m.seq, info);
  },
  // delta: tacche con segno, uguali per tutte le console
  jog(d, delta, info) {
    if (this.calib) { this.calib.n += delta; this.calib.name = info.name; const c = $('#jogN'); if (c) c.textContent = Math.abs(this.calib.n); return; }
    if (!delta || !d.buffer) return;
    // mano sul piatto: scratch. Tacche per giro misurate con "Calibra piatto" (720 se non è stato fatto)
    const sec = delta / ((info && this.turn[info.name]) || 720) * TURN; if (d.remote) return Jam.jog(d, delta, sec);
    if (d.scr) return Hands.scratchMove(d, sec);
    this.push(d, delta);
  },
  push(d, delta) {
    if (!d.buffer || d.scr) return;
    if (d.playing) {
      // spinta come sul piatto: ogni tacca sposta il brano di ~0,8 ms, qualunque sia la velocità con cui giri
      // (la console manda più o meno messaggi a seconda della velocità). Lo spostamento si fa con un pitch bend
      // breve e morbido, poi il tempo torna esattamente quello di prima.
      d._jogS = clamp((d._jogS || 0) + delta * 0.0008, -0.25, 0.25);
      if (d._nudgeBase) { d.setRate(d._nudgeBase); d._nudgeBase = null; } // tasto PITCH BEND ancora giù: comanda il piatto
      if (!d._jogBase) d._jogBase = d.rate;
      if (!d._jogLoop) {
        let last = performance.now();
        const step = () => {
          const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
          if (!d.playing || Math.abs(d._jogS) < 0.0002) { clearInterval(d._jogLoop); d._jogLoop = null; if (d._jogBase) d.setRate(d._jogBase); d._jogBase = null; d._jogS = 0; return; }
          const e = clamp(d._jogS / 0.06, -0.1, 0.1);
          d.setRate(d._jogBase * (1 + e)); d._jogS -= d._jogBase * e * dt;
        };
        d._jogLoop = setInterval(step, 10); step(); // la prima spinta parte subito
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
  startLearn(a, d, label) { this.guide = null; this.arm(a, d, label); this.renderPanel(); },
  arm(a, d, label) { if (this.cap) clearTimeout(this.cap.t); this.learn = a ? { a, d, label } : null; this.cap = { keys: new Map(), seq: [], notes: new Set(), t: 0 }; },
  // ---------- imparare un comando ----------
  // Si aspetta il tipo di messaggio giusto: un tasto per un tasto, una corsa vera per una manopola, tante tacche per il
  // piatto. Così sfiorare il piatto o lasciare un cursore che trema non finisce nel comando sbagliato.
  capture(info, st, no, v, type) {
    const L = this.learn, C = this.cap, key = info.name + '|' + st + '|' + no, G = this.guide;
    if (G && G.used.has(key)) return;
    if (type === 0xB0 && G && no >= 32 && no < 64 && G.used.has(info.name + '|' + st + '|' + (no - 32)) && G.wide.has(info.name + '|' + st + '|' + (no - 32))) return; // secondo byte di un cursore già imparato
    if (L.a === 'jog') {
      if (type === 0x90) { if (v > 0) C.notes.add(key); return; }
      if (type !== 0xB0) return;
      C.seq.push({ key, info, v }); if (C.seq.length > 6000) C.seq.shift();
      const n = $('#midiCapN'); if (n) n.textContent = 'Ricevo il piatto. Quando hai finito il giro fermati un attimo.';
      clearTimeout(C.t); C.t = setTimeout(() => this.captureJog(), 700); return;
    }
    if (!MIDI_ABS.has(L.a) || L.a === 'brake') {
      if (type === 0xE0 || (type === 0x90 && v === 0)) return;
      if (type === 0xB0 && !MIDI_ENC.has(L.a) && L.a !== 'brake') { // tasto che manda CC: 127 e poi 0
        const c = C.keys.get(key); if (v === 127 && !c) C.keys.set(key, 1); else if (v === 0 && c === 1) return this.learned(info, [[key, {}]]); else if (v !== 127) C.keys.set(key, 2);
        return;
      }
      return this.learned(info, [[key, {}]]);
    }
    if (type === 0x90) return;
    let c = C.keys.get(key); if (!c) C.keys.set(key, c = { lo: v, hi: v });
    c.lo = Math.min(c.lo, v); c.hi = Math.max(c.hi, v);
    if (type === 0xB0 && no >= 32 && no < 64 && C.keys.has(info.name + '|' + st + '|' + (no - 32))) { C.keys.get(info.name + '|' + st + '|' + (no - 32)).wide = true; return; }
    if (c.hi - c.lo >= 40) { if (G && c.wide) G.wide.add(key); this.learned(info, [[key, {}]]); }
  },
  learned(info, list) {
    const L = this.learn, G = this.guide;
    // lo stesso comando preso prima da un altro tasto di questa console non serve più
    for (const [k, m] of [...this.maps]) if (G && k.startsWith('L:' + info.name + '|') && m.a === L.a && (m.d || null) === (L.d || null)) this.maps.delete(k);
    for (const [key, x] of list) { this.maps.set('L:' + key, { a: L.a, d: L.d, ...x }); if (G) G.used.add(key); }
    for (const i of this.inputs.values()) i.noteMap = null;
    if (G) G.done[G.i] = list.map((x) => x[0]);
    this.save(); this.arm(null); if (!G) toast(`Imparato: ${L.label}`);
    if (G) this.guideGo(1); else this.renderPanel();
  },
  // capisce come parla il piatto: spostamenti (la maggior parte) oppure posizione a 7 o 14 bit
  captureJog() {
    const C = this.cap, L = this.learn; if (!L || L.a !== 'jog') return;
    const seq = C.seq, by = new Map(); C.seq = [];
    for (const x of seq) { if (!by.has(x.key)) by.set(x.key, []); by.get(x.key).push(x.v); }
    const walk = (p, M) => { let net = 0, path = 0; for (let i = 1; i < p.length; i++) { const k = ((p[i] - p[i - 1] + M * 1.5) % M) - M / 2; net += k; path += Math.abs(k); } return { net, path, ok: path > 0 && Math.abs(net) / path > 0.9 }; };
    let best = null; const ks = [...by.keys()].filter((k) => by.get(k).length >= 8);
    if (!ks.length) { const n = $('#midiCapN'); if (n) n.textContent = 'Ho sentito troppo poco: gira il piatto più a lungo.'; return; }
    const port = (k) => k.slice(0, k.lastIndexOf('|'));
    for (const h of ks) {
      const w = walk(by.get(h), 128); if (w.ok && Math.abs(w.net) >= 64 && new Set(by.get(h)).size >= 30 && (!best || !best.two)) best = best || { two: false, on: 'hi', h, net: w.net };
      for (const l of ks) if (l !== h && port(l) === port(h) && new Set(by.get(h)).size >= 3 && new Set(by.get(l)).size >= 8) for (const on of ['lo', 'hi']) {
        let a = null, b = null; const p = []; for (const x of seq) { if (x.key === h) a = x.v; else if (x.key === l) b = x.v; else continue; if (a != null && b != null && x.key === (on === 'lo' ? l : h)) p.push(a * 128 + b); }
        const y = walk(p, 16384); if (y.ok && Math.abs(y.net) >= 256 && (!best || !best.two || y.path < best.path)) best = { two: true, on, h, l, net: y.net, path: y.path };
      }
    }
    const info = seq[0].info, dir = (n) => Math.sign(n) || 1; let list;
    if (best) {
      const abs = { id: best.h, two: best.two, on: best.on, k: dir(best.net) * 720 / Math.abs(best.net) };
      list = [[best.h, { abs, part: 'hi' }]]; if (best.two) list.push([best.l, { abs, part: 'lo' }]); this.turn[info.name] = 720;
    } else {
      // spostamenti: il comando giusto è quello che va sempre dalla stessa parte
      let top = null; for (const k of ks) { this.rels.delete(k); let n = 0, t = 0; for (const v of by.get(k)) { const x = this.rel(v, k); n += x; t += Math.abs(x); } const q = t ? Math.abs(n) / t : 0; if (!top || q > top.q + 0.02 || (q > top.q - 0.02 && t > top.t)) top = { k, q, t, n }; }
      if (!top || Math.abs(top.n) < 12) { const n = $('#midiCapN'); if (n) n.textContent = 'Non ho capito il verso: gira il piatto in avanti, un giro senza fermarti.'; return; }
      list = [[top.k, {}]]; if (this.guide) this.turn[info.name] = Math.abs(top.n);
    }
    // il tasto sentito mentre la mano era sul piatto è il tocco
    if (C.notes.size === 1) { const t = [...C.notes][0]; list.push([t, { a: 'touch' }]); }
    this.learned(info, list);
  },
  // ---------- configurazione guidata ----------
  startGuide() {
    const steps = []; for (const d of ['A', 'B']) for (const [a, t] of MIDI_GUIDE) steps.push({ a, d, t }); steps.push({ a: 'xf', d: null, t: 'Muovi il crossfader da un estremo all\'altro' });
    steps.push({ a: 'hpmix', d: null, hp: 1, t: 'Gira la manopola CUE/MIX della cuffia da un estremo all\'altro' }, { a: 'hpvol', d: null, hp: 1, t: 'Gira il volume della cuffia da un estremo all\'altro' });
    steps.push({ a: 'browse', d: null, lib: 1, t: 'Gira la rotella che scorre i brani' }, { a: 'loadfree', d: null, lib: 1, t: 'Premi la rotella che scorre i brani' });
    this.guide = { steps, i: 0, done: {}, used: new Set(), wide: new Set() }; this.guideGo(0);
  },
  guideGo(k) {
    const G = this.guide; if (!G) return; G.i = Math.max(0, G.i + k);
    if (G.i >= G.steps.length) return this.endGuide();
    if (k < 0 && G.done[G.i]) { for (const key of G.done[G.i]) { G.used.delete(key); this.maps.delete('L:' + key); } delete G.done[G.i]; this.save(); }
    const s = G.steps[G.i]; this.arm(s.a, s.d, s.t); this.renderPanel();
  },
  endGuide() { const n = Object.keys(this.guide.done).length; this.guide = null; this.arm(null); this.renderPanel(); toast(n ? `Console pronta: ${n} comandi imparati` : 'Nessun comando imparato'); },
  clearLearned() { for (const k of [...this.maps.keys()]) if (k.startsWith('L:')) this.maps.delete(k); for (const i of this.inputs.values()) i.noteMap = null; this.save(); this.renderPanel(); toast('Mappature imparate cancellate'); },
  // tutto ciò che si vede sta in look/console.js
  renderPanel(msg) { if (typeof ConsoleUI !== 'undefined') ConsoleUI.render(msg); }
};
// alla chiusura le luci si spengono
addEventListener('pagehide', () => Midi.leds(true));
