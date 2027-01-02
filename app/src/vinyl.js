// ======================= Vinyl: gli scratch da disco vero =======================
// Dischi e gesti nostri, calcolati qui: nessun suono registrato da altri. Un disco (cassa, break, basso, fiati) viene letto dalla puntina alla velocità
// della mano, e il fader taglia. Velocità e tempi vengono dalle misure sul video mandato da Vega (2/1/2027), che ha approvato questi quattro.
// Per toglierne uno: la sua riga in ALL, in FX (app.js) e nei gruppi POOLS.
const Vinyl = {
  // id, nome, beat di mano, volte
  ALL: [['spinback', 'Spinback', 2, 1], ['longspin', 'Long backspin', 6, 1], ['baby', 'Baby scratch', 2, 2], ['rewind', 'Rewind', 3, 1]],
  rnd(s) { return () => (s = s * 16807 % 2147483647) / 1073741823.5 - 1; },
  // filtro a due poli, f può cambiare nel tempo (funzione del tempo in secondi)
  bq(x, sr, type, f, q = 0.707) {
    const o = new Float32Array(x.length), fn = typeof f === 'function' ? f : null; let a1 = 0, a2 = 0, b0 = 0, b1 = 0, b2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    const set = (F) => { const w = 2 * Math.PI * Math.min(F, sr * 0.45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al; if (type === 'lp') { b1 = (1 - c) / a0; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -(1 + c) / a0; b0 = b2 = -b1 / 2; } else { b0 = al / a0; b1 = 0; b2 = -b0; } a1 = -2 * c / a0; a2 = (1 - al) / a0; };
    if (!fn) set(f); for (let i = 0; i < x.length; i++) { if (fn && !(i & 63)) set(fn(i / sr)); const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; o[i] = y; } return o;
  },
  steep(x, sr, type, f, n = 3) { const Q = [[0.707], [0.541, 1.307], [0.518, 0.707, 1.932], [0.51, 0.601, 0.9, 2.563]][n - 1]; for (const q of Q) x = this.bq(x, sr, type, f, q); return x; },
  rms(x) { let e = 0; for (const v of x) e += v * v; return Math.sqrt(e / x.length) || 1e-9; },
  mix(out, x, g) { const k = g / this.rms(x); for (let i = 0; i < Math.min(out.length, x.length); i++) out[i] += x[i] * k; return out; },
  recs: {},
  rec(k, sr) { const id = k + sr; return this.recs[id] || (this.recs[id] = this['_' + k](sr)); },
  // stab: un accordo tenuto, fondamentale 183 Hz, forze delle armoniche misurate
  _stab(sr) {
    const n = Math.round(sr * 2), H = [-17, -13, -6, 0, -20, -14, -25, -29, -29, -21, -25, -22, -20, -28, -23, -21, -20, -25, -29, -29, -33], o = new Float32Array(n), r = this.rnd(5);
    H.forEach((d, k) => { for (const c of [-1, 1]) { let ph = r() * 3; const f = 184.6 * (k + 1) * (1 + c * 0.0012), g = 10 ** (d / 20); for (let i = 0; i < n; i++) { ph += 6.2832 * f / sr; o[i] += g * Math.sin(ph); } } });
    const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = r(); const a = this.steep(this.bq(x, sr, 'hp', 350), sr, 'lp', 5000, 1), k = 0.045 * this.rms(o) / this.rms(a); const m = 0.24 / this.rms(o);
    for (let i = 0; i < n; i++) o[i] = (o[i] + a[i] * k * 2) * m * Math.min(1, i / (0.003 * sr)); return o;
  },
  // cassa: colpo che scende da 190 a 50 Hz, morbido, con un po' di pelle e di stanza. sat = quanto è ruvido
  hit(o, sr, at, g = 1, len = 0.3, sat = 1.1) { const a = Math.round(at * sr), n = Math.round(len * sr); let ph = 0, lp = 0, l2 = 0; const r = this.rnd(3 + Math.round(at * 1000)); for (let i = 0; i < n && a + i < o.length; i++) { const t = i / sr, f = 50 + 140 * Math.exp(-t * 32) + 420 * Math.exp(-t * 260); ph += 6.2832 * f / sr; const q = r(); lp += (q - lp) * 0.3; l2 += (lp - l2) * 0.05; o[a + i] += g * (Math.tanh(sat * Math.sin(ph)) / Math.tanh(sat) * 0.85 * Math.exp(-t * 8) * Math.min(1, (len - t) / 0.04) + (lp - l2) * (0.7 * Math.exp(-t * 130) + 0.07 * Math.exp(-t * 14))) * Math.min(1, i / 30); } },
  _kick(sr) { const o = new Float32Array(Math.round(sr * 0.5)); this.hit(o, sr, 0.004, 0.95, 0.34, 0.7); return o; },
  // rullante: corpo a 190 e 330 Hz e rete di rumore
  snare(o, sr, at, g) { const a = Math.round(at * sr), r = this.rnd(91 + Math.round(at * 777)); let hp = 0; for (let i = 0; i < 0.2 * sr && a + i < o.length; i++) { const t = i / sr, x = r(); hp += (x - hp) * 0.12; o[a + i] += g * ((x - hp) * 0.8 * Math.exp(-t * 19) + (Math.sin(6.2832 * 192 * t) + 0.6 * Math.sin(6.2832 * 331 * t)) * 0.45 * Math.exp(-t * 28)) * Math.min(1, i / 16); } },
  hat(o, sr, at, g, d) { const a = Math.round(at * sr), r = this.rnd(37 + Math.round(at * 991)); let l = 0, m = 0; for (let i = 0; i < 0.16 * sr && a + i < o.length; i++) { const x = r(); l += (x - l) * 0.6; m += (l - m) * 0.6; o[a + i] += g * (x - m) * Math.exp(-d * i / sr); } },
  // suona un pezzo di un altro disco nostro dentro al break, a un'altra altezza
  put(o, s, sr, at, sp, g, d, len) { const a = Math.round(at * sr); for (let i = 0; i < len * sr && a + i < o.length; i++) { const y = i * sp, q = Math.floor(y), t = y - q; if (q + 1 >= s.length) break; o[a + i] += (s[q] * (1 - t) + s[q + 1] * t) * g * Math.exp(-d * i / sr) * Math.min(1, (len * sr - i) / 300); } },
  // polvere: il fondo del disco, rumore largo che cambia colore con la velocità come tutto il resto
  dust(o, sr, lo, hi, g) { const r = this.rnd(61), x = new Float32Array(o.length); for (let i = 0; i < x.length; i++) x[i] = r(); let y = this.bq(this.bq(x, sr, 'hp', lo), sr, 'lp', hi), e = 0; for (let i = 0; i < y.length; i++) { if (!(i % 2048)) e = 0.6 + 0.4 * Math.abs(r()); y[i] *= e; } return this.mix(o, y, g); },
  // break per il giro lungo: un colpo ogni 0,36 s, rullante sul secondo e quarto, piatti in mezzo, uno stab lontano
  _brk(sr) {
    const B = 0.36, o = new Float32Array(Math.round(sr * B * 16)), st = this.rec('stab', sr);
    for (let k = 0; k < 16; k++) { this.hit(o, sr, k * B + 0.002, k % 2 ? 0.7 : 0.9, 0.24); if (k % 2) this.snare(o, sr, k * B, 0.3); this.hat(o, sr, (k + 0.5) * B, 0.3, 30); if (k % 3 === 1) this.hat(o, sr, (k + 0.75) * B, 0.2, 45); if (k % 4 !== 3) this.put(o, st, sr, k * B + 0.05, [1, 1.335, 1.122, 1][k % 4] * 0.9, 0.3, 5, B - 0.06); }
    return this.dust(o, sr, 900, 5200, 0.03);
  },
  // disco con basso lungo: per lo spinback. Una nota bassa tenuta, due linee sopra, pochi colpi
  _sub(sr) {
    const n = Math.round(sr * 4), o = new Float32Array(n), st = this.rec('stab', sr); let ph = 0; for (let i = 0; i < n; i++) { ph += 6.2832 * 41 / sr; o[i] = Math.tanh(1.9 * Math.sin(ph)) * 0.3; }
    for (let k = 0; k * 0.36 < 4; k++) { this.put(o, st, sr, k * 0.36, [2, 1.5, 1.335, 1.782][k % 4], 0.45, 3.5, 0.34); this.hat(o, sr, k * 0.18 + 0.09, 0.4, 24); } for (const t of [0.69, 0.92, 2.02, 3.1]) this.hit(o, sr, t, 1, 0.22); for (const t of [1.3, 1.62]) this.snare(o, sr, t, 0.4);
    return this.dust(o, sr, 700, 6000, 0.05);
  },
  // disco pieno (fiati, piatti, casse a coppie): per il rewind
  _cut(sr) {
    const B = 0.34, o = new Float32Array(Math.round(sr * B * 20)), st = this.rec('stab', sr);
    for (let k = 0; k < 20; k++) { this.hit(o, sr, k * B, 0.62, 0.17, 0.7); if (k === 7 || k === 8 || k === 14) this.hit(o, sr, k * B - 0.1, 0.55, 0.09, 0.7); if (k % 4 === 2) this.snare(o, sr, k * B + 0.05, 0.4); this.put(o, st, sr, k * B + 0.03, [1.19, 1.19, 1.335, 1, 0.89][k % 5] * 1.3, 0.34, 1.2, B - 0.04); this.put(o, st, sr, k * B + 0.03, [1.5, 1.5, 1.68, 1.26, 1.12][k % 5] * 1.3, 0.26, 1.2, B - 0.04); this.hat(o, sr, k * B + B / 2, 0.34, 18); }
    const q = this.bq(o, sr, 'hp', 95); return this.dust(q, sr, 800, 4600, 0.15);
  },
  // ---- i gesti: pezzi [inizio, durata, disco, punto, [velocità…], volume] in beat; le velocità si uniscono in una curva. Il segno è il verso della mano
  G: {
    // il disco tirato indietro che perde forza: v scende di e^-2 al secondo
    spinback: [[0, 1.92, 'sub', 2.17, [-0.5, -3, -2.5, -2.05, -1.7, -1.4, -1.15, -0.95, -0.72, -0.3], [0.9, 1, 1, 1, 1, 1, 0.95, 0.8, 0.55, 0]]],
    // giro lungo: i colpi al contrario partono a 70 ms l'uno dall'altro e arrivano a quasi mezzo secondo
    longspin: [[0, 5.9, 'brk', 5.72, [-4.2, -5.1, -4.5, -3.6, -2.9, -2.3, -1.8, -1.4, -1.15, -0.95, -0.82, -0.76], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.9]]],
    // avanti e indietro sulla cassa, quattro volte: il colpo, la mano si ferma, il colpo torna al contrario
    baby: [0, 0.5, 1, 1.5].flatMap((t) => [[t, 0.17, 'kick', 0, [1.7, 1.5, 0.8, 0.12]], [t + 0.17, 0.05, 'kick', 0.13, [0.12, 0.05]], [t + 0.22, 0.11, 'kick', 0.135, [-0.5, -1.4, -2.1]]]),
    // il disco riportato indietro a mano: un colpo di polso, poi tirate sempre più lente e la nota che cade
    rewind: [[0, 2.92, 'cut', 3.3, [-0.3, -1.3, -2.3, -2.5, -2.35, -2.2, -2.05, -1.9, -1.72, -1.55, -1.38, -1.22, -1.08, -0.98, -0.9, -0.8, -0.66, -0.5], [0.3, 0.8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.85, 0.55, 0.35, 0]]]
  },
  curve(P, x) { if (P.length === 1) return P[0]; const u = Math.min(0.99999, Math.max(0, x)) * (P.length - 1), i = Math.floor(u), t = u - i, a = P[i], b = P[i + 1], p = P[i - 1] ?? a, n = P[i + 2] ?? b; return a + 0.5 * t * (b - p + t * (2 * p - 5 * a + 4 * b - n + t * (3 * (a - b) + n - p))); },
  // lettura del disco alla velocità v: sinc con taglio che scende quando si corre, così non fischia
  TAB: null, Z: 8, R: 256,
  tab() { if (this.TAB) return this.TAB; const n = this.Z * this.R, T = new Float32Array(n + 2); for (let i = 0; i <= n; i++) { const x = i / this.R, w = 0.5 + 0.5 * Math.cos(Math.PI * i / n); T[i] = (x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1) * w; } return this.TAB = T; },
  read(s, p, v) { const T = this.tab(), c = Math.min(1, 0.94 / Math.max(0.94, Math.abs(v))), W = this.Z / c, a = Math.ceil(p - W), b = Math.floor(p + W), k = c * this.R; let y = 0; for (let j = Math.max(0, a); j <= b && j < s.length; j++) { const q = Math.abs(p - j) * k, i = q | 0; y += s[j] * (T[i] + (T[i + 1] - T[i]) * (q - i)); } return y * c; },
  // tempo della mano: i gesti stanno bene fra 85 e 130 colpi al minuto; fuori si raddoppia o si dimezza il passo
  hand(beat) { let u = beat; while (u > 0.78) u /= 2; while (u < 0.39) u *= 2; return u; },
  // il gesto id a tempo: u = secondi per beat di mano. tune = semitoni per intonare stab e break al brano. Un canale
  make(id, sr, u, tune = 0) {
    const G = this.G[id], len = this.ALL.find((x) => x[0] === id)[2], n = Math.round(len * u * sr), o = new Float32Array(n), F = 1 / (0.0016 * sr), key = 2 ** (tune / 12), nat = 0.56; // 0,56 s = beat delle misure: se la mano è più lenta il pezzo dura di più, la velocità no
    for (const [t, d, rk, at, V, E] of G) {
      const s = this.rec(rk, sr), i0 = Math.round(t * u * sr), m = Math.round(d * u * sr), kk = rk !== 'kick' ? key : 1; let p = at * sr, g = 0; const edge = Math.round(0.003 * sr), fit = rk === 'kick' ? nat / u : 1;
      for (let i = 0; i < m + edge && i0 + i < n; i++) {
        const x = Math.min(1, i / m), v = this.curve(V, x) * kk * fit, w = E ? Math.max(0, this.curve(E, x)) : 1;
        g += ((i < m ? 1 : 0) - g) * F; const a = Math.min(1, Math.abs(v) * 2.2) ** 0.8; // puntina lenta = suono più piano, come sul vinile
        o[i0 + i] += this.read(s, p, v) * g * w * a; p += v; if (p < 0) p += s.length; else if (p >= s.length) p -= s.length;
      }
    }
    let m = 1e-6; for (const x of o) m = Math.max(m, Math.abs(x)); for (let i = 0; i < n; i++) o[i] *= 0.85 / m; return o;
  },

  // ---------- dentro l'Automix ----------
  is(id) { return this.ALL.some((q) => q[0] === id); },
  // col socio suona il backspin: una versione più vecchia dell'app questi non li conosce e scarterebbe tutto il passaggio
  twin(id) { return this.is(id) ? 'backspin' : Lab.twin(id); },
  // quanti beat (da u secondi) dura lo scratch in un passaggio da L beat: mai più di metà. Il giro di mano resta naturale a ogni BPM
  span(id, L, u) { const q = this.ALL.find((z) => z[0] === id), one = q[2] * this.hand(u) / u, n = Math.max(1, Math.min(q[3], Math.floor(L / 2 / one + 1e-6))), b = Math.min(one, L / 2); return { b, n, k: b * n, hand: b * u / q[2] }; },
  // il disco si intona al brano che entra: il nostro è in fa diesis
  tune(I) { const k = I.a && I.a.key; return k && k.pc != null ? ((k.pc - 6 + 18) % 12) - 6 : 0; },
  // il conto (mezzo secondo la prima volta, poi un ventesimo) si fa in un processo a parte: la pagina intanto suona e disegna
  _c: new Map(), _w: null, _n: 0, _on: new Map(),
  worker() {
    if (this._w !== null) return this._w;
    try {
      const src = Object.entries(this).filter(([k]) => !/^(_c|_w|_n|_on|recs|TAB)$/.test(k)).map(([k, v]) => (typeof v === 'function' ? v.toString() : `${k}: ${JSON.stringify(v)}`)).join(',\n');
      const url = URL.createObjectURL(new Blob([`const V = { recs: {}, TAB: null, ${src} }; onmessage = (e) => { const r = V.make(...e.data.a); postMessage({ n: e.data.n, r }, [r.buffer]); };`], { type: 'text/javascript' })), w = new Worker(url);
      const all = (r) => { for (const [n, f] of this._on) { this._on.delete(n); f(r); } };
      w.onmessage = (e) => { const f = this._on.get(e.data.n); this._on.delete(e.data.n); if (f) f(e.data.r); }; w.onerror = (e) => { e.preventDefault(); this._w = false; URL.revokeObjectURL(url); all(null); }; this._w = w;
    } catch (e) { this._w = false; }
    return this._w;
  },
  render(id, hand, tune) {
    const a = [id, ctx.sampleRate, +hand.toFixed(4), tune], k = a.join(); let p = this._c.get(k); if (p) return p;
    const w = this.worker(); p = (w ? new Promise((ok) => { const n = ++this._n; this._on.set(n, ok); w.postMessage({ n, a }); }) : Promise.resolve(null)).then((r) => r || this.make(...a));
    this._c.set(k, p); if (this._c.size > 8) this._c.delete(this._c.keys().next().value); return p;
  },
  // appena si sa che tocca a uno scratch, il suo suono si prepara: allo switch è già pronto
  warm(p, I) { if (p && this.is(p.style) && I.a) this.render(p.style, this.span(p.style, p.L, I.a.beatLen).hand, this.tune(I)); return p; },
  // il vecchio suona pieno, coi suoi bassi, fino al primo colpo di mano; lì il fader lo chiude e resta il disco, da solo, sopra il nuovo. Sul drop è già finito.
  // Il disco entra dopo i filtri del deck: niente eco, niente fasce divise, niente bassi tolti. È così che non suona sporco
  exit(x, id) {
    const { O, I, p, tB, L, u, co, lin } = x; if (O.remote || !O.buffer) return; const S = this.span(id, L, u), k0 = L - S.k, t0 = tB(k0), g = ctx.createGain();
    if (!p.far) lin(co.gate.gain, 1, t0 - 0.006, 0, t0 + 0.001);
    g.gain.value = 1; g.connect(co.fxIn); Automix.bits.push({ s: null, g }); // annullando lo switch si chiude g: il suono può arrivare anche dopo
    const lv = Automix.heard(O, p.m - 16, p.m, false, true) * co.input.gain.value;
    x.vinyl = this.render(id, S.hand, this.tune(I)).then((r) => {
      let e = 0, n = 0; for (const v of r) if (Math.abs(v) > 0.02) { e += v * v; n++; } const vol = clamp(this.LOUD * lv / (Math.sqrt(e / (n || 1)) || 1), 0.25, 1.05), b = ctx.createBuffer(2, r.length, ctx.sampleRate); b.copyToChannel(r, 0); b.copyToChannel(r, 1);
      for (let i = 0; i < S.n; i++) {
        const t = tB(k0 + i * S.b), s = ctx.createBufferSource(), v = ctx.createGain(), late = Math.max(0, ctx.currentTime + 0.01 - t); if (late > b.duration - 0.05) continue;
        v.gain.value = vol; s.buffer = b; s.connect(v); v.connect(g); s.start(t + late, late); if (i === S.n - 1) s.onended = () => g.disconnect();
      }
    });
  },
  LOUD: 1
};
if (typeof module !== 'undefined') module.exports = Vinyl;
