// ======================= Automix Soul: l'aspetto =======================
// Ogni Soul è fatta in modo suo: filamenti, rete di punti, nebulosa, orbite, nastri, sfere, circuiti o strati; con i suoi colori e la sua densità.
// Viene tutto dal codice della scheda (e da look, il tipo di struttura): la stessa Soul è uguale su ogni PC. Ogni parte può avere un aspetto diverso:
// con un Nodo preso da un amico (nodes.js) solo quella zona cambia, il resto resta com'è.
const Look = {
  N: 8, NAMES: ['filamenti', 'filamenti', 'rete', 'nebulosa', 'orbite', 'nastri', 'sfere', 'circuiti', 'strati'], // 0 = l'aspetto delle prime Soul
  PAL: ['3fa2ff 6276ff a080ff e270d6 ff6c5c ff9e42', '8a5cff b07cff d7a6ff 6e7bff f2e9ff ff7ad1', '35e0ff 7ff3ff c9fbff 3d8bff 86b4ff ffffff', 'b6ff3c 3cff9e 12d8c4 e9ff8a 2fae6b f6ffd6', 'ff3d3d ff7a2e ffb347 ffe08a ff4f81 fff1d0', 'ff2fa8 ff6fd0 c22bff 5b2bff ff8fae ffd6f2', 'ffc24a ffe29a d98a2b fff3cf ff8f5a b8743a', '3dffd0 ff7d6b 9affea ffb3a5 28b8a8 fff0ea', 'e9edf7 b8c2d9 8f9bb8 ff4155 ffffff 6f7a94', '7b2bff c8ff2f a566ff e6ff9a 4a1fd0 f4ffe0', '2fe6a7 38b6ff 9a6bff ff6fb5 6ff5cf c6d9ff', 'ff5fa2 5fe1ff ffe15f a78bff 7dffb0 ffffff', '1fd1b2 e08a4c 5ff0dc ffbd8a 13857a ffe6cf', '4a6bff ff4a6b 93a6ff ff93a6 d5dcff 2a3fd0'].map((s) => s.split(' ').map((x) => [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)))),
  GREY: [[128, 134, 150], [104, 110, 126], [150, 156, 172], [118, 124, 140], [92, 98, 114], [140, 146, 162]],
  ok(x) { return Number.isInteger(x) && x >= 0 && x <= this.N ? x : null; },
  // numeri a caso che escono sempre uguali dallo stesso testo
  rng(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return () => { h = (h + 0x6d2b79f5) >>> 0; let x = Math.imul(h ^ (h >>> 15), 1 | h); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; },
  turn([r, g, b], a) { const c = Math.cos(a), s = Math.sin(a), k = (1 - c) / 3, q = s * 0.57735; return [r * (c + k) + g * (k - q) + b * (k + q), r * (k + q) + g * (c + k) + b * (k - q), r * (k - q) + g * (k + q) + b * (c + k)].map((x) => Math.round(clamp(x, 0, 255))); },
  _m: new Map(),
  // l'aspetto di una scheda: k = struttura, pal = sei colori, shift e flip = quale colore a quale zona, den = quanto è fitta, sz = misura dei punti
  of(c) {
    const id = (c && c.id) || 'mixmafia', q = id + '|' + (c ? c.look : 0), m = this._m.get(q); if (m) return m;
    const a = this.rng(id); a(); a(); a(); const shift = (a() * 6) | 0, flip = a() < 0.5 ? 1 : 5, r = this.rng(id + '~'), own = 1 + ((r() * this.N) | 0), k = c ? this.ok(c.look) ?? own : 0, p = (r() * this.PAL.length) | 0, h = (r() - 0.5) * 0.56, den = 0.75 + r() * 0.5, sz = 0.88 + r() * 0.34;
    const o = k ? { q, k, pal: this.PAL[p].map((x) => this.turn(x, h)), shift, flip, den, sz } : { q, k: 1, pal: this.PAL[0], shift, flip, den: 1, sz: 1 }; if (this._m.size > 200) this._m.clear(); this._m.set(q, o); return o;
  },
  get off() { return this._off || (this._off = { q: 'off', k: 2, pal: this.GREY, shift: 0, flip: 1, den: 0.6, sz: 0.9, off: true }); },
  // il colore n di una zona
  at(L, zone, n = 0) { return L.pal[(L.shift + (zone % 6) * L.flip + n + 36) % 6]; },

  // la corteccia: dove finisce un punto con questa struttura. null = lì non c'è. a, b, c: tre numeri a caso, o = centro della zona
  skin(L, p, o, a, b, c) {
    const [x, y, z] = p, g = (v, s) => Math.round(v / s) * s; if (c > L.den / 1.3) return null;
    switch (L.k) {
      case 2: { if (a > 0.6) return null; const s = 0.135, q = [g(x, s), g(y, s), g(z, s)], j = Math.sin(q[0] * 91 + q[1] * 57 + q[2] * 33); return [q[0] + j * 0.03, q[1] + Math.cos(j * 40) * 0.03, q[2], 1.25]; }
      case 3: { const f = 0.62 + 0.52 * a ** 0.7; return [x * f, y * f, z * f, 0.8]; }
      case 4: { const d = Math.hypot(x - o[0], y - o[1], z - o[2]) / 0.1; return Math.abs((d % 1) - 0.5) < 0.17 ? [x, y, z, 1.6] : null; }
      case 5: { const s = Math.sin((x * 0.8 + y) * 21 + 2.4 * Math.sin(3.4 * z + 2.2 * x)); return s > 0.35 ? [x, y, z, 1.35] : null; }
      case 6: { const s = 0.2, r0 = g(y, s), h = (Math.round(y / s) & 1) * s / 2, w = [g(x - h, s) + h, r0, g(z, s)], j = Math.sin(w[0] * 71 + w[1] * 37 + w[2] * 53), u = 2 * b - 1, f = a * 6.283, r = Math.sqrt(1 - u * u) * 0.062, q = [w[0] * 0.94 + j * 0.05, w[1] * 0.94 + Math.cos(j * 50) * 0.05, w[2] * 0.94]; return Math.hypot(x - q[0], y - q[1], z - q[2]) > 0.13 ? null : [q[0] + r * Math.cos(f), q[1] + r * Math.sin(f), q[2] + u * 0.062, 1.35]; }
      case 7: { const s = 0.105; return a < 0.4 ? [x, g(y, s), g(z, s), 1.3] : a < 0.8 ? [g(x, s), y, g(z, s), 1.3] : [g(x, s), g(y, s), g(z, s), 1.8]; }
      case 8: return [x * 1.01, g(y, 0.088), z * 1.01, 1.35];
      default: return [x, y, z, 1];
    }
  },

  // un ciuffo attorno a un punto, grande R, con circa n fili o punti: la stessa struttura a ogni ingrandimento. T: { wire, line, dot } di soul3d.js
  burst(L, T, o, R, n, c, c2, z, lv, { al = 0.3, inside = null, wh = [226, 232, 255] } = {}) {
    const { wire, line, dot, rnd } = T, at = (d, r) => [o[0] + d[0] * r, o[1] + d[1] * r, o[2] + d[2] * r], ball = () => { const v = rnd() * 2 - 1, f = rnd() * 6.283, q = Math.sqrt(1 - v * v); return [q * Math.cos(f), q * Math.sin(f), v]; }, ok = (p) => !inside || inside(p), big = R > 0.25, s = L.sz, pick = () => (rnd() < 0.3 ? c2 : c); n = Math.round(n * L.den); if (T.set) T.set(o, L.k); // da qui ogni punto sa a quale ciuffo appartiene: la scheda video lo muove secondo la struttura
    // tratto spezzato lungo una serie di punti, saltando quelli fuori
    const path = (P, k, a, ph = rnd()) => { for (let i = 1; i < P.length; i++) if (ok(P[i - 1]) && ok(P[i])) line(P[i - 1], P[i], k, a, z, lv, (i - 1) / (P.length - 1), i / (P.length - 1), ph); };
    if (L.k === 2) { // rete: punti a distanze simili, ognuno unito ai più vicini
      const m = Math.min(big ? 210 : 46, Math.round(n * 0.5) + 8), V = []; for (let i = 0; i < m; i++) { const p = at(ball(), R * (0.25 + 0.75 * rnd() ** 0.6)); if (ok(p)) V.push(p); }
      V.forEach((p, i) => { const k = pick(); dot(p, i % 4 ? k : wh, 0.85, (big ? 2.7 : 2.1) * s, z, lv); V.map((q, j) => [j === i ? 9 : Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), q]).sort((a, b) => a[0] - b[0]).slice(0, 3).forEach(([, q]) => line(p, q, k, al * 1.15, z, lv, 0, 1, rnd())); });
    } else if (L.k === 3) { // nebulosa: polvere fitta al centro e veli di luce
      for (let i = 0; i < n * (big ? 7 : 3); i++) { const d = ball(), r = R * 1.1 * rnd() ** 1.25, p = at([d[0], d[1] * 0.8 + Math.sin(d[0] * 4) * 0.2, d[2]], r); if (ok(p)) dot(p, rnd() < 0.08 ? wh : pick(), 0.5, (0.9 + rnd() * 1.5) * s, z, lv); }
      for (let i = 0; i < (big ? 9 : 4); i++) { const p = at(ball(), R * 0.6 * rnd()); if (ok(p)) dot(p, i % 2 ? c : c2, big ? 0.2 : 0.13, (big ? 120 : 26) * (0.6 + rnd() * 0.8), z, lv); } for (let i = 0; i < n * 0.12; i++) { const p = at(ball(), R * (0.5 + 0.6 * rnd())); if (ok(p)) wire(o, p, pick(), al * 0.4, z, lv, 8, 0.5); }
    } else if (L.k === 4) { // orbite: anelli su pochi piani, con qualche elettrone
      const m = Math.max(5, Math.round(n / (big ? 15 : 8))), ax = [0, 1, 2].map(() => { const f = rnd() * 6.283, t = 0.3 + rnd() * 1.2; return [[Math.cos(f), 0, Math.sin(f)], [-Math.sin(f) * Math.cos(t), Math.sin(t), Math.cos(f) * Math.cos(t)]]; });
      for (let i = 0; i < m; i++) { const [u, v] = ax[i % 3], r = R * (0.18 + 0.86 * (i + 1) / m), e = 1 - 0.35 * (i % 3) / 3, N = big ? 40 : 20, P = []; for (let j = 0; j <= N; j++) { const f = j / N * 6.283; P.push([0, 1, 2].map((k) => o[k] + (u[k] * Math.cos(f) + v[k] * Math.sin(f) * e) * r)); } const k = i % 3 === 1 ? c2 : c; path(P, k, al * 1.25); for (let j = 0; j < 2; j++) { const p = P[(rnd() * N) | 0]; if (ok(p)) dot(p, wh, 0.9, (big ? 3 : 2.2) * s, z, lv); } }
    } else if (L.k === 5) { // nastri: otto aperti fatti di fili vicini
      const m = Math.max(3, Math.round(n / (big ? 45 : 22))); for (let i = 0; i < m; i++) { const f = i / m * 3.1416 + rnd() * 0.3, t = rnd() * 6.283, r = R * (0.75 + 0.5 * rnd()), N = big ? 48 : 40, k = pick(); for (let w = 0; w < (big ? 7 : 4); w++) { const P = [], q = 1 - w * 0.045; for (let j = 0; j <= N; j++) { const a = j / N * 6.283, d = 1 + Math.sin(a) ** 2, x = Math.cos(a) / d * r * q, y = Math.sin(a) * Math.cos(a) / d * r * 1.25 * q, h = Math.sin(a + t) * R * 0.16 + w * 0.006; P.push([o[0] + x * Math.cos(f) - y * Math.sin(f) * 0.6 + h * 0.3, o[1] + x * Math.sin(f) * 0.8 + y * Math.cos(f), o[2] + h + y * 0.5 + x * Math.sin(t) * 0.5]); } path(P, w % 3 ? k : c2, al * 0.8, (i * 0.37 + w * 0.01) % 1); } }
    } else if (L.k === 6) { // sfere: tanti soffioni appesi a un filo
      const m = Math.max(3, Math.round(n / (big ? 15 : 12))); for (let i = 0; i < m; i++) { const p = at(ball(), R * (0.35 + 0.65 * rnd())), r = R * (big ? 0.1 + 0.1 * rnd() : 0.16 + 0.14 * rnd()), k = pick(), h = rnd(); if (!ok(p)) continue; wire(o, p, k, al * 0.8, z, lv, 6, 0.18, h); dot(p, wh, 0.9, 3 * s, z, lv); for (let j = 0; j < (big ? 26 : 12); j++) { const d = ball(), e = [p[0] + d[0] * r, p[1] + d[1] * r, p[2] + d[2] * r]; line(p, e, k, al * 0.55, z, lv, 0, 1, h); dot(e, k, 0.85, (big ? 2.1 : 1.6) * s, z, lv); } }
    } else if (L.k === 7) { // circuiti: piste ad angolo retto con le piazzole
      const g = R / 6; for (let i = 0; i < n * 0.34; i++) { let p = [...o], ax = (rnd() * 3) | 0; const P = [p], k = pick(); for (let j = 0; j < 5; j++) { const q = [...p]; q[ax] += (rnd() < 0.5 ? -1 : 1) * g * (1 + ((rnd() * 3) | 0)); if (Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]) > R * 1.15) continue; P.push(q); if (ok(q) && rnd() < 0.7) dot(q, rnd() < 0.2 ? wh : k, 0.85, (big ? 2.5 : 1.9) * s, z, lv); p = q; ax = (ax + 1 + ((rnd() * 2) | 0)) % 3; } path(P, k, al * 0.95); }
    } else if (L.k === 8) { // strati: fette orizzontali, come una scansione
      const m = big ? 11 : 6; for (let i = 0; i < m; i++) { const y = 1.9 * ((i + 0.5) / m - 0.5), q = Math.sqrt(1 - y * y), k = i % 3 ? c : c2; for (const e of big ? [1, 0.8, 0.58, 0.34] : [1, 0.55]) { const N = Math.max(10, Math.round((big ? 46 : 18) * q * e)), P = []; for (let j = 0; j <= N; j++) { const f = j / N * 6.283, w = 1 + 0.09 * Math.sin(f * 3 + i); P.push([o[0] + Math.cos(f) * q * e * w * R, o[1] + y * R * 0.9, o[2] + Math.sin(f) * q * e * w * R]); } const ph = rnd(); for (let j = 1; j <= N; j++) if (ok(P[j]) && ok(P[j - 1])) { if (j % 4) line(P[j - 1], P[j], k, al * 0.8, z, lv, (j - 1) / N, j / N, ph); else dot(P[j], rnd() < 0.15 ? wh : k, 0.85, 1.9 * s, z, lv); } } }
    } else for (let i = 0; i < n; i++) { const p = at(ball(), R * (0.25 + 0.75 * rnd())); if (ok(p)) wire(o, p, c, al, z, lv, big ? 8 : 4, 0.12, rnd(), 2 * s, rnd() < 0.25 ? c2 : c); }
    if (T.set) T.set();
  },

  // un campione piccolo della struttura, per l'elenco dei Nodi
  chip(cv, L, zone) {
    const S = 34, k = Math.min(2, Math.max(1.5, devicePixelRatio || 1)); cv.width = cv.height = S * k; const g = cv.getContext('2d'), h = S * k / 2, M = h * 0.86, rnd = this.rng(L.q + zone), css = (c, a) => `rgba(${c.map(Math.round)},${a})`, to = (p) => [h + p[0] * M, h + p[1] * M]; g.lineWidth = k * 0.7; g.globalCompositeOperation = 'lighter';
    const T = { rnd, line: (a, b, c, al) => { g.strokeStyle = css(c, Math.min(1, al * 2.1)); g.beginPath(); g.moveTo(...to(a)); g.lineTo(...to(b)); g.stroke(); }, dot: (p, c, a, s) => { const [x, y] = to(p); if (s > 9) { g.globalAlpha = 0.3; g.drawImage(Soul.halo(c.map(Math.round)), x - h * 0.7, y - h * 0.7, h * 1.4, h * 1.4); g.globalAlpha = 1; } else { g.fillStyle = css(c, a); const r = Math.max(1, s * 0.5 * k); g.fillRect(x - r / 2, y - r / 2, r, r); } } };
    T.wire = (a, b, c, al, z, lv, n, q, ph, end) => { const m = [0, 1].map((i) => (a[i] + b[i]) / 2 + (rnd() - 0.5) * 0.35); g.strokeStyle = css(c, Math.min(1, al * 1.7)); g.beginPath(); g.moveTo(...to(a)); g.quadraticCurveTo(...to(m), ...to(b)); g.stroke(); if (end) T.dot(b, c, 0.9, end); };
    this.burst({ ...L, den: 1 }, T, [0, 0, 0], 0.94, L.k === 3 ? 30 : 38, this.at(L, zone), this.at(L, zone, 1), 0, 0, { al: 0.34 });
  },
};
