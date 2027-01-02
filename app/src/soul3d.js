// ======================= Automix Soul aperta: l'anima in 3D, da girare e in cui entrare =======================
// Lo stesso cervello di soul.js (stesse zone, stessi colori, stessa scheda) con dentro quello che da lontano si intuisce soltanto: da ogni zona partono
// i filamenti verso la corteccia, da lì un nodo per ogni tipo di switch e da quello uno per ogni situazione (genere e BPM). Sotto, la spina con le vertebre
// e le costole lunghe come un'onda audio. La camera la muove solo chi guarda: trascina = gira, rotella, pad o due dita = entra dove punta, tasto destro = sposta.
// Punti e linee li disegna la scheda video (WebGL); dove manca si disegna lo stesso corpo, più rado, su un canvas normale.
const Soul3 = {
  WAVE: [4300, 3700], // quanto dura spegnersi, accendersi
  FOV: 3.17, MIN: 0.3, N: 16, // FOV = 1/tan(17,5°); N: numeri per vertice (x y z, r g b, u = posto lungo il filamento, fase, zona, forza, livello, misura, centro del ciuffo x y z, struttura)
  spine: (w) => [0.36 + 0.15 * Math.sin(w * 4.4) - 0.06 * w, 0.5 + 2.35 * w, 0],
  // il corpo è fatto di tredici pezzi: le sei zone del cervello, le sei parti della spina e quello che le tiene insieme. Ogni pezzo ha linee L e punti D e
  // si rifà da solo (part), con i suoi numeri a caso: cambiando un Nodo il resto non si muove. I nodi ricevono la loro posizione p.
  // hubs: [{ z: parte, n: 0…1, kids: [{ n, kids: [{ n }] }] }]
  CORE: [0.33, 0.36, 0], WH: [226, 232, 255], CUT: [0, 0.25, 0.41, 0.57, 0.73, 0.885, 1.01],
  // la corrente in cui sta immersa: ogni punto del corpo si sposta piano, e quelli vicini insieme. Gli stessi conti li fa la scheda video (VS): da qui le etichette
  // sanno dov'è il loro nodo. T = tempo, k = quanto è viva (0 = ferma)
  flow([x, y, z], T, k) { const A = 0.026 * k, s = clamp(y - 0.3, 0, 2.6) * k; return [x + A * (Math.sin(y * 2.3 + T * 0.9) + 0.6 * Math.sin(z * 3.1 - T * 0.7 + y)) + s * 0.02 * Math.sin(T * 0.6 - y * 1.5), y + A * 0.8 * Math.sin(x * 2.7 + T * 0.8 + z * 1.9), z + A * (Math.sin(x * 2.1 - T * 0.75) + 0.6 * Math.sin(y * 2.9 + T * 1.05)) + s * 0.024 * Math.sin(T * 0.47 - y * 1.2)]; },
  body(P, hubs) { return [...hubs.map((h) => this.part(P, h)), this.rest(P)]; },
  // dentro il cervello? serve a non far uscire orbite, nastri e nebulose dalla corteccia
  within: (p) => (p[0] / 1.02) ** 2 + (p[1] / (p[1] < 0 ? 0.8 : 0.62)) ** 2 + (p[2] / 0.74) ** 2 < 1,
  tools(seed) {
    let C = [0, 0, 0], K = 0; const L = [], D = [], rnd = Look.rng(seed), WH = this.WH, mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
    const v = (T, p, c, a, u, ph, z, lv, s) => T.push(p[0], p[1], p[2], c[0] / 255, c[1] / 255, c[2] / 255, u, ph, z, a, lv, s, C[0], C[1], C[2], K), dot = (p, c, a, s, z = -1, lv = 0, ph = rnd(), u = 1) => v(D, p, c, a, u, ph, z, lv, s), line = (a, b, c, al, z, lv, u0 = 0, u1 = 1, ph = rnd()) => { v(L, a, c, al, u0, ph, z, lv, 1); v(L, b, c, al, u1, ph, z, lv, 1); };
    // un filamento curvo da a a b, n tratti, piegato di k verso una direzione a caso
    const wire = (a, b, c, al, z, lv, n = 8, k = 0.12, ph = rnd(), end = 0, c2 = c, s = 1) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * k, m = [0, 1, 2].map((i) => (a[i] + b[i]) / 2 + (rnd() - 0.5) * 2 * d); let o = a; for (let i = 1; i <= n; i++) { const u = i / n, w = 1 - u, p = [0, 1, 2].map((j) => w * w * a[j] + 2 * u * w * m[j] + u * u * b[j]); v(L, o, mix(c, c2, (i - 1) / n), al, (i - 1) / n, ph, z, lv, s); v(L, p, mix(c, c2, u), al, u, ph, z, lv, s); o = p; } if (end) dot(b, mix(c2, WH, 0.35), 0.75, end, z, lv, ph); };
    const ball = () => { const z = rnd() * 2 - 1, f = rnd() * 6.283, q = Math.sqrt(1 - z * z); return [q * Math.cos(f), q * Math.sin(f), z]; }, off = (p, d, r) => p.map((x, i) => x + d[i] * r);
    return { set: (c = [0, 0, 0], k = 0) => { C = c; K = k; }, L, D, rnd, WH, mix, v, dot, line, wire, ball, off, end: () => ({ L: new Float32Array(L), D: new Float32Array(D) }) };
  },
  part(P, h) { return h.z < 6 ? this.zone(P, h) : this.bone(P, h); },
  // attorno a ogni nodo: i tipi di switch, e attorno a quelli le situazioni
  nest(T, K, h, o, c, z) {
    const { wire, dot, off, rnd, WH } = T, col = (n) => Look.at(K, h.z, n);
    (h.kids || []).forEach((s, j) => {
      const y = 1 - 2 * (j + 0.5) / h.kids.length, f = j * 2.4 + h.z, q = Math.sqrt(1 - y * y), p = (s.p = off(o, [q * Math.cos(f), y * 0.8, q * Math.sin(f)], 0.25)), e = (s.c = col(1 + j)); for (let i = 0; i < 12; i++) wire(o, p, c, 0.4, z, 1, 8, 0.14, rnd(), 0, e);
      Look.burst(K, T, p, 0.2, 40 + s.n * 170, e, col(2 + j), z, 1); dot(p, e, 0.8, 24 + 20 * s.n, z, 1); dot(p, WH, 0.9, 8, z, 1);
      s.kids.forEach((t, m) => { const y = 1 - 2 * (m + 0.5) / s.kids.length, f = m * 2.4 + j, q = Math.sqrt(1 - y * y), x = (t.p = off(p, [q * Math.cos(f), y * 0.8, q * Math.sin(f)], 0.1)), g = (t.c = col(3 + j + m)); for (let i = 0; i < 9; i++) wire(p, x, e, 0.4, z, 2, 6, 0.16, rnd(), 0, g); Look.burst(K, T, x, 0.066, 24 + t.n * 70, g, e, z, 2, { al: 0.38 }); dot(x, g, 0.8, 15, z, 2); dot(x, WH, 0.9, 6, z, 2); });
    });
  },
  // una zona del cervello: la sua corteccia, il ventaglio dal nodo, i pensieri che partono da lì
  zone(P, h) {
    const T = this.tools(P.id + '|' + h.z), { rnd, dot, line, wire, ball, off, mix, WH } = T, z = h.z, K = P.looks[z], A = P.A, F = Soul.F, R = P.R[z], wild = K.k > 1, skin = P.skin.filter((q) => q[3] === z), c = (h.c = Look.at(K, z)), c2 = Look.at(K, z, 1), life = K.off ? 0.45 : 1;
    // corteccia: i punti della piccola, e sotto ognuno un pelo che scende verso l'interno
    for (let i = 0; i < P.n; i++) { const o = i * F; if (A[o + 7] !== -1 || A[o + 10] !== z) continue; const p = [A[o], A[o + 1], A[o + 2]], k = [A[o + 3], A[o + 4], A[o + 5]]; dot(p, k, A[o + 6] * 0.8 * life, (1.5 + rnd() * 1.1) * K.sz * (K.k === 3 ? 0.8 : wild ? 1.15 : 1), z, 0, A[o + 9]); if (K.k === 5 ? i % 5 === 0 : !wild && i % 2 === 0) { const e = 0.8 + rnd() * 0.12; wire([p[0] * e, p[1] * e, p[2] * e], p, k, 0.16 + 0.2 * R, z, 0, 2, 0.3); } }
    // la rete e i circuiti si vedono anche sulla corteccia: ogni punto unito ai vicini
    if (K.k === 2 || K.k === 7) { const S = skin.slice(0, 420); S.forEach((p, i) => { let n = 0; for (let j = i + 1; j < S.length && n < 3; j++) { const q = S[j], d = [0, 1, 2].map((m) => Math.abs(p[m] - q[m])), e = Math.hypot(...d); if (e < 0.02 || e > 0.25 || (K.k === 7 && d.filter((x) => x > 0.03).length > 1)) continue; line(p, q, rnd() < 0.3 ? c2 : c, 0.26 * life, z, 0); n++; } }); }
    const Z = Soul.SPOT[z], o = (h.p = [Z[0] * 0.72, Z[1] * 0.78, Z[2] * 0.8]), near = skin.filter((q) => Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]) < 0.62 + h.n * 0.5);
    if (near.length) for (let i = 0, n = K.k === 5 ? 24 + h.n * 50 : wild ? 6 + h.n * 12 : (60 + h.n * 520) * K.den; i < n; i++) wire(o, near[(rnd() * near.length) | 0], c, (0.1 + 0.07 * h.n) * life, z, 0, 8, 0.16, rnd(), 2.2, rnd() < 0.3 ? c2 : c);
    if (wild) Look.burst(K, T, o, 0.4 + 0.22 * h.n, (130 + 380 * h.n) * life, c, c2, z, 0, { al: (0.2 + 0.12 * h.n) * life, inside: this.within });
    for (let i = 0; i < 26 + h.n * 40; i++) wire(this.CORE, o, K.off ? c : P.tint, 0.13 * life, z, 0, 9, 0.2, rnd(), 0, c); for (let i = 0; i < 60 + 200 * h.n; i++) dot(off(o, ball(), 0.1 * rnd()), mix(c, WH, rnd() * 0.5), 0.7 * life, 1.6, z); dot(o, c, 0.75 * life, 46 + 54 * h.n, z); dot(o, WH, 0.9, 15 + 9 * h.n, z);
    this.nest(T, K, h, o, c, z);
    // pensieri: archi da un punto all'altro della corteccia, che si allungano, arrivano e si sciolgono (misura 2)
    if (skin.length && !K.off) for (let i = 0; i < 64; i++) { const a = skin[(rnd() * skin.length) | 0], b = P.raw[(rnd() * P.raw.length) | 0]; if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1.3) wire(a, b, c, 0.3, z, 0, 14, 0.3, rnd(), 0, c2, 2); }
    return T.end();
  },
  // una parte della spina: le sue vertebre a linee, le costole come le barre di un'onda audio, il nodo. Zona = 10 + posto lungo la spina
  bone(P, h) {
    const T = this.tools(P.id + '|' + h.z), { L, rnd, dot, line, wire, v, mix, WH } = T, S = this.spine, V = 21, i0 = h.z - 6, K = P.looks[h.z], w0 = Soul.NODE[i0], BONE = [176, 188, 222], life = K.off ? 0.5 : 1;
    for (let k = 0; k < V; k++) {
      const w = (k + 0.5) / V; if (w < this.CUT[i0] || w >= this.CUT[i0 + 1]) continue;
      const s = S(w), t = S(w + 0.012), nx = t[1] - s[1], ny = -(t[0] - s[0]), nl = Math.hypot(nx, ny), ax = [nx / nl, ny / nl], up = [-ax[1], ax[0]], z = 10 + w, r = 0.075 + 0.045 * w, m = k % 6, C = Look.at(K, m), C2 = Look.at(K, m, 1), c = mix(BONE, C, K.k > 1 ? 0.4 : 0.18), ph = rnd(), at = (f, d, q = 1) => [s[0] + ax[0] * Math.cos(f) * r * q + up[0] * d, s[1] + ax[1] * Math.cos(f) * r * q + up[1] * d, Math.sin(f) * r * 1.2 * q], bar = (a, b, al = 0.42) => { v(L, a, c, al * life, w, ph, z, 0, 1); v(L, b, c, al * life, w, ph, z, 0, 1); };
      for (const [d, q] of [[-0.034, 1.05], [-0.018, 0.93], [0, 0.89], [0.018, 0.93], [0.034, 1.05]]) for (let i = 0; i < 18; i++) bar(at(i / 18 * 6.283, d, q), at((i + 1) / 18 * 6.283, d, q), Math.abs(d) > 0.03 ? 0.55 : 0.22); for (let i = 0; i < 12; i++) { const f = i / 12 * 6.283; bar(at(f, -0.034, 1.05), at(f, 0, 0.89), 0.24); bar(at(f, 0, 0.89), at(f, 0.034, 1.05), 0.24); }
      // le apofisi: una dietro, due ai lati
      const tip = [s[0] + ax[0] * (r + 0.15), s[1] + 0.07, 0]; for (const d of [-0.024, 0, 0.024]) { bar(at(0.25, d), tip); bar(at(-0.25, d), tip); } dot(tip, WH, 0.7 * life, 2.4, z); for (const sg of [-1, 1]) { const e = [s[0] + ax[0] * r * 0.7, s[1] + 0.015, sg * (r + 0.12)]; for (const d of [-0.02, 0.02]) bar(at(sg * 1.35, d), e); dot(e, WH, 0.6 * life, 2.2, z); }
      // costole: l'altezza di ogni barra viene dalla zona del cervello che quel DJ usa
      const len = (0.16 + 0.62 * Math.sin(Math.PI * Math.min(1, w * 0.92 + 0.1)) ** 1.3 * (0.55 + 0.45 * Math.abs(Math.sin(k * 1.9 + P.ph)))) * (0.6 + 0.55 * P.R[m]) * (K.off ? 0.7 : 1);
      for (const sg of [-1, 1]) this.rib(T, K, (u, y = 0, a = 0) => { const f = u * 2.1, l = len * (1 - y * 2); return [s[0] - Math.sin(f * 0.72) ** 2 * l * 0.95 + a, s[1] + y + u * u * 0.2, sg * (r + Math.sin(f) * l * 0.72)]; }, C, C2, z, life);
    }
    const o = (h.p = S(w0)), c = (h.c = Look.at(K, h.z)); dot(o, K.off ? c : P.tint, 0.6 * life, 38, 10 + w0); dot(o, WH, 0.9, 11, 10 + w0); this.nest(T, K, h, o, c, 10 + w0);
    return T.end();
  },
  // una costola, nella struttura di quella parte. at(u, y, a) = il punto a u (0…1) lungo la costola, spostato di y in altezza e di a in avanti
  rib(T, K, at, c, c2, z, al) {
    const { rnd, dot, line, mix, WH } = T, N = 20, h = rnd(), s = K.sz, run = (f, k, a, n = N, ph = h) => { let o = f(0); for (let i = 1; i <= n; i++) { const p = f(i / n); line(o, p, k, a * al * (1 - (i - 1) / n * 0.55), z, 0, (i - 1) / n, i / n, ph); o = p; } }, tip = (p) => dot(p, mix(c, WH, 0.4), 0.7 * al, 2.6, z, 0, h);
    if (K.k === 2) { for (const y of [-0.02, 0.02]) run((u) => at(u, y), c, 0.24); for (let i = 0; i <= 10; i++) { const u = i / 10; line(at(u, i % 2 ? 0.02 : -0.02), at(Math.min(1, u + 0.1), i % 2 ? -0.02 : 0.02), c2, 0.3 * al, z, 0, u, u, h); dot(at(u, i % 2 ? 0.02 : -0.02), i % 3 ? c : WH, 0.75 * al, 2.3 * s, z, 0, h, u); } }
    else if (K.k === 3) { run((u) => at(u), c, 0.12); for (let i = 0; i < 90 * K.den; i++) { const u = rnd(), q = 0.012 + 0.04 * u; dot(at(u, (rnd() - 0.5) * q * 2, (rnd() - 0.5) * q * 2), rnd() < 0.3 ? c2 : c, 0.42 * al * (1 - u * 0.5), (0.9 + rnd()) * s, z, 0, h, u); } }
    else if (K.k === 4) { run((u) => at(u), c, 0.26); for (let j = 1; j <= 8; j++) { const u = j / 8.4, q = 0.036 * (1.15 - u * 0.7), P = []; for (let i = 0; i <= 12; i++) { const f = i / 12 * 6.283; P.push(at(u, Math.sin(f) * q, Math.cos(f) * q)); } for (let i = 1; i <= 12; i++) line(P[i - 1], P[i], j % 2 ? c : c2, 0.38 * al, z, 0, u, u, h); } tip(at(1)); }
    else if (K.k === 5) { for (let q = 0; q < 6; q++) { const f = q * 0.42; run((u) => at(u, 0.026 * Math.sin(u * 13 + f) * (1.1 - u * 0.5), 0.026 * Math.cos(u * 13 + f)), q > 3 ? c2 : c, 0.25, 30); } tip(at(1)); }
    else if (K.k === 6) { run((u) => at(u), c, 0.3); for (let j = 1; j <= 4; j++) { const p = at(j / 4), q = 0.05 * (1.2 - j * 0.17); dot(p, WH, 0.8 * al, 2.4 * s, z, 0, h, j / 4); for (let i = 0; i < 12; i++) { const f = rnd() * 6.283, y = rnd() * 2 - 1, e = Math.sqrt(1 - y * y), d = [p[0] + Math.cos(f) * e * q, p[1] + y * q, p[2] + Math.sin(f) * e * q]; line(p, d, j % 2 ? c : c2, 0.24 * al, z, 0, j / 4, j / 4, h); dot(d, j % 2 ? c : c2, 0.7 * al, 1.7 * s, z, 0, h, j / 4); } } }
    else if (K.k === 7) { const g = 0.055, sq = (p) => p.map((x) => Math.round(x / g) * g); for (const y of [-0.03, 0.03]) { let o = at(0, y); for (let i = 1; i <= 9; i++) { const u = i / 9, b = sq(at(u, y)), m1 = [b[0], o[1], o[2]], m2 = [b[0], o[1], b[2]]; for (const [p, q] of [[o, m1], [m1, m2], [m2, b]]) line(p, q, i % 3 ? c : c2, 0.34 * al, z, 0, u - 0.1, u, h); if (i % 2) dot(b, i % 3 ? c : WH, 0.8 * al, 2.2 * s, z, 0, h, u); o = b; } } }
    else if (K.k === 8) { for (let q = 0; q < 6; q++) { const y = (q - 2.5) * 0.013; for (let i = 0; i < 24; i++) if ((i + q) % 4) line(at(i / 24, y), at((i + 0.8) / 24, y), q % 2 ? c : c2, 0.34 * al * (1 - i / 44), z, 0, i / 24, i / 24, h); else dot(at(i / 24, y), c, 0.6 * al, 1.6 * s, z, 0, h, i / 24); } }
    else { for (let q = 0; q < 5; q++) { const y = (q - 2) * 0.007, ph = rnd(); run((u) => at(u, y), c, 0.26, N, ph); } for (let i = 1; i <= N; i += 2) dot(at(i / N), c, 0.5 * al * (1 - i / N * 0.4), 1.8 * s, z, 0, h, i / N); tip(at(1)); }
  },
  // quello che tiene insieme: il nucleo alla base, dove tutto si incontra prima di scendere, il midollo che porta gli impulsi, i filamenti in fondo
  rest(P) {
    const T = this.tools(P.id + '|rest'), { L, rnd, dot, wire, ball, v, WH } = T, S = this.spine, core = this.CORE, tint = P.tint, col = (k) => { const n = 6 + Math.min(5, k % 6); return Look.at(P.looks[n], k); };
    for (let i = 0; i < 420; i++) { const d = ball(), r = 0.13 * rnd() ** 0.6; dot([core[0] + d[0] * r, core[1] + d[1] * r * 1.35, core[2] + d[2] * r], rnd() < 0.25 ? WH : tint, 0.7, 1.4 + rnd() * 1.4, -1); } dot(core, tint, 0.55, 90, -2, 0);
    for (let k = 0; k < 26; k++) { const f = rnd() * 6.283, r = 0.012 + rnd() * 0.026, c = k % 3 ? col(k) : WH, ph = rnd(); let o = null; for (let i = 0; i <= 64; i++) { const w = i / 64, s = S(w), p = [s[0] + Math.cos(f + w * 5) * r, s[1], s[2] + Math.sin(f + w * 5) * r]; if (o) { v(L, o, c, 0.3, (i - 1) / 64, ph, 10 + w, 0, 1); v(L, p, c, 0.3, w, ph, 10 + w, 0, 1); } o = p; } }
    const E = S(1); for (let k = 0; k < 70; k++) wire([E[0], E[1] - 0.04, 0], [E[0] + (rnd() - 0.5) * 0.5, E[1] + 0.25 + rnd() * 0.4, (rnd() - 0.5) * 0.6], col(k), 0.2, 11, 0, 10, 0.18, rnd(), 2);
    return T.end();
  },
  // g = 0: il corpo. g = 1: l'anima, lo stesso corpo disegnato una seconda volta solo durante l'onda: spegnendo si stacca, si allunga, gira e se ne va verso
  // l'alto; accendendo arriva da fuori, si chiude sul corpo e poi si lancia oltre, mentre i filamenti rimbalzano e si assestano
  VS: `attribute vec3 p,c;attribute vec4 a;attribute vec2 b;attribute vec4 i;uniform vec4 fi[4];uniform vec3 ha;uniform vec4 r,q;uniform vec3 t;uniform vec4 s;uniform vec3 f;uniform float m;uniform vec3 v;uniform vec2 j;uniform float g;uniform vec4 u;uniform vec4 en;uniform float ed;varying vec4 k;
float lit(float o){return o<-1.?1.:o<9.?(abs(a.z-o)<.5?1.4:.26):(a.z>=10.?.26+1.6*exp(-pow((a.z-o)/.07,2.)):.26);}
vec3 flow(vec3 p,float T,float k){float A=.026*k,s=clamp(p.y-.3,0.,2.6)*k;return p+vec3(A*(sin(p.y*2.3+T*.9)+.6*sin(p.z*3.1-T*.7+p.y))+s*.02*sin(T*.6-p.y*1.5),A*.8*sin(p.x*2.7+T*.8+p.z*1.9),A*(sin(p.x*2.1-T*.75)+.6*sin(p.y*2.9+T*1.05))+s*.024*sin(T*.47-p.y*1.2));}
vec3 spin(vec3 q,float w){float c=cos(w),s=sin(w);return vec3(q.x*c-q.z*s,q.y,q.x*s+q.z*c);}
void main(){float T0=s.x,al=f.z,sm=1.-step(4.,b.y)*m,lf=mix(lit(j.x),lit(s.y),j.y),fl=0.,mv=0.,tk=0.;vec3 o=flow(p,T0,al);
if(al>0.){if(i.w>.5){vec3 q=p-i.xyz;float R=length(q),F=step(.5,b.x),w=0.,k=i.w;
if(k<1.5)w=.4*R*sin(T0*.8+i.x*5.+R*1.5);else if(k<2.5)q+=.007*(1.-.7*F)*sin(q.yzx*11.+T0*vec3(1.5,1.2,1.7));else if(k<3.5){w=(.15+.25/(1.+R*6.))*sin(T0*.42+i.x*4.);q*=1.+.03*sin(T0*.9-R*3.);}
else if(k<4.5)w=mix(.22*sin(T0*.5+i.x*3.+R*2.),T0*.3+R*9.,F);else if(k<5.5){w=.24*sin(T0*.6+q.y*2.5+i.x*3.);q*=1.+.022*sin(T0*1.1+q.y*3.);}else if(k<6.5){q*=1.+.032*sin(T0*1.2-R*4.+i.x*4.);w=.14*sin(T0*.5+i.y*4.);}
else if(k<7.5)q*=1.+.014*sin(T0*1.2-R*8.);else w=sin(q.y*34.)*mix(.3*sin(T0*.45+i.x*3.),T0*.3,F);
q=spin(q,w*al);o+=i.xyz+q-p;}
if(m<.5&&a.z<9.&&!(i.w>3.5&&i.w<4.5)&&i.w<6.5)o+=4.*a.x*(1.-a.x)*al*(b.x<.5?.034:b.x<1.5?.012:.005)*vec3(sin(T0*1.3+a.y*40.),sin(T0*1.1+a.y*57.),sin(T0*1.5+a.y*73.));
for(int n=0;n<4;n++){float g=fi[n].w;if(g<0.)continue;vec3 D=p-fi[n].xyz;float d=length(D),e=d-g*1.05,E=(e>0.?exp(-e*e*260.):exp(e*4.5))*exp(-g*1.15)*smoothstep(0.,.12,g);fl+=E;o+=D/max(d,.05)*E*.024*sm;}
fl*=al*1.15;o+=normalize(p-vec3(.33,.36,0.)+.001)*max(lf-1.,0.)*.025*sm*step(a.z,9.);}
float P=a.z>=10.?clamp((3.35-p.y)/2.9,0.,1.)*.5:.5+.5*clamp(length(p-vec3(.33,.36,0.))*.5+a.x*.1,0.,1.),h=P-v.x,L=mix(v.y,v.z,smoothstep(-.025,.025,h)),wv=step(v.x,1.94),on=step(.5,v.y),C=wv*exp(-h*h/mix(.0016,.003,on)),A=1.;
if(a.z>10.98)o.x+=sin(s.x*1.3+a.y*3.+a.x*6.)*.03*a.x*L;o.xz*=1.+C*.05;o.y-=C*.03;
if(m>.5&&b.y<4.&&fract(a.y*7.)>.55){if(v.y<v.z||v.y<.5){float R=clamp(-h*3.2,0.,1.);o.y-=R*R*1.1;o.x+=sin(a.y*40.+R*5.)*.16*R;A=1.-R;L=max(L,.8*(1.-R));}else{float R=clamp(1.-(-h*4.),0.,1.);o.y+=R*.45;o.x+=sin(a.y*40.+R*5.)*.12*R;A=1.-R;}}
if(en.w<1.){float F=fract(a.y*17.),e=clamp(en.w*1.55-F*.55,0.,1.);e=e*e*(3.-2.*e);float Q=1.-e,Y=Q*(1.3+F)*ed;vec3 V=o-en.xyz;V=vec3(V.x*cos(Y)-V.z*sin(Y),V.y,V.x*sin(Y)+V.z*cos(Y))*(1.+Q*(ed>0.?.55+.5*F:-.75));o=en.xyz+V+Q*.09*vec3(sin(p.y*6.+a.y*9.+Q*4.),sin(p.x*6.+a.y*7.-Q*3.),sin(p.z*6.+a.y*11.));mv=4.*e*Q;A*=e;}
if(wv>.5){float T=max(-h,0.),H=max(h,0.),w=(p.y-.5)/2.35,br=1.-step(10.,a.z);vec3 q=br>.5?p:vec3(p.x-.36-.15*sin(w*4.4)+.06*w,0.,p.z);float I=br*g*a.x*3.5,R=length(q),tp=br>.5?.35+.65*a.x:smoothstep(.05,.45,R);vec3 N=q/max(R,.001),W=vec3(sin(p.y*4.+s.x*2.6+a.y*5.+I),sin(p.x*4.5-s.x*2.+a.y*7.-I),sin(p.z*4.5+s.x*2.3+a.y*9.+I));
if(g<.5){float E=smoothstep(0.,.05,T)*exp(-T*5.5)*tp;if(on>.5)o+=N*.3*E*cos(T*17.)+W*.06*E;else{o+=N*.12*E+W*.08*E;o.y-=.16*E;}}
else{float K=on>.5?H:T,F=fract(a.y*13.),Z=smoothstep(.6,1.,F)*(br>.5?1.:smoothstep(.3,.5,R)),J=1.-smoothstep(1.4,1.85,v.x),O=br>.5&&m<.5?a.x*a.x:1.;if(on<.5){o+=N*K*(.25+.95*tp*F+3.3*Z*O)+W*K*(.42+1.3*Z*O);o.y-=K*K*(1.3+1.4*F)*(1.-.75*Z);A=smoothstep(0.,.035,T)*exp(-T*mix(3.6,2.,Z))*J;}
else if(h>0.){o+=N*K*(1.5*(.4+F)+3.6*Z*O)+W*K*(.6+Z);o.y+=K*.9;A=1.-smoothstep(0.,.4+.2*Z,H);A*=A*.6;}else{K=1.-exp(-T*mix(4.5,2.6,Z));o+=N*K*((.15+.6*F)*tp+2.2*Z*O)+W*K*(.16+.5*Z);A=exp(-T*mix(6.,2.8,Z))*J;}
float Y=K*(on>.5?-1.4:1.9)*(1.-.6*step(0.,-h)*on)*(1.+Z*O),cx=br>.5?0.:p.x-q.x,X=o.x-cx;o.x=cx+X*cos(Y)-o.z*sin(Y);o.z=X*sin(Y)+o.z*cos(Y);}}
o-=t;float x=o.x*r.x+o.z*r.y,z=o.z*r.x-o.x*r.y,y=o.y*r.z-z*r.w;z=z*r.z+o.y*r.w;float d=q.x-z,gr=0.;if(ha.z>0.&&d>.05){vec2 S=vec2(x,-y)*q.y/d,V=vec2(ha.x*q.z,ha.y)-S;gr=ha.z*exp(-dot(V,V)/.075);V*=gr*(.05+.1*fract(a.y*5.))*sm*d/q.y;x+=V.x;y-=V.y;}gl_Position=vec4(x*q.y/q.z*u.x+u.z*d,-y*q.y*u.y+u.w*d,0.,d);
float l=1.;if(b.x<.5)l=mix(.3,1.,smoothstep(.45,1.7,q.x))*(m<.5?mix(1.,a.z<9.?.78:1.7,smoothstep(1.8,5.5,q.x)):b.y>4.?mix(1.,.8,smoothstep(1.8,5.5,q.x)):mix(1.,1.7,smoothstep(1.8,5.5,q.x)));else if(b.x<1.5)l=1.35*mix(.12,1.,1.-smoothstep(1.5,2.9,q.x))*mix(.45,1.,smoothstep(.35,.8,q.x));else l=1.6*(1.-smoothstep(.75,1.35,q.x));
float e=(a.x-(fract(s.x*.13+a.y)*3.-.4))/.1;if(e<0.&&a.z<10.)e*=.55;e=exp(-e*e)*L*(a.z<10.?1.:.45);if(lf>1.&&m<.5&&a.z<9.){float y=(1.-a.x-fract(s.x*.42+a.y*3.)*1.9+.3)/.09;if(y<0.)y*=.45;e=max(e,exp(-y*y)*L*min(.45,lf-1.)*smoothstep(0.,.35,a.x));}float n=m<.5?a.w*(1.+e*3.8):a.w*(.62+.38*L*sin(s.x*(1.+a.y)+a.y*40.)+e*.8);if(a.z>=0.&&a.z<9.&&m>.5&&b.y<4.)n*=.6+.6*L*pow(sin(s.x*(1.1+a.z*.23)-p.x*4.2+p.y*2.6+a.z*1.7),2.);
if(m>.5&&b.y<4.){tk=al*pow(.5+.5*sin(T0*(.5+1.6*fract(a.y*19.))+a.y*90.),24.);n*=1.-.12*al+1.8*tk;}n*=lf*(1.+mv*1.3);if(al>0.){if(m<.5&&b.y>1.5){float H=fract(s.x*.055+a.y*7.)*3.2;n*=mix(.3,(1.-smoothstep(H-.12,H,a.x))*smoothstep(H-1.15,H-.5,a.x)*1.25,al);}n*=1.+fl*(m>.5&&b.y>4.?.5:2.3)+gr*(m>.5&&b.y>4.?.25:lf>1.?.35:1.1);e=max(e,min(1.,fl*(lf>1.?.3:.7)));}else if(m<.5&&b.y>1.5)n*=.3;
n*=smoothstep(.04,.3,d/q.x)*mix(1.,.38,clamp((d-q.x)/1.7,0.,1.))*l*(1.+s.z*.4*L)*s.w;if(g>.5)n*=A*(b.y>4.?.35:1.3+(m<.5&&a.z<9.?.5:1.6)*smoothstep(.6,1.,fract(a.y*13.)));else n*=A*(mix(b.y>4.?.22:m<.5&&a.z<9.?.2:.55,1.,L)+C*3.);if(g>.5)L=1.;vec3 G=vec3(dot(c,vec3(.3,.45,.25)))*.4+vec3(.2,.21,.25);float su=al>0.?clamp(.8+.8*e+fl+gr*.7+2.*tk+mv+step(1.05,lf)*.34,0.,1.):1.;vec3 cs=mix(vec3(dot(c,vec3(.32,.42,.26)))*vec3(.86,.9,1.05),c,su);k=vec4(mix(mix(G,mix(cs,vec3(1.),e*.5),L),vec3(.82,.95,1.),C*.75),n);float w=b.y*q.w;gl_PointSize=(1.+(mv*.5+tk*.55)*step(b.y,4.))*clamp(b.y>4.?w*(b.x<.5?mix(.55,1.,clamp(q.x/f.x,0.,1.))*f.y:1.):w*clamp(q.x/d,.6,2.4),1.,220.);}`,
  FS: `precision mediump float;varying vec4 k;uniform highp float m;void main(){float a=k.a;if(m>.5){float d=length(gl_PointCoord-.5)*2.;a*=(1.-smoothstep(0.,1.,d))*(1.-.6*min(d,1.));}a=clamp(a,0.,1.);gl_FragColor=vec4(k.rgb*a,a);}`,

  // vita di una vista: open(canvas, scheda, …) torna i comandi per la camera; each(vista) a ogni fotogramma, per le etichette
  open(cv, c, rays, hubs, { ripe = 1, life = true, each, looks } = {}) {
    const make = (R, K) => Object.assign(Soul.from(c, R, { open: true, looks: K }), { id: c.id }), P = make(rays, looks), B = this.body(P, hubs), me = this, MORPH = 950, SWAP = new Map(), // SWAP: le parti che si stanno riorganizzando { old, t0 }
      still = Soul.still, W = { P, hubs, core: this.CORE, focus: -2, D0: 6, home: [0.12, 1, 0], alive: true, turned: false, k: life ? 1 : 0, v: life ? [2, 1, 0] : [2, 0, 1], wv: 0 };
    // l'onda: parte dai filamenti in fondo alla spina, sale vertebra per vertebra e finisce nel cervello. Da spenta il corpo resta grigio e fermo.
    // v = dov'è l'onda, vita sotto, vita sopra; k = quanta vita c'è adesso, 0…1
    W.wave = (on) => { W.v = on ? [2, 1, 0] : [2, 0, 1]; if (still) W.k = on ? 1 : 0; else { W.wv = performance.now(); W.v[0] = -0.06; wide(true); } go(); };
    // durante l'onda la tela è grande quanto la finestra: l'anima esce dal riquadro e passa sopra tutta l'app. U.u = dove sta il riquadro nella finestra
    // finita l'onda la tela torna al riquadro con misure scritte: con il solo 100% Chromium teneva quelle della finestra, e il corpo usciva più grande e lontano dai suoi punti
    const fit = (box) => { cv.style.width = box ? w + 'px' : ''; cv.style.height = box ? h + 'px' : ''; };
    let full = [1, 1, 0, 0], room = [0, 0, 1, 1]; const wide = (on) => { if (!gl) return; const r = on && cv.parentNode.getBoundingClientRect(), a = on ? innerWidth : w, b = on ? innerHeight : h; cv.classList.toggle('wide', !!on); fit(!on); full = on ? [w / a, h / b, (r.left + w / 2) / a * 2 - 1, 1 - (r.top + h / 2) / b * 2] : [1, 1, 0, 0]; k = Math.min(1.5, devicePixelRatio || 1); cv.width = Math.round(a * k); cv.height = Math.round(b * k); if (on) room = [r.left, b - r.top - h, w, h].map((x) => Math.round(x * k)); };
    const wave = (now) => { if (!W.wv) return; const on = W.v[1] === 1, x = clamp((now - W.wv) / me.WAVE[+on], 0, 1); W.v[0] = x < 1 ? -0.06 + 2 * x ** (on ? 1.3 : 1.15) : 2; const q = clamp(W.v[0], 0, 1); W.k = on ? q : 1 - q; W.out = x < 1 ? Math.sin(Math.PI * x ** 0.8) ** 1.5 : 0; if (x === 1) { W.wv = 0; wide(false); } };
    const cam = (W.cam = { yaw: 0.42, pitch: 0.1, D: 6, t: [0.12, 1, 0] }), to = (W.to = { yaw: 0.42, pitch: 0.1, D: 6, t: [0.12, 1, 0] }); let raf = 0, last = 0, prev = 0, spin = [0, 0], fade = [-2, -2, 1], w = 1, h = 1, k = 1, gl = null, G = null, prog = null, U = null, load = (q) => { if (gl) q.vb = [q.L, q.D].map((x) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, x, gl.STATIC_DRAW); return b; }); }, free = (q) => { if (gl && q.vb) q.vb.forEach((b) => gl.deleteBuffer(b)); q.vb = null; };
    const init = () => {
      gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' }); if (!gl) return false;
      const sh = (ty, s) => { const x = gl.createShader(ty); gl.shaderSource(x, s); gl.compileShader(x); return x; }; prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, me.VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, me.FS)); ['p', 'c', 'a', 'b', 'i'].forEach((n, i) => gl.bindAttribLocation(prog, i, n)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('soul', gl.getProgramInfoLog(prog)); return false; }
      gl.useProgram(prog); U = {}; for (const n of 'rqtsfmvjgu') U[n] = gl.getUniformLocation(prog, n); U.en = gl.getUniformLocation(prog, 'en'); U.ed = gl.getUniformLocation(prog, 'ed'); U.fi = gl.getUniformLocation(prog, 'fi'); U.ha = gl.getUniformLocation(prog, 'ha'); SWAP.clear(); B.forEach(load); for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); gl.clearColor(0, 0, 0, 0); return true; // le luci si sommano senza bruciare in bianco
    };
    if (!init()) { gl = null; G = cv.getContext('2d'); if (!G) { const n = cv.cloneNode(); cv.replaceWith(n); cv = n; G = cv.getContext('2d'); } } W.gpu = !!gl; W.cv = cv;
    const lost = (e) => { e.preventDefault(); gl = null; }, back = () => { init(); go(); }; cv.addEventListener('webglcontextlost', lost); cv.addEventListener('webglcontextrestored', back);
    // dal corpo allo schermo e ritorno: view = coordinate viste dalla camera, rispetto a dove guarda
    const view = (p, o = cam) => { const x = p[0] - o.t[0], y = p[1] - o.t[1], z = p[2] - o.t[2], cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch), z1 = z * cy - x * sy; return [x * cy + z * sy, y * cp - z1 * sp, z1 * cp + y * sp]; };
    const world = (v, o) => { const cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch), y = v[1] * cp + v[2] * sp, z1 = v[2] * cp - v[1] * sp; return [v[0] * cy - z1 * sy, y, z1 * cy + v[0] * sy]; };
    // posizione in pixel CSS, e quanto è lontano rispetto a dove si guarda (0 = lì)
    W.T = 3; W.wake = still || !W.k ? 0 : 1; W.paints = 0; W.at = (p) => { const v = view(still ? p : me.flow(p, W.T, W.k)), d = cam.D - v[2], f = me.FOV * h / 2 / Math.max(0.01, d); return [w / 2 + v[0] * f, h / 2 + v[1] * f, d > 0.04 ? (d - cam.D) / cam.D : 9]; };
    // i pensieri: un nodo si accende, la luce corre lungo il corpo e poco dopo risponde un'altra zona. Partono più spesso da quello che quel DJ usa di più; con la
    // musica in onda partono sul tempo; passando su una parte pensa quella. Da sola pensa di rado, uno ogni 8-13 secondi. Al massimo quattro insieme
    const FIRE = []; let due = performance.now() + 2500, echo = 0, hit = 0, reach = [0, 0, 0], goal = null, woke = performance.now() + 900, busy = false; const fires = (now) => { const o = new Float32Array(16).fill(-1); FIRE.forEach((f, i) => { o.set(f.p, i * 4); o[i * 4 + 3] = (now - f.t) / 1000; }); return o; };
    W.fire = (i, now = performance.now()) => { if (still || !W.k) return; if (FIRE.length > 3) FIRE.shift(); FIRE.push({ p: hubs[i] ? hubs[i].p : me.CORE, t: now }); W.shots = (W.shots || 0) + 1; };
    const pick = () => { const R = P.R.map((x) => 0.15 + x); let x = Math.random() * R.reduce((a, b) => a + b, 0), i = 0; while (i < 5 && (x -= R[i]) > 0) i++; return i; };
    const think = (now) => {
      while (FIRE.length && now - FIRE[0].t > 2600) FIRE.shift(); if (still || W.wv || W.k < 1) return; const on = W.focus >= 9 ? 6 + Soul.NODE.findIndex((x) => Math.abs(10 + x - W.focus) < 0.01) : W.focus >= 0 ? W.focus : -1, b = Soul.live && W.beat > 0.7 && !hit, up = W.wake > 0.5; hit = W.beat > 0.35;
      if (echo && now > echo) { echo = 0; W.fire(Math.random() < 0.3 ? 6 + ((Math.random() * 6) | 0) : pick(), now); }
      if (on !== W.was) { W.was = on; if (on >= 0) { W.fire(on, now); due = now + 2600; echo = 0; } }
      if (W.hush && on < 0 && now > due) { echo = 0; due = now + 4000; } // c'è già la sinapsi dei brani in onda: il cervello sotto resta fermo
      if (now > due && (!Soul.live || !up || b)) { W.fire(on < 0 ? pick() : on, now); due = now + (up ? 2600 : 8000 + Math.random() * 5000); if (on < 0 && up) echo = now + 700; }
    };
    // la mano: i filamenti vicini al puntatore si accendono e si piegano verso di lui. near(null) = se n'è andato
    W.near = (x, y) => { goal = x == null ? null : [x, y]; if (goal && reach[2] < 0.02) reach = [x, y, reach[2]]; woke = performance.now(); go(); };
    // un Nodo cambia: quella parte si rifà con un altro aspetto (R, K = quanto è accesa e com'è fatta ogni parte), il resto resta dov'è.
    // La struttura di prima gira, si scioglie e se ne va mentre la nuova arriva da fuori e si compone
    W.part = (i, R, K, hub) => {
      const Q = make(R, K), was = SWAP.get(i); if (was) free(was.old); Object.assign(P, { A: Q.A, n: Q.n, R: Q.R, col: Q.col, at: Q.at, pal: Q.pal, looks: Q.looks, skin: Q.skin }); hubs[i] = hub; const old = B[i]; B[i] = me.part(P, hub); load(B[i]);
      if (still || !gl) { free(old); SWAP.delete(i); } else SWAP.set(i, { old, t0: performance.now(), c: i < 6 ? hub.p : me.spine(Soul.NODE[i - 6]) }); W.fire(i); woke = performance.now(); go();
    };
    // la sagoma del cervello sullo schermo: il punto (x, y) è dentro? Con la camera già dentro, sempre sì
    const rim = P.skin.filter((_, i, S) => i % Math.max(1, S.length / 90 | 0) === 0);
    W.inside = (x, y) => {
      const Q = []; for (const p of rim) { const a = W.at(p); if (a[2] > 8) return true; Q.push(a); } Q.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const X = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), half = (L) => { const H = []; for (const q of L) { while (H.length > 1 && X(H[H.length - 2], H[H.length - 1], q) <= 0) H.pop(); H.push(q); } return H; };
      return [half(Q), half(Q.reverse())].every((H) => H.every((q, i) => !i || X(H[i - 1], q, [x, y]) >= 0));
    };
    const limit = () => { to.D = clamp(to.D, me.MIN, W.D0 * 1.35); to.pitch = clamp(to.pitch, -1.45, 1.45); for (let i = 0; i < 3; i++) to.t[i] = clamp(to.t[i], [-1.2, -1, -1][i], [1.2, 3.2, 1][i]); };
    const paint2d = () => { // senza scheda video: un filamento ogni tanto, stessi colori
      const cw = cv.width, ch = cv.height, s = cw / w; G.globalCompositeOperation = 'source-over'; G.clearRect(0, 0, cw, ch); G.globalCompositeOperation = 'lighter'; const near = (lv) => (lv < 1 ? 1 : lv < 2 ? cam.D < 2.6 : cam.D < 1.2), N = me.N, grey = (o) => { const p = X0[o + 8] >= 10 ? clamp((3.35 - X0[o + 1]) / 2.9, 0, 1) * 0.5 : 0.5 + 0.25 * Math.min(2, Math.hypot(X0[o] - 0.33, X0[o + 1] - 0.36, X0[o + 2])), l = p < W.v[0] ? W.v[1] : W.v[2]; G.globalAlpha *= 0.4 + 0.6 * l; return [3, 4, 5].map((j) => (l ? X0[o + j] * 255 : 60 + (X0[o + 3] + X0[o + 4] + X0[o + 5]) * 32) | 0); }, dim = (z) => (W.focus < -1 ? 1 : (W.focus > 9 ? Math.abs(z - W.focus) < 0.09 : z === W.focus) ? 1.2 : 0.25); let X0 = null;
      for (const { L: A } of B) { X0 = A; for (let i = 0; i < A.length; i += N * 2 * 5) { if (!near(A[i + 10])) continue; const a = W.at([A[i], A[i + 1], A[i + 2]]), b = W.at([A[i + N], A[i + N + 1], A[i + N + 2]]); if (a[2] > 8 || b[2] > 8) continue; G.globalAlpha = Math.min(1, A[i + 9] * 2 * dim(A[i + 8])); G.strokeStyle = `rgb(${grey(i)})`; G.beginPath(); G.moveTo(a[0] * s, a[1] * s); G.lineTo(b[0] * s, b[1] * s); G.stroke(); } }
      for (const { D: X } of B) { X0 = X; for (let i = 0; i < X.length; i += N) { const big = X[i + 11] > 4; if (!near(X[i + 10]) || (!big && (i / N) % 3)) continue; const a = W.at([X[i], X[i + 1], X[i + 2]]); if (a[2] > 8) continue; const r = X[i + 11] * s * (big ? 0.5 : 1); G.globalAlpha = Math.min(1, X[i + 9] * dim(X[i + 8])); const col = grey(i); if (big) G.drawImage(Soul.halo(col), a[0] * s - r, a[1] * s - r, r * 2, r * 2); else { G.fillStyle = `rgb(${col})`; G.fillRect(a[0] * s, a[1] * s, r, r); } } }
    };
    const paint = (now) => {
      const T = W.T, beat = still ? 0 : (W.beat || 0) * W.wake; if (!gl) { if (G) paint2d(); return; }
      gl.viewport(0, 0, cv.width, cv.height); gl.disable(gl.SCISSOR_TEST); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform4f(U.r, Math.cos(cam.yaw), Math.sin(cam.yaw), Math.cos(cam.pitch), Math.sin(cam.pitch)); gl.uniform4f(U.q, cam.D, me.FOV, w / h, k); gl.uniform3f(U.t, ...cam.t); gl.uniform4f(U.s, T, W.focus, beat, W.lum || 1); gl.uniform3f(U.f, W.D0, Math.min(1, h / 640), still ? 0 : W.k); gl.uniform4fv(U.fi, fires(now)); gl.uniform3f(U.ha, reach[0] / w * 2 - 1, 1 - reach[1] / h * 2, W.wv ? 0 : reach[2] * W.k); gl.uniform3f(U.v, ...W.v); gl.uniform2f(U.j, fade[0], fade[2]); gl.uniform4f(U.u, ...full);
      const draw = []; B.forEach((q, i) => { const w = SWAP.get(i), e = w ? clamp((now - w.t0) / MORPH, 0, 1) : 1; if (w && e === 1) { free(w.old); SWAP.delete(i); } if (e < 1) draw.push([w.old, w.c, 1 - e, 1]); draw.push([q, e < 1 ? w.c : me.CORE, e, -1]); });
      for (const g of W.wv ? [0, 1] : [0]) for (const i of [0, 1]) { gl.uniform1f(U.g, g); if (W.wv && !g) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...room); } else gl.disable(gl.SCISSOR_TEST); gl.uniform1f(U.m, i); draw.forEach(([q, c, e, d]) => { gl.uniform4f(U.en, c[0], c[1], c[2], e); gl.uniform1f(U.ed, d); gl.bindBuffer(gl.ARRAY_BUFFER, q.vb[i]); const s = me.N * 4; gl.vertexAttribPointer(0, 3, gl.FLOAT, false, s, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, s, 12); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, s, 24); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, s, 40); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, s, 48); gl.drawArrays(i ? gl.POINTS : gl.LINES, 0, (i ? q.D : q.L).length / me.N); }); }
    };
    // Da sola è ferma e non costa niente: si disegna solo se si muove qualcosa. wake = quanto è sveglia: sale quando ci passi sopra, la giri o tocchi una parte, e
    // poi si riaddormenta dov'è, senza tornare indietro. Nel sonno ogni tanto un pensiero, e basta. Girando al massimo 60 disegni al secondo, per il resto 30
    const frame = (now) => {
      raf = 0; if (!W.alive) return; busy = true; const dt = Math.min(50, now - (last || now)); last = now; wave(now); const off = still || (!W.k && !W.wv);
      if (W.wv) { W.wake = 1; woke = now; } else if (off) W.wake = 0; else { const up = now - woke < 1600 || W.hold; W.wake += ((up ? 1 : 0) - W.wake) * (1 - Math.exp(-dt / (up ? 260 : 700))); if (W.wake < 0.02 && !up) W.wake = 0; } W.T += dt / 1000 * P.slow * (W.wv ? 1 : 0.6) * W.wake; think(now);
      // da un punto all'altro la luce passa morbida: fade = [da dove, verso dove, quanto manca all'arrivo 0…1]
      if (W.focus !== fade[1]) { fade = [fade[2] < 0.5 && W.focus !== fade[0] ? fade[0] : fade[1], W.focus, W.focus === fade[0] ? 1 - fade[2] : 0]; woke = now; } let soft = fade[2] < 1 || SWAP.size > 0; fade[2] = still ? 1 : Math.min(1, fade[2] + dt / 200); if (!W.hold && (spin[0] || spin[1])) { to.yaw += spin[0] * dt; to.pitch += spin[1] * dt; const f = Math.exp(-dt / 260); spin = spin.map((x) => (Math.abs(x * f) < 2e-5 ? 0 : x * f)); limit(); }
      const e = still ? 1 : 1 - Math.exp(-dt / 48); let mv = 0; for (const n of ['yaw', 'pitch', 'D']) { const d = (to[n] - cam[n]) * e; cam[n] += d; mv += Math.abs(d); } for (let i = 0; i < 3; i++) { const d = (to.t[i] - cam.t[i]) * e; cam.t[i] += d; mv += Math.abs(d); } W.moving = mv > 1e-4 || !!spin[0];
      if (!still) { const q = 1 - Math.exp(-dt / 90), g = goal ? 1 : 0; let go = false; if (goal) { go = Math.abs(goal[0] - reach[0]) + Math.abs(goal[1] - reach[1]) > 0.5; reach[0] += (goal[0] - reach[0]) * q; reach[1] += (goal[1] - reach[1]) * q; } go = go || Math.abs(g - reach[2]) > 0.004; reach[2] = go ? reach[2] + (g - reach[2]) * q : g; soft = soft || (go && !off); }
      const fast = W.moving || (soft && !Soul.live) || !!W.wv, live = fast || soft || W.wake > 0 || FIRE.length > 0;
      if (fast ? now - prev > 12 : live ? now - prev > (gl ? 30 : 90) : !W.calm) { prev = now; if (!still) try { const b = Soul.pulse(now); W.beat = Soul.live ? (1 - b) ** 3 : 0; } catch (x) { W.beat = 0; } paint(now); W.paints++; if (each) each(W); W.calm = !live; }
      // busy: chi chiama go() da dentro al giro non ne deve prenotare un secondo, sennò i giri si sommano senza fine
      busy = false; if (!W.alive) return; if (live || !W.calm) raf = requestAnimationFrame(frame); else { last = 0; if (!off) raf = -setTimeout(() => { raf = W.alive ? requestAnimationFrame(frame) : 0; }, 300); }
    }, go = (W.go = () => { W.calm = false; if (!W.alive || busy) return; if (raf < 0) { clearTimeout(-raf); raf = 0; } if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }), stir = (W.stir = () => { woke = performance.now(); go(); });
    W.size = (a, b) => { const was = W.D0; w = a; h = b; k = Math.min(gl ? 1.5 : 1, devicePixelRatio || 1); cv.width = Math.round(a * k); cv.height = Math.round(b * k); fit(true); const low = b < 480, half = low ? 1.24 : 2.12; W.home = low ? [0.05, 0.12, 0] : [0.12, 0.98, 0]; W.D0 = half * me.FOV * Math.max(1, 1.15 / (a / b) * (low ? 1 : 0.62)); if (W.wv) wide(true); if (!W.turned) W.reset(true); else to.D *= W.D0 / was; go(); };
    W.reset = (now) => { spin = [0, 0]; W.turned = false; Object.assign(to, { yaw: 0.42, pitch: 0.1, D: W.D0, t: [...W.home] }); cam.yaw = Math.atan2(Math.sin(cam.yaw), Math.cos(cam.yaw)); if (now) Object.assign(cam, to, { t: [...to.t] }); go(); };
    W.turn = (dx, dy) => { W.turned = true; const s = 3.4 / Math.min(w, h); to.yaw += dx * s; to.pitch -= dy * s; W.hand = [dx * s, -dy * s]; limit(); stir(); };
    W.fling = (ms) => { spin = ms < 60 && W.hand ? W.hand.map((x) => clamp(x / 16, -0.004, 0.004)) : [0, 0]; W.hand = null; go(); }; W.stop = () => { spin = [0, 0]; };
    W.pan = (dx, dy) => { W.turned = true; const f = to.D / (me.FOV * h / 2), s = world([-dx * f, -dy * f, 0], to); to.t = to.t.map((x, i) => x + s[i]); limit(); go(); };
    // f > 1 = entra verso (x, y) in pixel, alla profondità del nodo più vicino; f < 1 = esce, tornando piano al centro
    W.zoom = (f, x = w / 2, y = h / 2, node) => {
      W.turned = true; const D = to.D, N = clamp(D / f, me.MIN, W.D0 * 1.35), g = 1 - N / D; if (f > 1) { let z = 0, best = 150; for (const p of node ? [node] : W.nodes || []) { const [a, b] = W.at(p), d = Math.hypot(a - x, b - y); if (node || d < best) { best = d; z = view(p, to)[2]; } } const s = node ? view(node, to) : [(x - w / 2) * (D - z) / (me.FOV * h / 2), (y - h / 2) * (D - z) / (me.FOV * h / 2), z], m = world([s[0] * g, s[1] * g, s[2] * Math.min(1, g * 2.5)], to); to.t = to.t.map((q, i) => q + m[i]); }
      else if (N > D) { const e = clamp((N - D) / Math.max(0.01, W.D0 - D), 0, 1); to.t = to.t.map((q, i) => q + (W.home[i] - q) * e); } to.D = N; limit(); stir();
    };
    W.close = () => { W.alive = false; if (raf < 0) clearTimeout(-raf); else cancelAnimationFrame(raf); cv.removeEventListener('webglcontextlost', lost); cv.removeEventListener('webglcontextrestored', back); Soul.letGo(gl, cv); gl = null; };
    W.lum = 0.35 + 0.65 * ripe; return W;
  },
};
