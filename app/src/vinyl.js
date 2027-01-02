// ======================= Vinyl: gli scratch da disco vero =======================
// Dischi e gesti nostri, calcolati qui: nessun suono registrato da altri. Un disco (cassa, break, basso, fiati) viene letto dalla puntina alla velocità
// della mano, e il fader taglia. Velocità e tempi vengono dalle misure sul video mandato da Vega (2/1/2027). I primi quattro li ha approvati lui; Release,
// Drag e Transformer, bocciati la prima volta, sono stati rifatti quella notte: il disco era rumore, nel video sono tante note vicine che scivolano.
// Dal 2/1/2027 Transformer e Baby non usano più un disco nostro: la mano scratcha il brano che esce (RIDE). Il disco nostro resta di riserva.
// Per toglierne uno: la sua riga in ALL, in FX (app.js) e nei gruppi POOLS.
const Vinyl = {
  // id, nome, beat di mano, volte
  ALL: [['spinback', 'Spinback', 2, 1], ['longspin', 'Long backspin', 6, 1], ['baby', 'Baby scratch', 2, 2], ['rewind', 'Rewind', 3, 1],
    ['release', 'Release', 1, 2], ['drag', 'Drag', 1, 2], ['transformer', 'Transformer', 8, 1]],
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
  // valore di una linea spezzata [[tempo, valore]…]
  env(P, t) { if (t <= P[0][0]) return P[0][1]; for (let i = 1; i < P.length; i++) if (t < P[i][0]) { const u = (t - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * u; } return P[P.length - 1][1]; },
  // somma a o una nota che scivola: f = altezza nel tempo, g = forza nel tempo (ricalcolate ogni 32 campioni)
  note(o, sr, ph, f, g) { let a = g(0); for (let i = 0; i < o.length; i += 32) { const t = i / sr, d = 6.2832 * f(t) / sr, b = g(t + 32 / sr), s = (b - a) / 32; if (a > 1e-4 || b > 1e-4) for (let j = 0, e = Math.min(32, o.length - i); j < e; j++) { ph += d; a += s; o[i + j] += a * Math.sin(ph); } else ph += d * 32; a = b; } },
  noise(n, r) { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = r(); return x; },
  // coro: il suono classico da scratch. Ottantacinque note vicine che scivolano ognuna per conto suo: all'attacco salgono insieme, poi si aprono verso il basso,
  // un corpo a 250-350 Hz arriva dopo 0,3 s. Saturato e richiuso fra 500 e 1600 Hz
  _ah(sr) {
    const n = Math.round(sr * 1.5), o = new Float32Array(n), r = this.rnd(11), U = () => (r() + 1) / 2, E = this.env;
    const drift = (d, w) => { const a = U() * 6.28, b = U() * 6.28, w2 = w * (1.7 + U()); return (t) => 1 + d * (Math.sin(w * t + a) + 0.6 * Math.sin(w2 * t + b)); }, am = (w) => { const a = U() * 6.28; return (t) => 0.62 + 0.38 * Math.sin(w * t + a); };
    for (let k = 0; k < 16; k++) { const f = 690 * (1150 / 690) ** ((k + U() * 0.8) / 16), d = drift(0.03, 14 + 12 * U()), m = am(14 + 20 * U()), x = U(), up = [[0, 1], [0.13, 1.38 - 0.12 * x], [0.17, 1.3 - 0.2 * x], [0.26, 1.02 - 0.25 * x], [0.5, 0.95 - 0.2 * x]], lv = [[0, 1], [0.14, 1.1], [0.3, 0.75], [0.6, 0.45]]; this.note(o, sr, U() * 6.28, (t) => f * d(t) * E(up, t), (t) => m(t) * E(lv, t)); }
    for (let k = 0; k < 60; k++) { const f = 490 * (1540 / 490) ** ((k + U()) / 60), d = drift(0.046, 9 + 14 * U()), m = am(12 + 28 * U()), on = Math.max(f > 1050 ? -0.02 : 0.05, (760 - f) / 260 * 0.24 + 0.05 + 0.05 * U()), hi = [[0, 1.15], [0.15, 1.1], [0.3, 0.72]], c = f < 640 ? 0.5 : f > 1300 ? 1.2 : 1; this.note(o, sr, U() * 6.28, (t) => f * d(t), (t) => m(t) * c * (f > 1250 ? E(hi, t) : 0.72) * Math.min(1, Math.max(0, (t - on) / 0.06))); }
    for (let k = 0; k < 9; k++) { const f = 245 + 110 * (k + U() * 0.6) / 9, d = drift(0.03, 12), m = am(20); this.note(o, sr, U() * 6.28, (t) => f * d(t), (t) => m(t) * 0.62 * Math.min(1, Math.max(0, (t - 0.27) / 0.1))); }
    const m = 1 / this.rms(o); for (let i = 0; i < n; i++) o[i] = Math.tanh(1.25 * o[i] * m); const y = this.steep(this.steep(o, sr, 'lp', 1680, 4), sr, 'hp', 225, 2);
    this.mix(y, this.steep(this.steep(this.noise(n, r), sr, 'hp', 1500, 1), sr, 'lp', 4200, 2), 0.16 * this.rms(y)); const g = 0.3 / this.rms(y); for (let i = 0; i < n; i++) y[i] *= g * Math.min(1, i / (0.004 * sr)); return y;
  },
  // corno: una nota tenuta (184,6 Hz) che cambia colore. Prima squilla la quarta armonica, dopo 0,2 s si chiude sulla terza e poi sulla seconda. Forze in dB, misurate
  _horn(sr) {
    const n = Math.round(sr * 1.4), o = new Float32Array(n), r = this.rnd(5), E = this.env, H = { 1: [[0, -24], [0.27, -22], [0.4, -26], [0.75, -26], [0.95, -22]], 2: [[0, -19], [0.13, -15], [0.2, -7], [0.27, 0], [0.6, 1], [0.75, -6], [0.95, -16]], 3: [[0, -7], [0.15, -5], [0.2, 0], [0.25, -4], [0.33, -20], [0.5, -20], [0.75, -8]], 4: [[0, 0], [0.19, 0], [0.21, -20], [0.5, -24], [0.75, -7], [0.9, -10]], 5: [[0, -17], [0.2, -19], [0.5, -23], [1, -22]], 6: [[0, -7], [0.19, -8], [0.22, -28], [0.38, -9], [0.6, -8], [0.8, -16]], 7: [[0, -30], [0.14, -28], [0.17, -15], [0.2, -15], [0.22, -30]], 8: [[0, -32], [0.4, -24], [1, -34]], 9: [[0, -20], [0.2, -19], [0.45, -21], [1, -24]], 10: [[0, -20], [0.2, -20], [1, -24]], 13: [[0, -20], [1, -22]], 14: [[0, -22], [1, -20]], 17: [[0, -23], [1, -22]], 19: [[0, -25]] };
    for (const k in H) for (const c of [-1, 0, 1]) { const w = (3 + 2 * r()) * 6, a = c ? 0.45 : 0.7; this.note(o, sr, r() * 3, (t) => 184.6 * k * (1 + c * 0.0035 + 0.0015 * Math.sin(w * t)), (t) => a * 10 ** (E(H[k], t) / 20)); }
    const m = 1 / this.rms(o); for (let i = 0; i < n; i++) o[i] *= m; this.mix(o, this.steep(this.bq(this.noise(n, r), sr, 'hp', 1300), sr, 'lp', 3600, 1), 0.2); const g = 0.28 / this.rms(o); for (let i = 0; i < n; i++) o[i] *= g * Math.min(1, i / (0.003 * sr)); return o;
  },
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
    // una lasciata sola: la mano lascia il disco e il fader chiude netto
    release: [[0, 0.97, 'ah', 0, [1, 1, 1, 1]]],
    // la nota trascinata: ferma, su di otto semitoni, giù sotto la nota di partenza
    drag: [[0, 0.99, 'horn', 0, [0.85, 1, 1, 1, 1.02, 1.25, 1.58, 1.62, 1.35, 1.02, 0.9, 0.84]]],
    // il fader apre e chiude mentre la mano cambia passo; poi due lasciate lunghe con una tirata in mezzo e quattro colpi corti
    transformer: [[0, 0.06, 'ah', 0.05, [3, 2.9]], [0.25, 0.12, 'ah', 0.05, [2.3, 2.05]], [0.5, 0.12, 'ah', 0.1, [2.1, 2, 1.95]], [0.75, 0.18, 'ah', 0.1, [1.7, 0.55, 1.75]], [1, 0.13, 'ah', 0.05, [1.95, 1.9, 1.4]], [1.25, 0.12, 'ah', 0.1, [1.75, 1.95, 1.6]], [1.5, 0.14, 'ah', 0.1, [1.7, 1.75, 1.2]], [1.75, 0.15, 'ah', 0.06, [1.2, 1.8, 1.45]], [2, 0.1, 'ah', 0.1, [1.3, 1.6]], [2.2, 0.19, 'ah', 0.1, [1.4, 0.8, 0.25, 0.9, 1.3]], [2.5, 0.1, 'ah', 0.1, [1.8, 1.65]], [2.75, 0.4, 'ah', 0.02, [1, 1.12, 1.05, 0.95]], [3.25, 0.4, 'ah', 0.3, [-1, -0.92, -0.95, -1.35]], [3.75, 0.13, 'ah', 0.1, [1.55, 1.8, 1.5]],
      [4, 0.97, 'ah', 0, [1, 1, 0.98, 0.95]], [5, 0.95, 'ah', 0.85, [-0.25, -0.5, -0.62, -0.75, -1.05, -1.9], 'wob'], [6, 0.9, 'ah', 0, [1, 1, 0.98, 0.95]], [7, 0.13, 'ah', 0.42, [1.05, 1.05]], [7.25, 0.13, 'ah', 0.12, [1.1, 1.05]], [7.5, 0.15, 'ah', 0.05, [1.7, 2, 1.75]], [7.75, 0.2, 'ah', 0, [1, 1]]],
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
      const s = this.rec(rk, sr), i0 = Math.round(t * u * sr), m = Math.round(d * u * sr), kk = rk !== 'kick' && rk !== 'ah' ? key : 1; let p = at * sr, g = 0; const edge = Math.round(0.003 * sr), fit = rk === 'kick' ? Math.max(0.72, Math.min(1.5, nat / u)) : 1;
      for (let i = 0; i < m + edge && i0 + i < n; i++) {
        const x = Math.min(1, i / m), v = this.curve(V, x) * kk * fit, w = E === 'wob' ? 0.55 + 0.45 * Math.sin(x * 75) * (1 - 0.6 * x) : E ? Math.max(0, this.curve(E, x)) : 1;
        g += ((i < m ? 1 : 0) - g) * F; const a = Math.min(1, Math.abs(v) * 2.2) ** 0.8; // puntina lenta = suono più piano, come sul vinile
        o[i0 + i] += this.read(s, p, v) * g * w * a; p += v; if (p < 0) p += s.length; else if (p >= s.length) p -= s.length;
      }
    }
    let m = 1e-6; for (const x of o) m = Math.max(m, Math.abs(x)); for (let i = 0; i < n; i++) o[i] *= 0.85 / m; return o;
  },

  // ---- la mano sul brano vero (Vega, 2/1/2027: "come se scratchassi tu il brano che sta andando"). Qui il disco non è nostro: è il brano che esce, nel punto
  // in cui la puntina si trova, letto dallo stesso motore del piatto a mano (MMScratch in hands.js). hand = dove sta la mano: [beat, punto], in beat di brano
  // dal punto di presa; fader = [da, a] in beat, quando è aperto. Senza fader resta aperto
  RIDE: {
    // spinta e tirata larghe col fader che apre e chiude a quarti, poi a terzine; mezze spinte, quattro colpi stretti, e una lasciata aperta fino al drop
    transformer: {
      hand: [[0, 0], [1, 1], [2, 0], [3, 1.1], [4, 0], [4.5, 0.7], [5, 0], [5.5, 0.7], [6, 0], [6.25, 0.32], [6.5, 0], [6.75, 0.32], [7, 0], [8, 1.05]],
      fader: [...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k / 4, k / 4 + 0.15]), ...[0, 1, 2, 3, 4, 5].map((k) => [2 + k / 3, 2 + k / 3 + 0.2]), ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => [4 + k / 4, 4 + k / 4 + 0.15]), [6, 7], [7, 7.97]]
    },
    // solo la mano, niente fader: due giri larghi e due stretti
    baby: { hand: [[0, 0], [0.5, 0.62], [1, 0], [1.25, 0.34], [1.5, 0], [1.75, 0.34], [2, 0]], fader: [[0, 1.985]] }
  },
  // punto della mano al beat b: fra una svolta e l'altra accelera, corre e frena, come un polso
  at(H, b) { let i = 1; while (i < H.length - 1 && b >= H[i][0]) i++; const [a, p] = H[i - 1], [z, q] = H[i], x = Math.min(1, Math.max(0, (b - a) / (z - a))), r = 0.28, k = 1 / (1 - r); return p + (q - p) * (x < r ? k * x * x / (2 * r) : x > 1 - r ? 1 - k * (1 - x) ** 2 / (2 * r) : k * (x - r / 2)); },
  // n avanti e indietro uguali, uno a beat di mano
  back(n) { const hand = [[0, 0]]; for (let i = 0; i < n; i++) hand.push([i + 0.5, 0.7], [i + 1, 0]); return { hand, fader: [[0, n - 0.03]] }; },
  // rig = il motore del piatto (vedi worker). G = gesto, len = quanti beat di mano, u = quanto dura un beat. ch = pezzo del brano, pos = punto di presa dentro al pezzo (s), rate = quanto correva il brano. Due canali
  ride(rig, G, len, sr, u, ch, pos, rate) {
    const n = Math.round(len * u * sr), out = [new Float32Array(n), new Float32Array(n)], F = 1 / (0.0012 * sr), m = rig.make(sr), LAG = 0.014, send = (d) => m.port.onmessage({ data: d });
    rig.frame(0); send({ k: 'start', when: 0, pos, rate, win: { s0: 0, ch } }); let g = 1, k = 0;
    for (let f = 0; f < n; f += 128) {
      rig.frame(f); send({ k: 'to', pos: pos + this.at(G.hand, (f / sr + LAG) / u) * u * rate }); const o = [new Float32Array(128), new Float32Array(128)]; m.process(null, [o]);
      for (let i = 0; i < 128 && f + i < n; i++) { const b = (f + i) / sr / u; while (k < G.fader.length - 1 && b >= G.fader[k + 1][0]) k++; g += ((b >= G.fader[k][0] && b < G.fader[k][1] ? 1 : 0) - g) * F; out[0][f + i] = o[0][i] * g; out[1][f + i] = o[1][i] * g; }
    }
    return out;
  },
  // dove la mano prende il brano: il beat sotto la puntina; se lì c'è quasi silenzio, il più pieno dei quattro prima
  grab(B, pos, beat) {
    const sr = B.sampleRate, d = B.getChannelData(0), E = (q) => { const a = Math.max(0, Math.floor(q * sr)), z = Math.min(d.length, Math.floor((q + beat) * sr)); let e = 0, n = 0; for (let i = a; i < z; i += 4) { e += d[i] * d[i]; n++; } return n ? Math.sqrt(e / n) : 0; };
    const c = [0, 1, 2, 3, 4].map((k) => pos - k * beat).filter((q) => q >= 0).map((q) => [q, E(q)]), top = Math.max(...c.map((x) => x[1])); return c.length ? (c[0][1] >= 0.5 * top ? c[0] : c.find((x) => x[1] === top))[0] : Math.max(0, pos);
  },
  // il gesto sul brano si conta nel processo a parte. Se il processo non parte si suona il disco nostro
  song(B, pos, G, len, u, rate = 1) {
    const w = this.worker(); if (!w) return Promise.resolve(null);
    const sr = B.sampleRate, s0 = Math.max(0, Math.floor((pos - 1.5) * sr)), s1 = Math.min(B.length, Math.ceil((pos + 3) * sr)), ch = [0, 1].map((c) => B.getChannelData(Math.min(c, B.numberOfChannels - 1)).slice(s0, s1));
    return new Promise((ok) => { const n = ++this._n; this._on.set(n, ok); w.postMessage({ n, ride: [G, len, sr, u, ch, pos - s0 / sr, rate] }, ch.map((x) => x.buffer)); });
  },
  // forza di un suono dove non tace, e il suo picco
  force(r) { let e = 0, n = 0, pk = 1e-6; for (const c of r) for (const v of c) { const a = Math.abs(v); if (a > 0.02) { e += v * v; n++; } if (a > pk) pk = a; } return { rms: Math.sqrt(e / (n || 1)) || 1e-9, pk }; },
  // il brano sotto la mano tiene il suo volume, alzato o abbassato di poco per stare vicino a com'era prima (lv)
  level(r, lv, k = 1) { const f = this.force(r); return Math.min(clamp(1.1 * lv / f.rms, 0.45 * k, 1.5 * k), 1 / f.pk); },
  buf(c, r, sr) { const b = c.createBuffer(2, r[0].length, sr); b.copyToChannel(r[0], 0); b.copyToChannel(r[1] || r[0], 1); return b; },

  // ---------- dentro l'Automix ----------
  is(id) { return this.ALL.some((q) => q[0] === id); },
  // col socio suona il backspin: una versione più vecchia dell'app questi non li conosce e scarterebbe tutto il passaggio
  twin(id) { return this.is(id) ? 'backspin' : Lab.twin(id); },
  // quanti beat (da u secondi) dura lo scratch in un passaggio da L beat: mai più di metà. Il giro di mano resta naturale a ogni BPM
  span(id, L, u) { const q = this.ALL.find((z) => z[0] === id), one = q[2] * this.hand(u) / u; if (q[2] === 8 && one > L / 2) return { b: L / 2, n: 1, k: L / 2, hand: this.hand(u), off: (one - L / 2) * u }; /* lungo: se non ci sta se ne fa solo la fine */ const n = Math.max(1, Math.min(q[3], Math.floor(L / 2 / one + 1e-6))), b = Math.min(one, L / 2); return { b, n, k: b * n, hand: b * u / q[2], off: 0 }; },
  // il disco si intona al brano che entra: il nostro è in fa diesis
  tune(I) { const k = I.a && I.a.key; return k && k.pc != null ? ((k.pc - 6 + 18) % 12) - 6 : 0; },
  // il conto (mezzo secondo la prima volta, poi un ventesimo) si fa in un processo a parte: la pagina intanto suona e disegna
  _c: new Map(), _w: null, _n: 0, _on: new Map(),
  worker() {
    if (this._w !== null) return this._w;
    try {
      const src = Object.entries(this).filter(([k]) => !/^(_c|_w|_n|_on|recs|TAB|last)$/.test(k)).map(([k, v]) => (typeof v === 'function' ? v.toString() : `${k}: ${JSON.stringify(v)}`)).join(',\n');
      const url = URL.createObjectURL(new Blob([`let sampleRate = 44100, currentFrame = 0; const PR = {}; class AudioWorkletProcessor { constructor() { this.port = { postMessage() { } }; } } const registerProcessor = (k, c) => { PR[k] = c; };
${SCRATCH_SRC}
const V = { recs: {}, TAB: null, ${src} }, rig = { make(sr) { sampleRate = sr; return new PR['mm-scratch'](); }, frame(f) { currentFrame = f; } };
onmessage = (e) => { if (e.data.ride) { const r = V.ride(rig, ...e.data.ride); return postMessage({ n: e.data.n, r }, r.map((x) => x.buffer)); } const r = V.make(...e.data.a); postMessage({ n: e.data.n, r }, [r.buffer]); };`], { type: 'text/javascript' })), w = new Worker(url);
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
  // n avanti e indietro della mano, lunghi sec secondi, sul brano nel punto pos: lo Scratch di serie, quello di Effect Lab e quello della Soul
  strokes(co, buf, pos, t, sec, n, vol = 1) {
    if (n < 1) return; const sr = buf.sampleRate, d = buf.getChannelData(0), z = Math.min(d.length, Math.floor(pos * sr)), a = Math.max(0, z - 2 * sr), g = ctx.createGain(); let e = 0, m = 0; for (let i = a; i < z; i += 3) { e += d[i] * d[i]; m++; }
    g.connect(co.fxIn); if (Automix.bits) Automix.bits.push({ s: null, g }); // dopo i filtri del deck, come gli altri; annullando si chiude g
    return this.song(buf, this.grab(buf, pos, sec * n), this.back(n), n, sec).then((q) => {
      const r = q || [this.make('baby', sr, sec * 2, 0).slice(0, Math.round(sec * sr))], v = this.level(r, vol * Math.sqrt(e / (m || 1)), co.input.gain.value), b = this.buf(ctx, r, sr); this.last = { id: 'strokes', song: !!q, vol: v };
      for (let i = 0; i < (q ? 1 : n); i++) { const s = ctx.createBufferSource(), h = ctx.createGain(), w = t + i * sec, late = Math.max(0, ctx.currentTime + 0.005 - w); if (late > b.duration - 0.03) continue; h.gain.value = v; if (late) { h.gain.setValueAtTime(0, w + late); h.gain.linearRampToValueAtTime(v, w + late + 0.003); } s.buffer = b; s.connect(h); h.connect(g); s.start(w + late, late); if (i === (q ? 0 : n - 1)) s.onended = () => g.disconnect(); }
    });
  },
  // appena si sa che tocca a uno scratch, il suo suono si prepara: allo switch è già pronto
  warm(p, I) { if (p) this.worker(); if (p && this.is(p.style) && !this.RIDE[p.style] && I.a) this.render(p.style, this.span(p.style, p.L, I.a.beatLen / (p.rI || 1)).hand, this.tune(I)); return p; },
  // il vecchio suona pieno, coi suoi bassi, fino al primo colpo di mano; lì il fader lo chiude e resta il disco, da solo, sopra il nuovo. Sul drop è già finito.
  // Il disco entra dopo i filtri del deck: niente eco, niente fasce divise, niente bassi tolti. È così che non suona sporco
  exit(x, id) {
    const { O, I, p, tB, L, u, co, lin } = x; if (O.remote || !O.buffer) return; const S = this.span(id, L, u), k0 = L - S.k, t0 = tB(k0), g = ctx.createGain();
    if (!p.far) lin(co.gate.gain, 1, t0 - 0.006, 0, t0 + 0.001);
    g.gain.value = 1; g.connect(co.fxIn); Automix.bits.push({ s: null, g }); // annullando lo switch si chiude g: il suono può arrivare anche dopo
    const lv = Automix.heard(O, p.m - 16, p.m, false, true) * co.input.gain.value, old = () => this.render(id, S.hand, this.tune(I)), G = this.RIDE[id], bl = O.a.beatLen, len = this.ALL.find((q) => q[0] === id)[2];
    x.vinyl = (G ? this.song(O.buffer, this.grab(O.buffer, O.posOfBeat(Math.round(p.far ? p.m - 4 : O.beatOf(O.posAt(t0)))), bl), G, len, S.hand, O.rate) : old()).then(async (q) => {
      const song = !!(G && q), r = song ? q : [q || await old()], f = this.force(r), vol = song ? this.level(r, lv, co.input.gain.value) : clamp((this.LOUD[id] || 1) * lv / f.rms, 0.15, 1.05), b = this.buf(ctx, r, song ? O.buffer.sampleRate : ctx.sampleRate); this.last = { id, song, vol };
      for (let i = 0; i < S.n; i++) {
        const t = tB(k0 + i * S.b), s = ctx.createBufferSource(), v = ctx.createGain(), late = Math.max(0, ctx.currentTime + 0.01 - t); if (late > b.duration - S.off - 0.05) continue;
        v.gain.value = vol; s.buffer = b; s.connect(v); v.connect(g); s.start(t + late, S.off + late); if (S.off) { v.gain.setValueAtTime(0, t + late); v.gain.linearRampToValueAtTime(vol, t + late + 0.003); } if (i === S.n - 1) s.onended = () => g.disconnect();
      }
    });
  },
  // questi stanno tutti dove l'orecchio sente di più: a pari energia sembrerebbero molto più forti dei brani
  LOUD: { release: 0.6, drag: 0.5, transformer: 0.6 } // il Transformer solo se il brano vero non si può usare
};
if (typeof module !== 'undefined') module.exports = Vinyl;
