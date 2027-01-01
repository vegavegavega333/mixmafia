// ======================= Suoni: 8 pad da suonare sopra il mix =======================
// Inserito da build.js dentro app.js. I suoni pronti sono calcolati qui (nessun file, nessuna licenza); quelli del DJ stanno in IndexedDB
// "meta": '__pads' = i set, '__padsnd:<id>' = il file, così entrano da soli nel backup. Escono nel master: si sentono in cuffia col master e finiscono nella registrazione.
// Regole di Vega (31/12/2026): colpi subito, riser che finisce sulla frase dopo, stessi 8 suoni sui due lati della console, tasto SLICER.
const Kit = (() => {
  const N = 8, MAX = 60, BIG = 40e6, LONG = 3; // LONG: oltre questi secondi una seconda pressione ferma invece di ripartire
  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const LIB = {
    horn: ['Horn', '<path d="M3 10v4l11 4V6zM14 9a3 3 0 0 1 0 6M6 15v4h3v-3"/>'], sirena: ['Sirena', '<path d="M6 18v-5a6 6 0 0 1 12 0v5zM4 21h16M12 4V2M4.5 6.500L3 5M19.5 6.500L21 5"/>'],
    spari: ['Spari', '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>'], rewind: ['Rewind', '<path d="M11 6l-7 6 7 6zM20 6l-7 6 7 6z"/>'],
    riser: ['Riser', '<path d="M3 20C11 20 17 14 20 4M15 7l5-3 1 6"/>'], impact: ['Impact', '<path d="M12 3v11M7 10l5 5 5-5M4 20h16"/>'], crash: ['Crash', '<path d="M3 9c5-3 13-3 18 0-5 3-13 3-18 0zM12 11v10M8 21h8"/>']
  };
  const I = { own: svg('<path d="M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4"/>'), add: svg('<path d="M12 5v14M5 12h14"/>'), edit: svg('<path d="M4 20l1-4L16.5 4.500a2 2 0 0 1 3 3L8 19z"/>'), down: svg('<path d="M7 10l5 5 5-5"/>'),
    tab: '<rect x="3" y="4" width="7" height="7" rx="2"/><rect x="14" y="4" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>' };
  const MODES = [['one', 'Una volta', 'Un colpo e suona fino in fondo'], ['hold', 'Tieni', 'Suona finché tieni premuto'], ['loop', 'A tempo', 'Gira ai BPM del brano; ripremi per fermarlo']];

  // ---------- i suoni pronti ----------
  // Ognuno dà due canali. R = caso ripetibile, così il suono è sempre lo stesso.
  const T2 = Math.PI * 2;
  function rnd(s) { return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2147483648 - 1; }; }
  function band(sr, f, q, kind) { // filtro a due poli: 'lp' | 'hp' | 'bp'
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0, b1, b2, a1, a2; const w = T2 * Math.min(f, sr * 0.45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    if (kind === 'lp') { b0 = b2 = (1 - c) / 2 / a0; b1 = (1 - c) / a0; } else if (kind === 'hp') { b0 = b2 = (1 + c) / 2 / a0; b1 = -(1 + c) / a0; } else { b0 = al / a0; b1 = 0; b2 = -b0; } a1 = -2 * c / a0; a2 = (1 - al) / a0;
    return (x) => { const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  }
  let SAW = null; // dente di sega con 14 armoniche (niente fischi da campionamento), da una tabella: calcolarlo ogni volta fermava lo schermo
  const saw = (p) => { if (!SAW) { SAW = new Float32Array(4097); for (let i = 0; i < 4097; i++) for (let k = 1; k <= 14; k++) SAW[i] += Math.sin(T2 * k * i / 4096) / k * 0.6; } p = (p - Math.floor(p)) * 4096; const i = p | 0; return SAW[i] + (SAW[i + 1] - SAW[i]) * (p - i); };
  function room(x, sr, wet, sec, seed) { // stanza: quattro ritardi che si richiamano, diversi a destra e a sinistra
    return [0, 1].map((ch) => {
      const o = Float32Array.from(x), D = [0.0297, 0.0371, 0.0411, 0.0437].map((d) => Math.round((d + ch * 0.0013 + seed * 0.0002) * sr)), s = new Float32Array(x.length);
      for (const d of D) { const g = Math.pow(10, -3 * d / sr / sec), b = new Float32Array(d); let l = 0; for (let i = 0, p = 0; i < x.length; i++) { const v = b[p]; l += (v - l) * 0.45; b[p] = x[i] + l * g; s[i] += v; if (++p === d) p = 0; } }
      for (const d of [0.005, 0.0017]) { const n = Math.round(d * sr), b = new Float32Array(n); for (let i = 0, p = 0; i < s.length; i++) { const v = b[p], y = v - 0.7 * s[i]; b[p] = s[i] + 0.7 * y; s[i] = y; if (++p === n) p = 0; } }
      for (let i = 0; i < o.length; i++) o[i] += s[i] * wet * 0.3; return o;
    });
  }
  const make = {
    // tre squilli corti e uno lungo, la tromba da dancehall
    horn(sr) {
      const n = Math.round(2.1 * sr), x = new Float32Array(n), lp = band(sr, 3800, 0.8, 'lp'), hp = band(sr, 260, 0.7, 'hp'), B = [[0, 0.1], [0.145, 0.1], [0.29, 0.1], [0.435, 0.95]], F = [466, 587, 349]; const ph = [0, 0.3, 0.6, 0.1, 0.5, 0.8];
      for (let i = 0; i < n; i++) {
        const t = i / sr, b = B.find(([a, l]) => t >= a && t < a + l + 0.05); let v = 0;
        if (b) { const u = t - b[0], e = Math.min(1, u / 0.008) * (u > b[1] ? Math.max(0, 1 - (u - b[1]) / 0.05) : 1), bend = (1 - 0.09 * Math.exp(-u * 60)) * (u > b[1] - 0.06 ? 1 - 0.5 * (u - b[1] + 0.06) : 1); F.forEach((f, k) => { for (const z of [0, 1]) { ph[k * 2 + z] += f * bend * (z ? 1.006 : 0.997) / sr; v += saw(ph[k * 2 + z]) * (k ? 0.7 : 1); } }); v = Math.tanh(v * 1.5) * e; }
        x[i] = hp(lp(v));
      }
      return room(x, sr, 0.35, 0.9, 1);
    },
    sirena(sr) {
      const n = Math.round(3 * sr), x = new Float32Array(n), lp = band(sr, 3200, 0.9, 'lp'), D = Math.round(0.28 * sr); let p = 0;
      for (let i = 0; i < n; i++) { const t = i / sr, e = t < 1.7 ? Math.min(1, t / 0.01) : Math.max(0, 1 - (t - 1.7) / 0.06), l = (t * 3.4) % 1; p += (540 + 620 * (l < 0.75 ? l / 0.75 : (1 - l) / 0.25)) / sr; x[i] = lp(Math.tanh(Math.sin(T2 * p) * 2.6) * 0.8 + saw(p) * 0.25) * e; }
      for (let i = D; i < n; i++) x[i] += x[i - D] * 0.42;
      return room(x, sr, 0.25, 1, 2);
    },
    // raffica di quattro: schiocco, corpo e coda
    spari(sr) {
      const n = Math.round(2 * sr), x = new Float32Array(n), R = rnd(77);
      [0, 0.125, 0.25, 0.5].forEach((a, k) => {
        const lp = band(sr, 5200 - k * 250, 0.7, 'lp'), tail = band(sr, 850, 0.6, 'lp'), hp = band(sr, 1800, 0.7, 'hp'), o = Math.round(a * sr); let p = 0;
        for (let i = 0; i + o < n; i++) { const t = i / sr, r = R(); p += (48 + 150 * Math.exp(-t * 38)) / sr; x[i + o] += Math.tanh((lp(r) * Math.exp(-t * 34) * 2.6 + hp(r) * Math.exp(-t * 190) * 2.2 + Math.sin(T2 * p) * Math.exp(-t * 17) * 1.5 + tail(r) * Math.exp(-t * 6.5) * 0.7) * 1.4) * 0.8; }
      });
      return room(x, sr, 0.5, 1.3, 3);
    },
    // il disco tirato indietro: un pezzetto di musica che corre e poi si ferma
    rewind(sr) {
      const n = Math.round(1.7 * sr), x = new Float32Array(n), R = rnd(5), bp = band(sr, 2600, 0.8, 'bp'), lp = band(sr, 7000, 0.7, 'lp'); let q = 0;
      for (let i = 0; i < n; i++) {
        const t = i / sr, v = t < 0.16 ? 1 + 5.5 * t / 0.16 : 6.5 * Math.pow(Math.max(0, 1 - (t - 0.16) / 1.4), 1.7), e = Math.min(1, t / 0.006) * Math.min(1, v * 1.6); q += v / sr;
        const beat = (q * 2.2) % 1, kick = Math.sin(T2 * 60 * q) * Math.exp(-(1 - beat) * 7), hat = Math.exp(-((1 - (q * 4.4) % 1)) * 12); // al contrario i colpi crescono e poi si tagliano
        x[i] = lp(Math.tanh((saw(q * 196) + saw(q * 246.9) + saw(q * 293.7)) * (0.22 + 0.3 * beat) + kick * 1.1 + bp(R()) * (hat * 1.6 + 0.35 * v / 6.5))) * e;
      }
      return room(x, sr, 0.12, 0.5, 4);
    },
    impact(sr) {
      const n = Math.round(3 * sr), x = new Float32Array(n), R = rnd(12), lp = band(sr, 1400, 0.6, 'lp'), lo = band(sr, 240, 0.7, 'lp'); let p = 0;
      for (let i = 0; i < n; i++) { const t = i / sr, r = R(), out = Math.min(1, (3 - t) / 0.4); p += (33 + 95 * Math.exp(-t * 9)) / sr; x[i] = Math.tanh(Math.sin(T2 * p) * Math.exp(-t * 1.7) * 1.7 + lp(r) * Math.exp(-t * 11) * 2.4 + lo(r) * Math.exp(-t * 2.6) * 1.8) * out; }
      return room(x, sr, 0.45, 2.2, 5);
    },
    crash(sr) {
      const n = Math.round(2.8 * sr), F = [3170, 4210, 5390, 6530, 7610, 8890];
      return [0, 1].map((ch) => { const x = new Float32Array(n), R = rnd(31 + ch), hp = band(sr, 3600, 0.7, 'hp'), bp = band(sr, 7800, 0.7, 'bp'); for (let i = 0; i < n; i++) { const t = i / sr, r = R(); let m = 0; F.forEach((f, k) => { m += Math.sin(T2 * f * t * (1 + ch * 0.0007) + 3 * Math.sin(T2 * f * 0.414 * t + k)); }); x[i] = (hp(r) * 0.8 + bp(r) * 0.7 + m * 0.07) * (Math.exp(-t * 1.9) * 0.75 + Math.exp(-t * 16) * 0.6) * Math.min(1, t / 0.001) * Math.min(1, (2.8 - t) / 0.3); } return x; });
    }
  };
  // stesso volume all'orecchio: conta il decimo di secondo più forte, e nessun picco oltre 0,9
  function level(C, sr, to = 0.26) {
    const w = Math.round(sr / 10); let top = 0, pk = 0; for (let a = 0; a < C[0].length; a += w >> 1) { let s = 0, e = Math.min(C[0].length, a + w); for (let i = a; i < e; i++) s += C[0][i] ** 2 + C[1][i] ** 2; top = Math.max(top, s / 2 / w); }
    for (const c of C) for (let i = 0; i < c.length; i++) pk = Math.max(pk, Math.abs(c[i])); const g = Math.min(to / Math.sqrt(top || 1), 0.9 / (pk || 1)); for (const c of C) for (let i = 0; i < c.length; i++) c[i] *= g; return C;
  }

  // ---------- set e file ----------
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36), txt = (s, n) => String(s == null ? '' : s).slice(0, n);
  const start = () => ({ v: 1, cur: 'base', vol: 0.9, sets: [{ id: 'base', name: 'Il mio set', pads: [...Object.keys(LIB).map((s) => ({ s, name: LIB[s][0], mode: 'one', vol: 1 })), null] }] });
  // quello che c'è su disco o in un backup può essere di chiunque: si tiene solo ciò che ha la forma giusta
  function valid(v) {
    if (!v || !Array.isArray(v.sets)) return start(); const n01 = (x, d) => (Number.isFinite(x) ? clamp(x, 0, 1) : d);
    const pad = (p) => (p && typeof p.s === 'string' && (Object.hasOwn(LIB, p.s) || /^u:[a-z0-9]{6,30}$/.test(p.s)) ? { s: p.s, name: txt(p.name, 24) || (LIB[p.s] || ['Suono'])[0], mode: MODES.some((m) => m[0] === p.mode) ? p.mode : 'one', vol: n01(p.vol, 1) } : null);
    const sets = v.sets.filter((s) => s && /^[a-z0-9]{3,30}$/.test(s.id) && Array.isArray(s.pads)).slice(0, 60).map((s) => ({ id: s.id, name: txt(s.name, 30) || 'Set', pads: Array.from({ length: N }, (_, i) => pad(s.pads[i])) }));
    if (!sets.length) return start(); return { v: 1, cur: sets.some((s) => s.id === v.cur) ? v.cur : sets[0].id, vol: n01(v.vol, 0.9), sets };
  }
  const merge = (a, b) => ({ ...a, sets: [...a.sets, ...b.sets.filter((s) => !a.sets.some((x) => x.id === s.id))] }); // a comanda, di b restano i set in più
  let S = start(), body = null, btn = null, sel = -1, out = null, prev = null, saveT = 0;
  const buf = new Map(), wait = new Map(), live = Array(N).fill(null); // buf: suono -> AudioBuffer. live: cosa sta suonando su ogni pad
  const set = () => S.sets.find((s) => s.id === S.cur) || S.sets[0], P = (i) => set().pads[i];
  const ready = (async () => { try { const v = await DB.get('meta', '__pads'); if (v) S = valid(v); } catch (e) { /* primo avvio */ } })();
  const save = () => { clearTimeout(saveT); saveT = setTimeout(async () => { await ready; if (await DB.put('meta', '__pads', S) === null) toast('Spazio del browser pieno: i pad restano solo fino alla chiusura'); }, 250); };
  // un file che non è più su nessun pad si butta
  function sweep(s) { if (s && s.startsWith('u:') && !S.sets.some((x) => x.pads.some((p) => p && p.s === s))) { buf.delete(s); DB.del('meta', '__padsnd:' + s.slice(2)); } }
  async function get(s) {
    if (s === 'riser') return null; if (buf.has(s)) return buf.get(s); if (wait.has(s)) return wait.get(s);
    const job = (async () => {
      const c = audio(); let b;
      if (LIB[s]) { const C = level(make[s](c.sampleRate), c.sampleRate, s === 'impact' ? 0.38 : 0.26); b = c.createBuffer(2, C[0].length, c.sampleRate); C.forEach((x, i) => b.copyToChannel(x, i)); }
      else { const r = await DB.get('meta', '__padsnd:' + s.slice(2)); if (!r || !(r.d instanceof Uint8Array)) throw new Error('file mancante'); b = await c.decodeAudioData(await playable(r.d.slice().buffer)); }
      buf.set(s, b); return b;
    })(); wait.set(s, job); try { return await job; } finally { wait.delete(s); }
  }
  // uno alla volta e con un respiro in mezzo: si può fare anche mentre la musica suona
  async function warm() { await ready; for (const p of set().pads) if (p && !buf.has(p.s) && p.s !== 'riser') { await new Promise((r) => setTimeout(r, 30)); try { await get(p.s); } catch (e) { /* lo dice quando lo premi */ } } }

  // ---------- suonare ----------
  // il deck che il pubblico sente: dà BPM e frasi
  function lead() { const L = [decks.A, decks.B].filter((d) => d.playing && d.a && d.buffer); if (!L.length) return null; const w = Automix.on && (Automix.trans ? Automix.trans.I : Automix.lead); return L.includes(w) ? w : L.sort((a, b) => Guard.level(b) - Guard.level(a))[0]; }
  // secondi fino all'inizio della frase dopo. Mai meno di 3 beat (non farebbe in tempo a salire) né più di 16 e rotti: in una frase lunga vale il mezzo giro
  function toPhrase(d, t) {
    const pos = d.posAt(t), k = d.beatOf(pos), f = d.a.phrases || [], at = f.filter((p) => p.beat <= k + 0.05).pop(), from = at ? at.beat : d.a.barOffset || 0, nx = f.find((p) => p.beat >= k + 3); let to = from + Math.ceil((k + 3 - from) / 16) * 16;
    if (nx && nx.beat < to) to = nx.beat; return { beats: to - k, to, sec: (d.posOfBeat(to) - pos) / d.rateAt(t) };
  }
  function bus() { if (!out) { out = audio().createGain(); out.gain.value = S.vol ** 2; out.connect(master); } return out; }
  function voice(i, g) { const v = ctx.createGain(); v.gain.value = g; v.connect(bus()); return v; }
  function stop(i, fade = 0.012) {
    const v = live[i]; if (!v) return; live[i] = null; v.dead = true; clearTimeout(v.t); const t = ctx.currentTime; for (const g of v.g) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, fade / 3); } for (const s of v.src) try { s.stop(t + fade + 0.02); } catch (e) { /* già finito */ } setTimeout(() => v.g.forEach((g) => g.disconnect()), fade * 1000 + 120); lamp(i);
  }
  function done(i, v) { if (live[i] === v) { live[i] = null; lamp(i); } v.g.forEach((g) => g.disconnect()); }
  let noise = null;
  function riser(i, p) {
    const t = ctx.currentTime + 0.005, d = lead(), sec = d ? toPhrase(d, t).sec : 4, g = voice(i, p.vol), m = ctx.createGain(), bp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), tone = ctx.createGain(), end = t + sec;
    if (!noise) { noise = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate); for (let c = 0; c < 2; c++) { const x = noise.getChannelData(c), R = rnd(9 + c); for (let k = 0; k < x.length; k++) x[k] = R(); } }
    m.gain.setValueAtTime(0.02, t); m.gain.exponentialRampToValueAtTime(0.8, end - 0.03); m.gain.linearRampToValueAtTime(0, end); m.connect(g);
    const n = ctx.createBufferSource(); n.buffer = noise; n.loop = true; bp.type = 'bandpass'; bp.Q.value = 1.1; bp.frequency.setValueAtTime(320, t); bp.frequency.exponentialRampToValueAtTime(9500, end); n.connect(bp); bp.connect(m);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(500, t); lp.frequency.exponentialRampToValueAtTime(6000, end); tone.gain.value = 0.16; lp.connect(tone); tone.connect(m);
    const O = [-9, 9].map((c) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.detune.value = c; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(880, end); o.connect(lp); return o; }), v = { g: [g], src: [n, ...O], sec, end };
    for (const s of v.src) { s.start(t); s.stop(end + 0.01); } n.onended = () => { if (!v.dead) done(i, v); }; live[i] = v; lamp(i);
  }
  // giro a tempo: ogni giro è una sorgente nuova messa sul beat del brano, così segue il BPM anche quando l'Automix lo sposta
  function loop(i, p, b) {
    const v = { g: [], src: [], loop: true, at: 0 }, bpm = () => { const d = lead(); return d ? d.a.beatLen / d.rate : 0; }, one = bpm();
    const n = !one ? 0 : [1, 2, 4, 8, 16, 32, 64].reduce((x, y) => (Math.abs(Math.log(b.duration / (y * one))) < Math.abs(Math.log(b.duration / (x * one))) ? y : x));
    const snap = (t) => { const d = lead(); if (!d) return t; const k = d.beatOf(d.posAt(t)), q = Math.round(k), e = (d.posOfBeat(q) - d.posOfBeat(k)) / d.rateAt(t); return Math.abs(e) < 0.25 * bpm() ? t + e : t; };
    const d = lead(), now = ctx.currentTime + 0.01; let t0 = now; if (d) { const k = d.beatOf(d.posAt(now)), q = Math.ceil(k - 0.12); t0 = Math.max(now, now + (d.posOfBeat(q) - d.posAt(now)) / d.rateAt(now)); } v.at = t0;
    const step = () => {
      if (v.dead) return;
      while (v.at < ctx.currentTime + 0.4) {
        const x = bpm(), len = n && x ? n * x : b.duration, s = ctx.createBufferSource(), g = voice(i, 0), a = Math.max(v.at, ctx.currentTime), r = n && x ? b.duration / len : 1; s.buffer = b; s.playbackRate.value = r;
        g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(p.vol, a + 0.003); g.gain.setValueAtTime(p.vol, a + len - 0.003); g.gain.linearRampToValueAtTime(0, a + len + 0.002); s.connect(g); s.start(a); s.stop(a + len + 0.01); v.src.push(s); v.g.push(g);
        s.onended = () => { g.disconnect(); v.src.splice(v.src.indexOf(s), 1); v.g.splice(v.g.indexOf(g), 1); }; v.sec = len; const nx = snap(a + len); v.at = nx > a + len / 2 ? nx : a + len;
      }
      v.t = setTimeout(step, 90);
    };
    v.beats = n; v.from = t0; live[i] = v; step(); lamp(i);
  }
  let asked = Array(N).fill(0);
  async function hit(i, on = true, off = false) {
    const p = P(i); if (!p) return; const mode = p.s === 'riser' ? 'one' : p.mode, w = live[i];
    if (!on) { if (mode === 'hold') { asked[i]++; stop(i, 0.03); } return; } const ask = ++asked[i];
    resumeAudio(); if (off) return stop(i, 0.06); if (w && (w.loop || w.sec > LONG || p.s === 'riser') && mode !== 'hold') return stop(i, 0.08);
    if (p.s === 'riser') return riser(i, p);
    let b = buf.get(p.s); if (!b) { try { b = await get(p.s); } catch (e) { return toast(`Non riesco ad aprire «${p.name}»: ricaricalo sul pad`); } if (ask !== asked[i] || P(i) !== p) return; } // intanto è stato rilasciato o ripremuto
    stop(i, 0.006); if (mode === 'loop') return loop(i, p, b);
    const g = voice(i, p.vol), s = ctx.createBufferSource(), v = { g: [g], src: [s], sec: b.duration }; s.buffer = b; s.connect(g); s.onended = () => { if (!v.dead) done(i, v); }; s.start(); live[i] = v; lamp(i);
  }

  // ---------- schermo ----------
  const pads = () => (body ? body.querySelectorAll('.kt-p') : []);
  function lamp(i) {
    const e = pads()[i], v = live[i]; if (!e) return; e.classList.toggle('play', !!v); const bar = e.querySelector('i'); if (!bar) return; bar.getAnimations().forEach((a) => a.cancel());
    if (v && v.sec && !Motion.still) bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: v.sec * 1000, iterations: v.loop ? Infinity : 1, fill: 'forwards' });
  }
  function draw() {
    if (!body) return; const s = set(); body.classList.toggle('edit', !!body.dataset.edit);
    body.innerHTML = `<div class="kt-h"><button class="kt-set" aria-haspopup="listbox" aria-expanded="false" title="Cambia set"><b>${escapeHtml(s.name)}</b>${I.down}</button><button class="kt-e${body.dataset.edit ? ' on' : ''}" aria-pressed="${!!body.dataset.edit}" title="Modifica i pad" aria-label="Modifica i pad">${I.edit}</button></div>
      <div class="kt-g">${s.pads.map((p, i) => (p ? `<button class="kt-p${i === sel ? ' sel' : ''}" data-i="${i}" title="${escapeHtml(p.name)}, tasto ${i + 1}">${LIB[p.s] ? svg(LIB[p.s][1]) : I.own}<b>${escapeHtml(p.name)}</b><i></i></button>` : `<button class="kt-p add${i === sel ? ' sel' : ''}" data-i="${i}" title="Metti un tuo suono, o trascinalo qui" aria-label="Pad ${i + 1} vuoto: metti un tuo suono">${I.add}</button>`)).join('')}</div>
      ${sel >= 0 ? form(P(sel)) : `<label class="kt-v" title="Volume dei suoni">${svg('<path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500z"/>')}<input type="range" data-k="all" min="0" max="1" step="0.01" value="${S.vol}" aria-label="Volume dei suoni"></label>`}`;
    live.forEach((v, i) => v && lamp(i)); rangeFills();
  }
  function form(p) {
    if (!p) return `<div class="kt-f"><div class="kt-a"><button data-do="lib">Suoni pronti</button><button data-do="file">Un tuo file</button></div></div>`;
    return `<div class="kt-f"><input type="text" class="kt-n" maxlength="24" value="${escapeHtml(p.name)}" aria-label="Nome del pad">${p.s === 'riser' ? '' : `<div class="seg am-seg" role="group" aria-label="Come suona">${MODES.map(([k, t, h]) => `<button data-m="${k}" class="${p.mode === k ? 'on' : ''}" aria-pressed="${p.mode === k}" title="${h}">${t}</button>`).join('')}</div>`}
      <label class="kt-v" title="Volume di questo pad">${svg('<path d="M4 9.500v5h3.500L12 18.500v-13L7.5 9.500z"/>')}<input type="range" data-k="one" min="0" max="1" step="0.01" value="${p.vol}" aria-label="Volume di questo pad"></label>
      <div class="kt-a"><button data-do="lib">Suoni pronti</button><button data-do="file">Un tuo file</button><button data-do="del">Togli</button></div></div>`;
  }
  const edit = (i) => { sel = i; if (i >= 0) body.dataset.edit = '1'; draw(); };
  function put(i, p, S0 = set()) { if (S0 === set()) stop(i); const was = S0.pads[i]; S0.pads[i] = p; if (was) sweep(was.s); save(); draw(); }
  async function file(i, f) {
    const S0 = set(); if (!f) return; if (f.size > BIG) return toast('File troppo grande: sui pad vanno suoni fino a 1 minuto');
    let ab, b; try { ab = await f.arrayBuffer(); b = await audio().decodeAudioData(await playable(ab.slice(0))); } catch (e) { return toast(`«${f.name}» non è un suono che riesco ad aprire`); }
    if (b.duration > MAX) return toast('Troppo lungo: sui pad vanno suoni fino a 1 minuto');
    const id = uid(), name = txt(f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim(), 24) || 'Suono'; await ready;
    if (await DB.put('meta', '__padsnd:' + id, { name, d: new Uint8Array(ab) }) === null) toast('Spazio del browser pieno: il suono resta solo fino alla chiusura');
    buf.set('u:' + id, b); if (S.sets.includes(S0)) put(i, { s: 'u:' + id, name, mode: 'one', vol: 1 }, S0); else DB.del('meta', '__padsnd:' + id); // il set è stato tolto mentre il file si apriva
  }
  function choose(i) { const x = document.createElement('input'); x.type = 'file'; x.accept = 'audio/*,.mp3,.wav,.flac,.aiff,.aif,.m4a,.aac,.ogg,.opus'; x.onchange = () => file(i, x.files[0]); x.click(); }
  const free = (n) => { let k = n, i = 2; while (S.sets.some((s) => s.name === k)) k = n + ' ' + i++; return k; };
  function change(id) { live.forEach((v, i) => stop(i)); asked = asked.map((x) => x + 1); S.cur = id; sel = -1; save(); draw(); warm(); }
  function rename() {
    const h = body.querySelector('.kt-set'), x = document.createElement('input'), s = set(); let end = false; x.type = 'text'; x.maxLength = 30; x.value = s.name; x.className = 'kt-n'; x.setAttribute('aria-label', 'Nome del set'); h.replaceWith(x); x.focus(); x.select();
    const ok = (keep) => { if (end) return; end = true; const v = x.value.trim(); if (keep && v) s.name = v; save(); draw(); }; x.onblur = () => ok(true); x.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') ok(true); else if (e.key === 'Escape') ok(false); };
  }
  function sets(b) {
    const L = S.sets.map((s) => ['=' + s.id, s.name]); L.push(['new', 'Nuovo set'], ['ren', 'Rinomina']); if (S.sets.length > 1) L.push(['del', 'Elimina questo set']);
    AutomixUI.pop(b, 'Set di suoni', L, '=' + S.cur, (v) => {
      if (v[0] === '=') return change(v.slice(1)); if (v === 'ren') return rename();
      if (v === 'new') { const id = uid(); S.sets.push({ id, name: free('Nuovo set'), pads: Array(N).fill(null) }); change(id); return rename(); }
      const s = set(), at = S.sets.indexOf(s); if (!Guard.ask('kit' + s.id, `Scegli di nuovo Elimina per togliere «${s.name}»`)) return;
      S.sets.splice(at, 1); change(S.sets[Math.max(0, at - 1)].id); s.pads.forEach((p) => p && sweep(p.s));
    });
  }
  const shown = () => !!body && !body.hidden;
  function show() { showTab('suoni'); warm(); }
  // SLICER sulla console: apre la scheda da sola, e uscendo dai suoni torna quella di prima (solo se nel frattempo non hai cambiato tu)
  function pads8(on) { if (Phone.on) return warm(); if (on) { if (!shown()) { const b = $('.tabs button.on'); prev = b ? b.dataset.tab : null; show(); } else warm(); } else if (prev && shown()) { const b = $(`.tabs [data-tab="${prev}"]`); prev = null; if (b) b.click(); } }

  function init() {
    const T = $('.sidepanel .tabs'); btn = document.createElement('button'); btn.dataset.tab = 'suoni'; btn.title = 'Suoni'; btn.innerHTML = svg(I.tab) + '<span class="tl">Suoni</span>'; T.querySelector('[data-tab="automix"]').after(btn);
    body = document.createElement('div'); body.className = 'tabbody'; body.id = 'tab-suoni'; body.hidden = true; $('#tab-automix').after(body); btn.onclick = () => { prev = null; show(); };
    let down = -1; const up = () => { if (down >= 0) hit(down, false); down = -1; };
    body.addEventListener('pointerdown', (e) => { const b = e.target.closest('.kt-p'); if (!b || e.button || body.dataset.edit) return; const i = +b.dataset.i; if (!P(i)) return; down = i; hit(i, true, e.shiftKey); }); // alla pressione, non al rilascio: un colpo deve partire subito
    for (const k of ['pointerup', 'pointercancel', 'blur']) addEventListener(k, up);
    body.addEventListener('contextmenu', (e) => { const b = e.target.closest('.kt-p'); if (!b) return; e.preventDefault(); up(); edit(+b.dataset.i); });
    body.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return; const p = sel >= 0 ? P(sel) : null, i = b.dataset.i;
      if (i != null) { if (body.dataset.edit) edit(+i === sel ? -1 : +i); else if (!P(+i)) choose(+i); else if (!e.detail) { hit(+i, true); if (P(+i).mode === 'hold') setTimeout(() => hit(+i, false), 300); } return; } // e.detail 0 = Invio da tastiera
      if (b.classList.contains('kt-set')) return sets(b);
      if (b.classList.contains('kt-e')) { if (body.dataset.edit) { delete body.dataset.edit; sel = -1; } else { body.dataset.edit = '1'; sel = 0; } return draw(); }
      if (b.dataset.m && p) { stop(sel); p.mode = b.dataset.m; save(); return draw(); }
      const at = sel; if (b.dataset.do === 'file') choose(at); else if (b.dataset.do === 'del') put(at, null);
      else if (b.dataset.do === 'lib') AutomixUI.pop(b, 'Suoni pronti', Object.keys(LIB).map((k) => [k, LIB[k][0]]), p ? p.s : '', (k) => { put(at, { s: k, name: LIB[k][0], mode: 'one', vol: 1 }); warm(); });
    });
    body.addEventListener('input', (e) => {
      const x = e.target, p = sel >= 0 ? P(sel) : null; if (x.dataset.k === 'all') { S.vol = +x.value; if (out) out.gain.setTargetAtTime(S.vol ** 2, ctx.currentTime, 0.015); } else if (x.dataset.k === 'one' && p) { p.vol = +x.value; const v = live[sel]; if (v && !v.loop) v.g[0].gain.setTargetAtTime(p.vol, ctx.currentTime, 0.015); }
      else if (x.classList.contains('kt-n') && p) { p.name = x.value.trim() || (LIB[p.s] || ['Suono'])[0]; const n = pads()[sel].querySelector('b'); if (n) n.textContent = p.name; } else return; save();
    });
    // un file dal computer, o un suono corto già in libreria
    const spot = (e) => { const t = e.dataTransfer.types; return t.includes('Files') || t.includes('text/x-track') ? e.target.closest('.kt-p') : null; }, clear = () => pads().forEach((x) => x.classList.remove('drag'));
    body.addEventListener('dragover', (e) => { const b = spot(e); clear(); if (b) { e.preventDefault(); b.classList.add('drag'); } }); body.addEventListener('dragleave', (e) => { if (!body.contains(e.relatedTarget)) clear(); });
    body.addEventListener('drop', (e) => { const b = spot(e); clear(); if (!b) return; e.preventDefault(); const t = byId(e.dataTransfer.getData('text/x-track')), i = +b.dataset.i; if (t && t.peer) return toast('Questo brano è sul PC del socio'); file(i, t ? t.file : e.dataTransfer.files[0]); });
    // tasti 1-8, solo con la scheda aperta
    const num = (e) => (/^(Digit|Numpad)[1-8]$/.test(e.code) ? +e.code.slice(-1) - 1 : -1), held = new Set();
    document.addEventListener('keydown', (e) => { const i = num(e); if (i < 0 || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !shown() || !body.offsetParent || e.target.matches('input:not([type=range]),select,textarea') || $('.overlay:not([hidden])')) return; e.preventDefault(); held.add(i); hit(i, true, e.shiftKey); });
    document.addEventListener('keyup', (e) => { const i = num(e); if (held.delete(i)) hit(i, false); });
    ready.then(draw);
  }
  // luce del pad sulla console: bianca mentre suona, viola se c'è un suono, spenta se è vuoto
  const light = (i) => (live[i] ? 63 : P(i) ? MIDI_PADS.snd : 0);
  return { init, hit, stop, light, pads8, valid, merge, file, toPhrase, lead, get, warm, live, LIB, make, level, get S() { return S; }, get out() { return out; }, ready };
})();
