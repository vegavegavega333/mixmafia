// ======================= Effetti e roll su misura del brano =======================
// Niente rete nuova: usa quello che l'app sa già (griglia, onda per bande, bassi per beat, tonalità, voce separata) per scegliere
// tempo, quantità e tipo di ogni effetto, il ritmo e il punto d'attacco del gate, e per tenere i roll sempre puliti.
// Le regolazioni fatte a mano vincono e restano legate a quel brano (localStorage 'mmFxSong').
const GATE_PATS = [
  { name: 'dritto', p: 'x.x.x.x.x.x.x.x.', bias: 0.12 },
  { name: 'in levare', p: '..x...x...x...x.', bias: 0 },
  { name: 'dembow', p: 'x..x..x.x..x..x.', bias: 0.04 },
  { name: 'terzinato', p: 'x..x..x..x..x.x.', bias: 0 },
  { name: 'galoppo', p: 'x.xxx.xxx.xxx.xx', bias: 0 },
  { name: 'spezzato', p: 'x.xx..x.x.xx..x.', bias: 0 }
];
const ROLL_MAX = { 0.0625: 1, 0.125: 2, 0.25: 4, 0.5: 8, 1: 16, 2: 16 }; // beat: oltre, un roll stanca o diventa un ronzio

const SongFx = {
  K: 'mmFxSong', mem: null,
  // ---- regolazioni a mano, ricordate per brano ed effetto ----
  own(t) { if (!this.mem) { try { this.mem = JSON.parse(localStorage.getItem(this.K)) || {}; } catch (e) { this.mem = {}; } } return (t && this.mem[t.key]) || {}; },
  keep(t, id, v) {
    if (!t || !t.key) return; const o = this.own(t), m = this.mem; delete m[t.key];
    if (v) o[id] = Object.assign({}, o[id], v); else delete o[id];
    if (Object.keys(o).length) m[t.key] = o;
    const k = Object.keys(m); for (let i = 0; i < k.length - 400; i++) delete m[k[i]]; // gli ultimi 400 brani toccati
    try { localStorage.setItem(this.K, JSON.stringify(m)); } catch (e) { }
  },

  // ---- lettura del brano ----
  // livello di un pezzetto in tre bande (bassi, medi, alti), letto dall'audio: l'onda disegnata è troppo smussata per vedere gli attacchi
  lev(d, p, len) {
    const b = d.buffer, x = b.getChannelData(0), sr = b.sampleRate, i0 = Math.max(0, Math.round(p * sr)), i1 = Math.min(x.length, i0 + Math.round(len * sr)), w = Math.max(0, i0 - 300), kl = 1 - Math.exp(-2 * Math.PI * 130 / sr), kh = 1 - Math.exp(-2 * Math.PI * 3500 / sr);
    let y1 = 0, y2 = 0, z = 0, l = 0, m = 0, h = 0; for (let i = w; i < i1; i++) { const u = x[i]; y1 += kl * (u - y1); y2 += kl * (y1 - y2); z += kh * (u - z); if (i >= i0) { const a = z - y1, c = u - z; l += y2 * y2; m += a * a; h += c * c; } }
    const n = Math.max(1, i1 - i0); return [Math.sqrt(l / n), Math.sqrt(m / n), Math.sqrt(h / n)];
  },
  // forza dell'attacco in quel punto: quanto sale rispetto a subito prima, per banda
  hit(d, p) { const u = this.lev(d, p - 0.04, 0.03), v = this.lev(d, p - 0.004, 0.034); return v.map((x, i) => Math.max(0, x - u[i])); },
  // accenti medi nei 16 passi della battuta, per banda
  groove(d, k0, bars, st = 1) {
    const a = d.a, g = [0, 1, 2].map(() => new Float32Array(16));
    for (let b = 0; b < bars; b++) for (let s = 0; s < 16; s++) { const k = k0 + b * st * 4 + s / 4; if (k >= 0 && k < a.nBeats - 1) this.hit(d, gPosOfBeat(a, k)).forEach((v, i) => { g[i][s] += v; }); }
    return g;
  },
  // rullanti e piatti contano più della cassa, che si sente un po' anche nei medi
  accents(m, h) { const M = Math.max(...m) || 1, H = Math.max(...h) || 1; return m.map((v, i) => 0.4 * v / M + h[i] / H); },
  corr(g, pat) {
    let mg = 0, mp = 0; const p = Array.from(pat, c => c === 'x' ? 1 : 0); for (let i = 0; i < 16; i++) { mg += g[i] / 16; mp += p[i] / 16; }
    let x = 0, y = 0, z = 0; for (let i = 0; i < 16; i++) { const u = g[i] - mg, v = p[i] - mp; x += u * v; y += u * u; z += v * v; } return y > 0 ? x / Math.sqrt(y * z) : 0;
  },
  // una battuta: livello e quanto il suono è tenuto (accordi, voce, pad) invece che a colpi
  bar(d, k) {
    const a = d.a, v = []; for (let i = 0; i < 32; i++) { const q = this.lev(d, gPosOfBeat(a, k + i / 8), a.beatLen / 8); v.push(q[1] + 0.5 * q[2]); }
    const m = v.reduce((x, y) => x + y, 0) / 32; v.sort((x, y) => x - y); return { level: m, hold: m > 0.002 ? (v[4] + v[8]) / 2 / m : 0 };
  },
  // carta d'identità del brano, calcolata una volta per griglia
  of(d) {
    const a = d.a; if (!a || !a.wave || !d.buffer) return null; if (d._song && d._song.a === a) return d._song;
    const b0 = a.barOffset, n = Math.max(1, Math.floor((a.nBeats - b0) / 4)), st = Math.max(1, Math.floor(n / 14)), bars = [];
    for (let i = 0; i < n; i += st) bars.push(this.bar(d, b0 + i * 4));
    const top = Math.max(0.01, ...bars.map(b => b.level)), full = bars.filter(b => b.level > top * 0.4), [low, mid, high] = this.groove(d, b0, Math.floor(n / st), st);
    const four = this.corr(low, 'x...x...x...x...'), dem = this.corr(high, '...x..x....x..x.');
    // quanto è brillante: energia delle differenze tra campioni su 40 finestre sparse
    const x = d.buffer.getChannelData(0), W = 2048, k48 = d.buffer.sampleRate / 48000; let e = 0, de = 0;
    for (let i = 1; i <= 40; i++) { const o = Math.floor((x.length - W) * i / 41); for (let j = 1; j < W; j++) { const u = x[o + j], q = u - x[o + j - 1]; e += u * u; de += q * q; } }
    return d._song = {
      a, top, dense: full.length ? full.reduce((s, b) => s + b.hold, 0) / full.length : 0.4, bright: clamp(Math.sqrt(de / (e + 1e-9)) * k48 / 0.3, 0, 1),
      style: dem > 0.45 ? 'reggaeton' : four > 0.6 ? 'house' : 'trap'
    };
  },
  voice(d, beats = 8) { const p = d.pos; return d.a && Stems.voiceIn(d, p, p + beats * d.a.beatLen) || 0; },
  lowAt(a, k) { const lb = a.lowBeats; return lb[Math.min(lb.length - 1, Math.floor(k * lb.length / a.nBeats))] || 0; }, // i bassi restano sulla griglia di partenza anche con ½× e 2×
  // primo rientro dei bassi (drop) su una battuta tra due beat; null se non c'è
  drop(a, from, to) {
    const lb = a.lowBeats; if (!lb || lb.length <= 32) return null;
    const s = Array.from(lb).sort((x, y) => x - y), hi = s[Math.floor(s.length * 0.75)] || 1;
    for (let k = a.barOffset + Math.ceil((from - a.barOffset) / 4) * 4; k <= Math.min(a.nBeats - 9, to); k += 4) {
      let aft = 0, bef = 0; for (let j = 0; j < 8; j++) aft += this.lowAt(a, k + j) / 8; for (let j = 1; j <= 4; j++) bef += (k - j >= 0 ? this.lowAt(a, k - j) : 0) / 4;
      if (aft >= hi * 0.75 && bef <= aft * 0.6) return k;
    }
    return null;
  },

  // ---- effetti: tempo, quantità e carattere per questo brano, adesso ----
  fx(d, id, idle) {
    const s = this.of(d); if (!s) return null; const a = s.a, bpm = d.effBpm(), v = this.voice(d) > 0.35, D = s.dense, r = { amt: 0.5, beat: 1 };
    // la coda dura un numero intero di beat e lascia posto alla voce
    const room = (n) => { r.ir = { rt: +clamp(Math.max(1, Math.round(n)) * a.beatLen / d.rate, 1, 3.4).toFixed(2), pre: +clamp(a.beatLen / d.rate / (v ? 8 : 16), 0.012, 0.07).toFixed(3), lp: Math.round(9500 - 4500 * s.bright) }; };
    if (id === 'echo' || id === 'hall') { r.beat = v ? (bpm > 105 ? 1 : 0.5) : s.style === 'trap' ? (bpm > 115 ? 1 : 0.5) : 0.75; r.amt = 0.6 - 0.3 * D; if (id === 'hall') room(6); }
    else if (id === 'delay') { r.beat = bpm > 115 ? 0.5 : 0.25; r.amt = 0.65 - 0.25 * D; }
    else if (id === 'pingpong') { r.beat = bpm > 115 ? 0.5 : 0.25; r.amt = 0.6 - 0.25 * D; }
    else if (id === 'dub') { r.beat = 0.75; r.amt = 0.65 - 0.3 * D; }
    else if (id === 'echoout') { r.beat = bpm > 125 ? 1 : 0.5; r.amt = 0.6; }
    else if (id === 'reverb') { room(v ? 3 : 4.5 - 2 * D); r.amt = 0.62 - 0.28 * D; }
    else if (id === 'rise') { room(5); r.amt = 0.6; }
    else if (id === 'flanger') { r.beat = bpm > 115 ? 2 : 1; r.amt = 0.68 - 0.3 * s.bright; }
    else if (id === 'phaser') { r.beat = bpm > 115 ? 2 : 1; r.amt = 0.45 + 0.25 * D; }
    else if (id === 'gate') { r.pat = idle ? (d._gatePat && d._gatePat.a === a ? d._gatePat.p : GATE_PATS[0]) : this.pattern(d, Math.floor(d.beatOf(d.pos))); r.amt = v ? 0.6 : 0.75; }
    else if (id === 'wah') { // il filtro scende fino alla nota del brano
      let f = 32.703 * Math.pow(2, (a.key ? a.key.pc : 0) / 12) * d.rate; while (f < 190) f *= 2; r.f = f; r.beat = s.style === 'trap' && bpm > 115 ? 2 : 1; r.amt = v ? 0.45 : 0.6;
    } else if (id === 'revroll') { r.beat = bpm > 115 ? 0.5 : 0.25; r.amt = 0.85; }
    else if (id === 'break') r.amt = 0.85;
    else if (id === 'noise') { r.beat = 4; r.amt = 0.4; }
    else r.amt = 0.52 - 0.2 * D - (v ? 0.08 : 0);
    r.amt = Math.round(clamp(r.amt, 0.2, 0.85) * 100) / 100;
    const o = this.own(d.track)[id]; if (o) { r.mine = true; if (o.a >= 0) r.amt = o.a; if (o.b) { r.beat = o.b; r.pat = null; } }
    return r;
  },
  // i due effetti che adesso rendono di più
  best(d) {
    const s = this.of(d); if (!s) return []; const a = s.a, k = d.beatOf(d.pos), v = this.voice(d) > 0.35, dr = this.drop(a, k + 1, k + 16);
    if (dr != null) return v ? ['echo', 'rise'] : ['gate', 'rise'];
    if (v) return ['echo', 'reverb'];
    let lo = 0; for (let j = 0; j < 4; j++) lo += this.lowAt(a, k + j) / 4;
    return lo < 90 ? ['gate', 'pingpong'] : this.bar(d, k).hold > 0.45 ? ['gate', 'flanger'] : ['break', 'flanger'];
  },
  // risposta della stanza fatta per il brano: durata, ritardo iniziale e brillantezza
  ir(d, q) {
    const key = [q.rt, q.pre, q.lp].join('|'); const M = d._ir || (d._ir = new Map()); if (M.has(key)) return M.get(key);
    // prime riflessioni staccate, poi una coda che si infittisce e si scurisce, diversa a sinistra e a destra. Il volume cala proprio nel tempo chiesto
    const sr = ctx.sampleRate, p = Math.round(q.pre * sr), n = p + Math.round(q.rt * sr), b = ctx.createBuffer(2, n, sr), dec = Math.pow(0.001, 1 / (q.rt * sr)), size = clamp(q.rt / 2, 0.6, 1.4);
    const k0 = 1 - Math.exp(-2 * Math.PI * q.lp / sr), k1 = 1 - Math.exp(-2 * Math.PI * 1800 / sr);
    for (let c = 0; c < 2; c++) {
      const x = b.getChannelData(c); let y = 0, g = 1;
      for (let i = p; i < n; i++) { const t = (i - p) / (n - p), k = k0 + (k1 - k0) * Math.sqrt(t); y += k * (Math.random() * 2 - 1 - y); x[i] = y * Math.sqrt((2 - k) / k) * g * Math.min(1, 0.15 + (i - p) / (0.045 * size * sr)) * Math.min(1, (i - p) / (0.004 * sr), (n - i) / (0.03 * sr)); g *= dec; }
      [7.3, 11.9, 17.1, 23.7, 31.3, 41.9, 53.3].forEach((ms, m) => { const at = p + Math.round((ms + (c ? 1.7 + m * 0.6 : 0)) * size * sr / 1000), a = 5 * Math.pow(0.8, m) * ((m + c) % 3 ? 1 : -1); for (let i = 0; i < 24 && at + i < n; i++) x[at + i] += a * (0.5 - 0.5 * Math.cos(2 * Math.PI * (i + 0.5) / 24)) / 3; });
    }
    if (M.size > 2) M.delete(M.keys().next().value); M.set(key, b); return b;
  },

  // ---- gate: ritmo e punto d'attacco ----
  pattern(d, k) {
    const a = d.a, bar = Math.floor((k - a.barOffset) / 4);
    if (d._gatePat && d._gatePat.a === a && d._gatePat.bar === bar) return d._gatePat.p;
    const [, m, h] = this.groove(d, a.barOffset + bar * 4, 6), g = this.accents(m, h);
    let best = GATE_PATS[0], bs = -9; for (const p of GATE_PATS) { const s = this.corr(g, p.p) + p.bias; if (s > bs) { bs = s; best = p; } }
    d._gatePat = { a, bar, p: best }; return best;
  },
  // entro 8 beat: la battuta (o mezza battuta) con più suono tenuto da tagliare. Finisce da solo sul drop
  gatePoint(d) {
    const a = d.a, s = this.of(d), k = d.beatOf(d.pos), dr = this.drop(a, k + 0.5, k + 40); let from = null, bs = -9;
    for (let b = a.barOffset + Math.ceil((k + 0.35 - a.barOffset) / 2) * 2; b <= k + 8.35; b += 2) {
      if (dr != null && dr - b < 2 && dr - b >= 0 && from != null) break;
      const q = this.bar(d, b), half = ((b - a.barOffset) % 4 + 4) % 4 !== 0, sc = Math.min(1, q.level / s.top / 0.5) * (0.4 + q.hold) - (half ? 0.12 : 0) - (b - k) * 0.03;
      if (sc > bs) { bs = sc; from = b; }
    }
    return { from, end: dr != null && dr > from ? dr : null };
  },

  // ---- roll ----
  // da dove ripetere: il pezzo che comincia con un colpo vero, dentro il beat in corso
  rollStart(d, beats) {
    const a = d.a, k = d.beatOf(d.pos) + 1e-3, s0 = Math.floor(k / beats) * beats; if (beats >= 1) return s0;
    const h = (s) => { const q = this.hit(d, gPosOfBeat(a, s)); return q[0] + q[1] + q[2]; };
    let best = s0, bv = h(s0) * 1.5 + 0.02; for (let s = s0 - beats; s >= Math.floor(k); s -= beats) { const v = h(s); if (v > bv) { bv = v; best = s; } } return best;
  },
  // beat in cui il roll finisce da solo: sul drop, o quando è durato abbastanza
  rollLimit(d, beats, k) { const a = d.a, u = beats >= 0.5 ? 4 : 1, o = a.barOffset, e = o + Math.ceil((k + ROLL_MAX[beats] - o - 0.25) / u) * u, dr = this.drop(a, k + 0.2, e); return dr != null ? dr : e; },
  rollBest(d) { const s = this.of(d); if (!s) return null; const k = d.beatOf(d.pos); return this.drop(s.a, k + 0.5, k + 8) != null ? 0.25 : s.style === 'trap' ? 0.25 : s.style === 'house' ? 0.5 : 1; }
};
