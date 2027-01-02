// ======================= La galassia della DJ Soul: nuvole di puntini, fili e luci in WebGL =======================
// Riceve i dati già contati (djsoul.js) e li disegna in tre modi: per genere (nuvole organiche, come cellule), per BPM (una spirale, dal lento al centro
// al veloce sul bordo) e per tonalità (la ruota Camelot). Ogni puntino ha un posto in tutte e tre le viste e ci viaggia da solo: lo fa la scheda video.
// Ogni polvere appartiene a un brano: dove è più fitta, lì hai suonato di più. La camera la muove solo chi guarda, la materia invece non sta mai ferma:
// le cellule girano su se stesse e respirano, nella spirale ogni puntino batte al suo BPM, sulla ruota una luce passa da una tonalità alla vicina, e da
// un brano parte una scintilla che corre davvero verso quello che ci hai messo dopo.
const Galaxy = {
  FOV: 3.17, MORPH: 1000, DUST: 34000, FAINT: 2600, STRANDS: 1500,
  RGB: [[122, 104, 255], [226, 92, 206], [255, 112, 88], [70, 176, 255], [255, 176, 84], [62, 214, 190], [186, 150, 255], [214, 222, 244]], GREY: [128, 134, 156], WH: [232, 236, 255],
  CAM: [{ yaw: 0.32, pitch: 0.16 }, { yaw: 0.5, pitch: 0.92 }, { yaw: 0.16, pitch: 0.12 }],
  // dove sta adesso un punto p della vista v. I = [cellula, cellula d'arrivo, posto lungo il filo], C = le cellule, k = quanto è viva. Gli stessi conti li
  // fa la scheda video (VS): da qui le etichette e il mouse sanno dov'è il loro brano
  move(p, v, I, C, T, k) {
    let [x, y, z] = p; const S = Math.sin, sm = (a, b, q) => { const c = clamp((q - a) / (b - a), 0, 1); return c * c * (3 - 2 * c); }, turn = (a, b, f) => [a * Math.cos(f) - b * S(f), a * S(f) + b * Math.cos(f)];
    if (v === 0 && I && I[0] >= 0) {
      const cell = (g) => { const c = C[g], q = [x - c[0], y - c[1], z - c[2]], l = Math.hypot(...q), R = l / c[3], n = 1 - sm(1.35, 2.6, R), f = k * n * (0.2 * S(T * 0.3 + g * 2) + 0.05 * S(T * 0.52 - R * 1.2 + g)), m = 1 + k * n * (0.022 * S(T * 0.85 + g * 1.7)), [a, b] = turn(q[0], q[2], f); return [c[0] + a * m, c[1] + q[1] * m, c[2] + b * m]; };
      const a = cell(I[0]); if (I[1] !== I[0]) { const b = cell(I[1]), u = I[2] * I[2] * (3 - 2 * I[2]); [x, y, z] = a.map((i, j) => i + (b[j] - i) * u); } else [x, y, z] = a;
    } else if (v === 1) { const R = Math.hypot(x, z); y += k * 0.03 * S(R * 1.8 - T * 1.1) * Math.min(1, R); [x, z] = turn(x, z, k * (0.09 * S(T * 0.28))); }
    else if (v === 2) {
      const R = Math.hypot(x, y), f = Math.atan2(x, -y); if (I && I[0] >= 0) { const n = Math.floor(f / 0.5235988 + 0.5), c = R < 1.64 ? 1.28 : 2, cx = S(n * 0.5235988) * c, cy = -Math.cos(n * 0.5235988) * c, qx = x - cx, qy = y - cy, l = Math.hypot(qx, qy), e = 1 - sm(0.18, 0.33, l), [a, b] = turn(qx, qy, k * e * (0.24 * S(T * 0.55 + n * 1.7 + c))); x = cx + a; y = cy + b; } z += k * 0.035 * S(f * 2 - T * 0.9) * Math.min(1, R);
    }
    const A = 0.01 * k; return [x + A * (S(y * 2.3 + T * 0.9) + 0.6 * S(z * 3.1 - T * 0.7)), y + A * S(x * 2.1 + T * 0.8 + z * 1.9), z + A * (S(x * 1.9 - T * 0.75) + 0.6 * S(y * 2.9 + T * 1.05))];
  },
  rng(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; },
  mix(a, b, k) { return a.map((x, i) => x + (b[i] - x) * k); },
  ease(k) { const x = clamp(k * 1.6 - 0.3, 0, 1); return x * x * (3 - 2 * x); }, // lo stesso conto dello shader per i nodi e i fili

  // dove stanno le nuvole dei generi: le grandi al centro, chi si passa spesso la palla più vicino, mai una dentro l'altra
  place(G, ways, rnd) {
    const n = G.length; G.forEach((g, i) => { const f = i * 2.4 + 0.6, r = i ? 0.8 + i * 0.22 : 0; g.R = 0.36 + 0.92 * Math.sqrt(g.share); g.at = [Math.cos(f) * r * 1.4, Math.sin(f) * r, (rnd() - 0.5) * 1.2]; });
    for (let k = 0; k < 260; k++) {
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = G[i], b = G[j], d = [0, 1, 2].map((x) => b.at[x] - a.at[x]), l = Math.hypot(...d) || 0.01, min = (a.R + b.R) * 1.22, pull = 0.012 * Math.min(1, (ways.get(i + '>' + j) || 0) * 6), f = l < min ? (min - l) * 0.24 : -(l - min) * (0.01 + pull);
        for (let x = 0; x < 3; x++) { const m = d[x] / l * f; a.at[x] -= m * b.R / (a.R + b.R); b.at[x] += m * a.R / (a.R + b.R); }
      }
      for (const g of G) { g.at[1] *= 0.985; g.at[2] *= 0.97; g.at[0] *= 0.996; }
    }
    const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const g of G) for (let x = 0; x < 3; x++) { lo[x] = Math.min(lo[x], g.at[x] - g.R); hi[x] = Math.max(hi[x], g.at[x] + g.R); }
    for (const g of G) g.at = g.at.map((v, x) => v - (lo[x] + hi[x]) / 2); return n ? [(hi[0] - lo[0]) / 2, (hi[1] - lo[1]) / 2] : [1, 1];
  },

  // data: { genres: [{ name, n, share }], tracks: [{ g, n, bpm, num, let }], pairs: [{ a, b, n }], faint: [{ g, bpm, num, let }] }
  body(data) {
    const G = data.genres, T = data.tracks, me = this, rnd = this.rng(G.map((g) => g.name).join('|') + T.length), gs = () => (rnd() + rnd() + rnd() + rnd() - 2) * 0.86, WH = this.WH, top = Math.max(1, ...T.map((t) => t.n));
    const ways = new Map(); for (const p of data.pairs) { const a = T[p.a].g, b = T[p.b].g; if (a !== b) { const k = Math.min(a, b) + '>' + Math.max(a, b); ways.set(k, (ways.get(k) || 0) + p.n / Math.max(1, data.pairs.length)); } } const ext = this.place(G, ways, rnd);
    G.forEach((g, i) => { g.c = g.c || me.RGB[i % me.RGB.length]; g.s = [rnd() * 6, rnd() * 6, rnd() * 6]; });
    const ball = () => { const z = rnd() * 2 - 1, f = rnd() * 6.283, q = Math.sqrt(1 - z * z); return [q * Math.cos(f), q * Math.sin(f), z]; };
    // la forma di una nuvola: una cellula, mai una palla perfetta
    const lobe = (g, d) => 1 + 0.17 * Math.sin(d[0] * 2.6 + g.s[0]) + 0.13 * Math.sin(d[1] * 3.4 + g.s[1] + d[2]) + 0.08 * Math.sin(d[2] * 5.2 + g.s[2] + d[0] * 3), inG = (g, d, r) => { const k = g.R * r * lobe(g, d); return [g.at[0] + d[0] * k, g.at[1] + d[1] * k, g.at[2] + d[2] * k]; };
    const B = [...T, ...data.faint].map((t) => t.bpm).filter((b) => b > 0), lo = B.length ? Math.min(...B) - 3 : 80, hi = Math.max(lo + 40, B.length ? Math.max(...B) + 3 : 140);
    const atBpm = (b, dr = 0, dy = 0) => { const s = b > 0 ? clamp((b - lo) / (hi - lo), 0, 1.02) : 0, th = s * 10.4 + 2.6, r = (b > 0 ? 0.42 + 1.9 * s : 0.12) + dr; return [Math.cos(th) * r, dy, Math.sin(th) * r]; };
    const atKey = (t, o) => { if (!t.num) return o.map((x) => x * 1.6); const f = (t.num - 1) / 6 * Math.PI, r = t.let === 'B' ? 2 : 1.28; return [Math.sin(f) * r + o[0], -Math.cos(f) * r + o[1], o[2]]; }, KEY = new Map(); T.forEach((t) => { if (t.num) KEY.set(t.num + t.let, (KEY.get(t.num + t.let) || 0) + t.n); }); const kTop = Math.max(1, ...KEY.values()), cell = (t) => 0.1 + 0.17 * Math.sqrt((KEY.get(t.num + t.let) || 0) / kTop);
    // i brani: i più suonati verso il nucleo della loro nuvola
    const rank = G.map((_, i) => T.map((t, k) => [t.n, k]).filter(([, k]) => T[k].g === i).sort((a, b) => b[0] - a[0]).map((x) => x[1]));
    rank.forEach((L, i) => L.forEach((k, j) => { const t = T[k], f = L.length > 1 ? j / (L.length - 1) : 0, d = ball(), c = cell(t); t.k = Math.sqrt(t.n / top) * (data.night ? clamp(3.2 / Math.sqrt(T.length), 0.42, 0.8) : 1); t.P = [inG(G[i], d, 0.2 + 0.68 * Math.sqrt(f)), atBpm(t.bpm, gs() * 0.1, gs() * 0.09), atKey(t, [gs() * c, gs() * c, gs() * c])]; }));
    // due strati: punti D e linee L. Per ogni vertice il posto nelle tre viste, colore, [posto lungo il filo, fase, forza, misura] e di chi è
    // scritti dritti in memoria, che si allarga da sola: con centomila punti le liste normali tenevano ferma l'app mentre si apriva
    const room = (S, m) => { const f = (o, k, C = Float32Array) => { const x = new C(m * k); if (o) x.set(o); return x; }; S.p = [0, 1, 2].map((i) => f(S.p && S.p[i], 3)); S.a = f(S.a, 7); S.i = f(S.i, 3); S.o = f(S.o, 1, Int32Array); S.m = m; }, layer = (m) => { const S = { n: 0 }; room(S, m); return S; }, D = layer(49152), L = layer(65536), put = (S, P, c, u, ph, al, s, o) => {
      if (S.n === S.m) room(S, S.m * 2); const n = S.n++, j = n * 3, k = n * 7, a = S.a, I = S.i; for (let i = 0; i < 3; i++) { const p = S.p[i], q = P[i]; p[j] = q[0]; p[j + 1] = q[1]; p[j + 2] = q[2]; }
      a[k] = c[0] / 255; a[k + 1] = c[1] / 255; a[k + 2] = c[2] / 255; a[k + 3] = u; a[k + 4] = ph; a[k + 5] = al; a[k + 6] = s; S.o[n] = o; let g = own, e = own; if (o >= 1e6) { const q = data.pairs[o - 1e6]; g = T[q.a].g; e = T[q.b].g; } else if (o >= 0) g = e = T[o].g; else if (o < -1) g = e = -2 - o; I[j] = g; I[j + 1] = e; I[j + 2] = u < 0 ? 0 : u > 1 ? 1 : u;
    }, dot = (P, c, al, s, o) => put(D, P, c, -1, rnd(), al, s, o); let own = -1; // own: la cellula della polvere di nessuno
    const three = (f) => [f(0), f(1), f(2)], add = (p, k) => p.map((x) => x + gs() * k);
    // un filo = n+1 punti in fila; L.x dice quali unire a due a due, così ogni punto si conta una volta sola e non due
    const X = []; const wire = (A, M, Z, c, c2, al, n, o, ph = rnd()) => { for (let i = 0; i <= n; i++) { const u = i / n, w = 1 - u, P = three((v) => [0, 1, 2].map((x) => { const m = M[v]; return m.length === 2 ? w * w * w * A[v][x] + 3 * w * w * u * m[0][x] + 3 * w * u * u * m[1][x] + u * u * u * Z[v][x] : w * w * A[v][x] + 2 * w * u * m[x] + u * u * Z[v][x]; })), k = me.mix(c, c2, u); if (i) X.push(L.n - 1, L.n); put(L, P, k, u, ph, al, 1, o); } };
    const wt = G.map((g) => g.share ** 0.7), ws = wt.reduce((a, b) => a + b, 0) || 1;
    G.forEach((g, i) => {
      const mine = rank[i]; if (!mine.length) return; const cum = []; let sum = 0; for (const k of mine) cum.push((sum += T[k].n)); const pick = () => { const r = rnd() * sum; let a = 0, b = cum.length - 1; while (a < b) { const m = (a + b) >> 1; if (cum[m] < r) a = m + 1; else b = m; } return mine[a]; };
      const near = me.RGB[(i + 1) % 6], tone = () => { const r = rnd(); return r < 0.13 ? WH : r < 0.3 ? me.mix(g.c, near, 0.75) : me.mix(g.c, WH, rnd() * 0.28); }, n = Math.round(me.DUST * wt[i] / ws * Math.min(1, (data.night ? 0.5 : 0.35) + sum / 160));
      for (let j = 0; j < n; j++) {
        const k = pick(), t = T[k], d = ball(), r = rnd(), skin = Math.sin(d[0] * 5 + g.s[1]) + Math.sin(d[1] * 6 + g.s[2]) + Math.sin(d[2] * 5 + g.s[0]) > -0.5, c = cell(t) * 1.25;
        // polpa rada, membrana a chiazze, un velo che si perde fuori
        const rr = r < 0.46 ? rnd() ** 0.55 * 0.94 : r < 0.86 && skin ? 0.97 + gs() * 0.05 : 0.98 + Math.abs(gs()) * 0.42, edge = r >= 0.46 && r < 0.86 && skin;
        dot([inG(g, d, rr), atBpm(t.bpm ? t.bpm + gs() * 3.4 : 0, gs() * 0.2, gs() * 0.11), atKey(t, [gs() * c, gs() * c, gs() * c])], tone(), (edge ? 1.5 : 1.05) * (0.45 + rnd() * 0.75), 1.75 + rnd() ** 3 * 1.2, k);
      }
      // nebbia di colore e nucleo
      for (let j = 0; j < 6; j++) { const t = T[pick()]; dot([inG(g, ball(), 0.45 * rnd()), t.P[1], t.P[2]], g.c, 0.06, 150 + 190 * g.R, -2 - i); }
      dot([g.at, T[mine[0]].P[1], T[mine[0]].P[2]], g.c, 0.5, 46 + 60 * g.R, -2 - i);
      // i raggi dal nucleo alla membrana, come un soffione
      for (let j = 0, m = Math.round(70 + 330 * Math.sqrt(g.share)); j < m; j++) { const k = pick(), t = T[k], d = ball(), e = inG(g, d, 0.86 + rnd() * 0.2), Q = three((v) => (v ? add(t.P[v], 0.1) : e)); wire([g.at, t.P[1], t.P[2]], three((v) => (v ? add(t.P[v], 0.06) : add(me.mix(g.at, e, 0.5), 0.09 * g.R))), Q, g.c, me.mix(g.c, near, 0.4), 0.052, 6, k); dot(Q, WH, 0.8, 1.9, k); }
    });
    T.forEach((t, k) => {
      const g = G[t.g], c = me.mix(g.c, WH, 0.18); for (let j = 0, m = Math.round(6 + 34 * t.k); j < m; j++) { const q = 0.02 + 0.055 * t.k, o = [gs() * q, gs() * q, gs() * q]; dot(three((v) => t.P[v].map((x, i) => x + o[i])), rnd() < 0.3 ? WH : c, 0.7, 1.3 + rnd(), k); }
      if (t.k > 0.32 || T.length < 140) dot(t.P, g.c, 0.26 + 0.4 * t.k, 13 + 40 * t.k, k); dot(t.P, WH, 0.95, 3.2 + 6.5 * t.k, k);
    });
    // la libreria mai suonata: puntini freddi attorno alla nuvola del loro genere
    data.faint.forEach((t) => { const g = G[t.g], d = ball(), c = 0.24; own = g ? t.g : -1; dot([g ? inG(g, d, T.length ? 1.02 + rnd() * 0.42 : 0.1 + rnd() ** 0.6) : d.map((x) => x * (1.7 + rnd())), atBpm(t.bpm, gs() * 0.22, gs() * 0.16), atKey(t, [gs() * c, gs() * c, gs() * c])], T.length || !g ? me.GREY : me.mix(me.GREY, g.c, 0.45), T.length ? 0.6 : 1.3, T.length ? 1.6 : 2.6, -1); });
    // prima della prima serata: le cellule ci sono già, spente
    if (!T.length) { const S = G.length ? G : [{ R: 1.1, at: [0, 0, 0], s: [1, 2, 3], c: me.GREY, share: 1 }]; for (const g of S) for (let j = (own = G.indexOf(g), 0), n = Math.round(2000 + 11000 * g.share); j < n; j++) { const d = ball(), p = inG(g, d, rnd() < 0.5 ? 0.97 + gs() * 0.05 : rnd() ** 0.55); dot([p, atBpm(lo + rnd() * (hi - lo), gs() * 0.2, gs() * 0.1), atKey({ num: 1 + ((rnd() * 12) | 0), let: rnd() < 0.5 ? 'A' : 'B' }, [gs() * 0.2, gs() * 0.2, gs() * 0.2])], me.mix(me.GREY, g.c, 0.5), 1.3, 2.1, -1); } }
    own = -1; for (let j = 0; j < 900; j++) { const d = ball(), r = 2.6 + rnd() * 3.4, p = d.map((x) => x * r); dot([p, p, p], me.GREY, 0.3, 1.2, -1); }
    // la spirale e la ruota si leggono anche dove non hai suonato: una traccia sottile, raccolta nel buio nelle altre viste
    const faded = (v, p) => three((x) => (x === v ? p : p.map((y) => y * 40))), GUIDE = [150, 158, 190];
    for (let j = 0; j < 2600; j++) dot(faded(1, atBpm(lo + (hi - lo) * j / 2600, gs() * (j % 3 ? 0.13 : 0.012), gs() * (j % 3 ? 0.06 : 0.01))), GUIDE, j % 3 ? 0.75 : 1.2, 1.7, -1);
    for (const r of [1.28, 2]) for (let j = 0; j < 520; j++) { const f = j / 520 * 6.283; dot(faded(2, [Math.sin(f) * r, -Math.cos(f) * r, 0]), GUIDE, 1, 1.6, -1); }
    // i passaggi fatti davvero: più volte = più fili insieme. Tra due nuvole corrono in fascio
    const P = data.pairs, tot = P.reduce((s, p) => s + Math.min(7, 1 + p.n * 1.5), 0), thin = Math.min(1, me.STRANDS / Math.max(1, tot));
    P.forEach((p, i) => {
      const a = T[p.a], b = T[p.b], ga = G[a.g], gb = G[b.g], m = Math.max(1, Math.round(Math.min(7, 1 + p.n * 1.5) * thin)), al = Math.min(0.5, 0.13 + 0.09 * p.n), far = a.g !== b.g;
      for (let j = 0; j < m; j++) {
        const w = 0.03 + 0.03 * j, M = [far ? [add(me.mix(a.P[0], me.mix(ga.at, gb.at, 0.36), 0.8), w * 1.6), add(me.mix(b.P[0], me.mix(ga.at, gb.at, 0.64), 0.8), w * 1.6)] : add(me.mix(me.mix(a.P[0], b.P[0], 0.5), ga.at, 0.35), w * 2.4), add(me.mix(a.P[1], b.P[1], 0.5), w).map((x, y) => (y === 1 ? x - 0.16 - 0.24 * Math.hypot(...a.P[1].map((q, z) => q - b.P[1][z])) : x)), add(me.mix(a.P[2], b.P[2], 0.5).map((x) => x * 0.42), w * 2)];
        wire(a.P, M, b.P, ga.c, gb.c, al, far ? 18 : 12, 1e6 + i);
      }
    });
    const done = (S) => ({ p: S.p.map((x) => x.slice(0, S.n * 3)), a: S.a.slice(0, S.n * 7), i: S.i.slice(0, S.n * 3), o: S.o.slice(0, S.n), n: S.n });
    T.forEach((t) => { t.P.i = [t.g, t.g, 0]; }); const cells = G.map((g) => [...g.at, g.R]);
    const ticks = []; for (let b = Math.ceil(lo / 10) * 10, st = hi - lo > 70 ? 20 : 10; b <= hi; b += 10) if (b % st === 0) ticks.push({ v: 1, k: String(b), p: atBpm(b, 0.24) }); for (let i = 1; i < 13; i++) for (const l of 'AB') { const r = l === 'B' ? 1.19 : 0.7; ticks.push({ v: 2, k: i + l, p: atKey({ num: i, let: l }, [0, 0, 0]).map((x) => x * r), off: !KEY.has(i + l) }); }
    // il posto di un brano che qui non è ancora un punto (mai suonato, o in onda da meno di 20 secondi): lo stesso che avrebbe, sempre uguale per lo stesso brano
    const spot = (t, key) => { const R = me.rng(key), b3 = () => R() * 2 - 1, d = (() => { const z = b3(), f = R() * 6.283, q = Math.sqrt(1 - z * z); return [q * Math.cos(f), q * Math.sin(f), z]; })(), g = G[t.g], o = [b3() * 0.1, b3() * 0.1, b3() * 0.1], P = [g ? inG(g, d, 0.55 + 0.3 * R()) : [0, -ext[1] * 0.9, 0], atBpm(t.bpm, o[0], o[1]), atKey(t, o)]; P.i = g ? [t.g, t.g, 0] : [-1, -1, 0]; return P; };
    const fili = done(L); fili.x = new (L.n < 65536 ? Uint16Array : Uint32Array)(X);
    return { D: done(D), L: fili, spot, ticks, cells, span: [lo, hi], ext: [ext, [2.3, 1.66], [2.4, 2.4]] };
  },

  VS: `attribute vec3 p,q,c;attribute vec4 a;attribute float w0,w1;attribute vec3 i;uniform vec4 cg[12];uniform vec4 fi[4];uniform vec3 ha;uniform vec4 vw;uniform vec2 sp,wk;uniform vec4 r,s,g;uniform vec4 t;uniform vec3 e;uniform vec2 l;uniform float bo;varying vec4 k;
vec2 tn(vec2 q,float f){return vec2(q.x*cos(f)-q.y*sin(f),q.x*sin(f)+q.y*cos(f));}
vec3 cell(vec3 p,float G){vec4 c=cg[int(G+.5)];float T=s.x;vec3 q=p-c.xyz;float l=length(q),R=l/c.w,n=1.-smoothstep(1.35,2.6,R);float f=vw.z*n*(.2*sin(T*.3+G*2.)+.05*sin(T*.52-R*1.2+G)),m=1.+vw.z*n*.022*sin(T*.85+G*1.7);q.xz=tn(q.xz,f);return c.xyz+q*m;}
vec3 mov(vec3 p,float v){float T=s.x,k=vw.z;if(v<.5){if(i.x>-.5){vec3 a=cell(p,i.x);if(abs(i.y-i.x)>.5)a=mix(a,cell(p,i.y),i.z*i.z*(3.-2.*i.z));p=a;}}
else if(v<1.5){float R=length(p.xz);p.y+=k*.03*sin(R*1.8-T*1.1)*min(1.,R);p.xz=tn(p.xz,k*(.09*sin(T*.28)));}
else{float R=length(p.xy),f=atan(p.x,-p.y);if(i.x>-.5){float n=floor(f/.5235988+.5),c=R<1.64?1.28:2.;vec2 C=vec2(sin(n*.5235988),-cos(n*.5235988))*c,q=p.xy-C;float l=length(q);p.xy=C+tn(q,k*(1.-smoothstep(.18,.33,l))*(.24*sin(T*.55+n*1.7+c)));}p.z+=k*.035*sin(f*2.-T*.9)*min(1.,R);}
float A=.01*k;return p+A*vec3(sin(p.y*2.3+T*.9)+.6*sin(p.z*3.1-T*.7),sin(p.x*2.1+T*.8+p.z*1.9),sin(p.x*1.9-T*.75)+.6*sin(p.y*2.9+T*1.05));}
void main(){float P=a.y,N=(a.x<0.&&a.w<3.)?P:.5,K=clamp(e.x*1.6-N*.6,0.,1.);K=K*K*(3.-2.*K);vec3 o;if(e.x>=1.)o=mov(q,vw.y);else o=mix(mov(p,vw.x),mov(q,vw.y),K);float S=sin(K*3.1416),fl=0.,tk=0.,gr=0.,sm=(a.x>=0.||a.w<3.)?1.:0.;
if(a.x<0.&&a.w<3.){o+=S*.5*vec3(sin(o.y*2.3+P*6.),sin(o.z*2.7+P*9.),sin(o.x*2.1+P*4.));o+=.011*vec3(sin(s.x*.5+o.y*5.+P*3.),sin(s.x*.43+o.z*5.+P*5.),sin(s.x*.47+o.x*5.));}
else if(a.x>=0.&&g.z<.5)o+=S*.22*sin(a.x*3.1416)*vec3(sin(P*40.),cos(P*31.),sin(P*23.));
if(bo>.5&&w0<.01&&w1>.01&&e.y<1.&&a.w<12.&&a.x<0.&&i.x>-.5){float u=1.-e.y,B=clamp(1.-u*u*u*(1.+P*.5),0.,1.);vec3 H=vw.y<.5?cg[int(i.x+.5)].xyz:o*.55,D=(o-H)*B;D.xz=tn(D.xz,(1.-B)*1.5);o=H+D;}
if(vw.z>0.){for(int j=0;j<4;j++){float G=fi[j].w;if(G<-8.)continue;vec3 D=o-fi[j].xyz;float d=length(D);if(G<0.)fl+=1.1*exp(-d*d*34.);else{float e=d-G*1.5,E=(e>0.?exp(-e*e*150.):exp(e*7.))*exp(-G*1.9)*smoothstep(0.,.08,G);fl+=E;o+=D/max(d,.06)*E*.03*sm;}}}
o-=t.xyz;float x=o.x*r.x+o.z*r.y,z=o.z*r.x-o.x*r.y,y=o.y*r.z-z*r.w;z=z*r.z+o.y*r.w;float d=s.y-z;if(ha.z>0.&&d>.05){vec2 V=ha.xy-vec2(x,y)*g.x/d;gr=ha.z*exp(-dot(V,V)/.045);V*=gr*(.04+.08*fract(P*5.))*sm*(a.x<0.?1.:sin(min(a.x,1.)*3.1416))*d/g.x;x+=V.x;y+=V.y;}gl_Position=vec4(x*s.z,-y*g.x+g.y*d,0.,d);
float W=mix(w0,w1,e.y),n=a.z*W,f=0.;if(a.w>140.)n*=t.w;vec3 C=c;
if(g.z>.5){float h=e.z-a.x;f=exp(-h*h*9.);n=a.z*step(0.,h)*(.4+.6*exp(-h*.35))+f*step(0.,h)*.8;C=mix(c,vec3(1.),f*.8);}
else if(a.x>=0.){f=(a.x-fract(s.x*.11+P*7.)*1.5+.25)/.07;f=exp(-f*f)*wk.x;n*=(.44+.4*smoothstep(1.2,2.4,W)+f*2.2*min(1.,W));C=mix(c,vec3(1.),f*.35);}
else if(a.w<3.){n*=.72+.4*sin(s.x*(.5+P)+P*50.);tk=vw.z*wk.x*pow(.5+.5*sin(s.x*(.5+1.7*fract(P*19.))+P*90.),26.);n*=1.+2.2*tk;}
if(vw.z>0.&&g.z<.5){float B=vw.y<.5?0.:K,A=vw.x<.5?0.:1.-K;vec3 v=vw.y<.5?p:q;float V=vw.y<.5?vw.x:vw.y,H=max(A,B)*vw.z;
if(H>0.&&a.x<0.){if(V<1.5){float R=length(v.xz),bp=mix(sp.x,sp.y,clamp((R-.42)/1.9,0.,1.)),h=fract(wk.y*bp/60.-P*.16);n*=1.+H*wk.x*(.8*exp(-h*5.)-.15);}else n*=1.+H*wk.x*(1.1*pow(.5+.5*cos(atan(v.x,-v.y)-s.x*.6),14.)-.09);}
n*=1.+min(1.6,fl)*(a.w>12.&&a.x<0.?.3:1.5)+gr*(a.w>12.&&a.x<0.?.2:1.2)+S*.9+vw.w*wk.x*.2;
float su=clamp(.7+fl*.9+gr*.8+tk*2.+S*.5+max(0.,f)*.8+max(0.,W-1.)*.9,0.,1.);C=mix(vec3(dot(C,vec3(.32,.42,.26)))*vec3(.84,.88,1.02),C,su);}
float b=clamp((s.y-d)/s.y-.25,0.,1.);n*=l.x*(1.-smoothstep(9.,16.,d-s.y))*smoothstep(.03,.22,d/s.y)*mix(1.,.34,clamp((d-s.y)/3.2,0.,1.));
float w=a.w*s.w*(a.w>12.?l.y*clamp(g.w/d,.35,2.6):clamp(sqrt(g.w/d),.8,2.4));if(a.x<0.&&a.w<3.){w*=1.+b*3.5;n/=1.+b*5.;w*=1.+tk*.35+S*.45+min(1.,fl)*.3;}k=vec4(C,n);gl_PointSize=clamp(w,1.,420.);}`,
  FS: `precision mediump float;varying vec4 k;uniform highp float m;void main(){float a=k.a;if(m>.5){float d=length(gl_PointCoord-.5)*2.;a*=1.-smoothstep(0.,1.,d);a*=1.-.45*min(d,1.);}a=clamp(a,0.,1.);gl_FragColor=vec4(k.rgb*a,a);}`,

  open(cv, data, { each, view = 0, hand = false } = {}) {
    const me = this, B = this.body(data), T = data.tracks, still = Soul.still, W = { B, alive: true, T: 4, life: still ? 0 : 1, wake: still ? 0 : 1, paints: 0, beat: 0, shots: 0, view, from: view, fade: 190, off: false, k: 1, fk: 1, prog: 0, path: null, turned: false, inset: 0 };
    const cam = (W.cam = { yaw: me.CAM[view].yaw, pitch: me.CAM[view].pitch, D: 9, t: [0, 0, 0] }), to = (W.to = { ...cam, t: [0, 0, 0] }); let gl = null, G2 = null, prog = null, U = {}, raf = 0, last = 0, prev = 0, w = 1, h = 1, px = 1, up = 0, spin = [0, 0], D0 = 9, mt = 0, ft = 0, wait = null;
    const Ls = [B.L, B.D]; for (const S of Ls) { S.w = [new Float32Array(S.n).fill(1), new Float32Array(S.n).fill(1)]; }
    const buf = (d, u) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, u || gl.STATIC_DRAW); return b; };
    const init = () => {
      gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' }); if (!gl) return false;
      const sh = (ty, s) => { const x = gl.createShader(ty); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) console.warn('galassia', gl.getShaderInfoLog(x)); return x; }; prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, me.VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, me.FS)); ['p', 'q', 'c', 'a', 'w0', 'w1', 'i'].forEach((n, i) => gl.bindAttribLocation(prog, i, n)); gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
      gl.useProgram(prog); for (const n of [...'rsgteml', 'cg', 'fi', 'ha', 'vw', 'sp', 'wk', 'bo']) U[n] = gl.getUniformLocation(prog, n); { const c = new Float32Array(48); B.cells.slice(0, 12).forEach((x, i) => c.set(x, i * 4)); gl.uniform4fv(U.cg, c); gl.uniform2f(U.sp, ...B.span); gl.uniform1f(U.bo, data.night ? 1 : 0); } for (const S of Ls) { S.bp = S.p.map((x) => buf(x)); S.ba = buf(S.a); S.bi = buf(S.i); S.bw = S.w.map((x) => buf(x, gl.DYNAMIC_DRAW)); if (S.x) { S.ty = S.x.BYTES_PER_ELEMENT === 4 ? (gl.getExtension('OES_element_index_uint'), gl.UNSIGNED_INT) : gl.UNSIGNED_SHORT; S.bx = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, S.bx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, S.x, gl.STATIC_DRAW); } } if (W.path) W.path.b = null;
      for (let i = 0; i < 7; i++) gl.enableVertexAttribArray(i); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR); gl.clearColor(0, 0, 0, 0); return true;
    };
    if (!init()) { gl = null; G2 = cv.getContext('2d'); if (!G2) { const n = cv.cloneNode(); cv.replaceWith(n); cv = n; G2 = cv.getContext('2d'); } } W.gpu = !!gl; W.cv = cv;
    const lost = (e) => { e.preventDefault(); gl = null; }, back = () => { init(); go(); }; cv.addEventListener('webglcontextlost', lost); cv.addEventListener('webglcontextrestored', back);
    const rot = (p, o) => { const x = p[0] - o.t[0], y = p[1] - o.t[1], z = p[2] - o.t[2], cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch), z1 = z * cy - x * sy; return [x * cy + z * sy, y * cp - z1 * sp, z1 * cp + y * sp]; }, unrot = (v, o) => { const cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch), z1 = v[2] * cp - v[1] * sp; return [v[0] * cy - z1 * sy, v[1] * cp + v[2] * sp, z1 * cy + v[0] * sy]; };
    // posizione di un nodo adesso (anche a metà viaggio) e in pixel CSS; il terzo numero dice quanto è lontano da dove si guarda
    W.sway = (p, v, I) => (W.life ? me.move(p, v, I, B.cells, W.T, W.life) : p); W.pos = (P) => { const b = W.sway(P[W.view], W.view, P.i); return W.k >= 1 ? b : me.mix(W.sway(P[W.from], W.from, P.i), b, me.ease(W.k)); };
    // le scintille: partono da un brano, più spesso da quelli suonati di più, e corrono verso uno che ci hai messo dopo davvero; all'arrivo la cellula si illumina e
    // l'onda sposta la polvere. Con un brano aperto partono da lui. In onda vanno sul tempo. near(x, y) = dov'è il puntatore, null se se n'è andato
    const FIRE = [], next = new Map(); for (const q of data.pairs) { if (!next.has(q.a)) next.set(q.a, []); next.get(q.a).push(q.b); } const cum = []; { let z = 0; for (const t of T) cum.push((z += Math.sqrt(t.n))); }
    let due = performance.now() + 2500, sharp = 1, busy = false, hit = false, reach = [0, 0, 0], goal = null, woke = performance.now() + 900, slow = 0, lean = 1, tired = 0, rest = 0; W.from1 = -1; W.fire = (i, hops = 0) => { if (!W.life || !gl || !T[i]) return; if (FIRE.length > 3) FIRE.shift(); FIRE.push({ a: i, t: performance.now(), hops }); W.shots++; go(); };
    const think = (now) => {
      for (let j = FIRE.length - 1; j >= 0; j--) { const q = FIRE[j], e = now - q.t; if (!q.go && q.hops > 0 && e > 180) { q.go = true; const N = next.get(q.a); if (N && FIRE.length < 4) FIRE.push({ a: N[(Math.random() * N.length) | 0], was: q.a, t: now + 620, hops: q.hops - 1 }); } if (e > 2100) FIRE.splice(j, 1); }
      const on = Soul.live && W.beat > 0.7 && !hit; hit = W.beat > 0.35; if (!T.length || W.k < 1 || W.play || now < due || (Soul.live && W.wake > 0.5 && !on)) return; const own = W.from1; if (own < 0 && W.hush) { due = now + 4000; return; } let i = own; // hush: c'è già la sinapsi dei brani in onda (soul-air.js), la galassia sotto resta ferma
      if (i < 0) { const x = Math.random() * cum[cum.length - 1]; i = cum.findIndex((c) => c >= x); } W.fire(i, 1); due = now + (own >= 0 ? 2600 : 8000 + Math.random() * 5000);
    };
    const fires = (now) => { const o = new Float32Array(16).fill(-9); FIRE.slice(-4).forEach((q, j) => { const d = (now - q.t) / 1000, e = q.was === undefined ? Math.max(0, d) : d, b = W.pos(T[q.a].P); let p = b; if (e < 0) { const u = clamp(1 + e / 0.62, 0, 1), k = u * u * (3 - 2 * u); p = me.mix(W.pos(T[q.was].P), b, k); } o.set(p, j * 4); o[j * 4 + 3] = e < 0 ? -1 : e; }); return o; };
    W.near = (x, y) => { goal = x == null ? null : [x, y]; if (goal && reach[2] < 0.02) reach = [x, y, reach[2]]; woke = performance.now(); go(); }; W.at = (p, o = cam) => { const v = rot(p, o), d = o.D - v[2], f = me.FOV * h / 2 / Math.max(0.01, d); return [w / 2 + v[0] * f, h / 2 - up + v[1] * f, d > 0.04 ? (d - o.D) / o.D : 9]; };
    const fit = () => { const [a, b] = B.ext[W.view]; return me.FOV * Math.max(b * (hand ? 1.16 : data.night ? 1.44 : 1.3), a * (data.night ? 1.24 : 1.14) * h / w, 0.9) + 0.7; }, limit = () => { to.D = clamp(to.D, 0.45, D0 * 1.4); to.pitch = clamp(to.pitch, -1.5, 1.5); to.t = to.t.map((x) => clamp(x, -3, 3)); };
    const paint = (now) => {
      const time = W.T; if (!gl) { if (G2) flat(); return; }
      gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniform4f(U.r, Math.cos(cam.yaw), Math.sin(cam.yaw), Math.cos(cam.pitch), Math.sin(cam.pitch)); gl.uniform4f(U.s, time, cam.D, me.FOV * h / w, px); const neb = [1, 0.3, 0.35]; gl.uniform4f(U.t, ...cam.t, neb[W.from] + (neb[W.view] - neb[W.from]) * W.k); gl.uniform3f(U.e, W.k, W.fk, W.prog); gl.uniform4fv(U.fi, fires(now)); gl.uniform4f(U.vw, W.from, W.view, W.life, W.beat); gl.uniform2f(U.wk, W.wake, now / 1000 % 3600); gl.uniform3f(U.ha, (reach[0] - w / 2) / (h / 2), (reach[1] - h / 2 + up) / (h / 2), W.life * (W.hold ? 0 : reach[2]));
      const small = Math.min(w, h) / 780; gl.uniform2f(U.l, clamp(Math.sqrt(w * h) / 940, 0.5, 1), clamp(small, 0.42, 1.6)); const at = (b, i, n, st, off) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.vertexAttribPointer(i, n, gl.FLOAT, false, st, off); };
      Ls.forEach((S, m) => { gl.uniform4f(U.g, me.FOV, up * 2 / h, 0, D0); gl.uniform1f(U.m, m); at(S.bp[W.from], 0, 3, 0, 0); at(S.bp[W.view], 1, 3, 0, 0); at(S.ba, 2, 3, 28, 0); at(S.ba, 3, 4, 28, 12); at(S.bw[0], 4, 1, 0, 0); at(S.bw[1], 5, 1, 0, 0); at(S.bi, 6, 3, 0, 0); if (m) gl.drawArrays(gl.POINTS, 0, S.n); else gl.drawElements(gl.LINES, S.x.length, S.ty, 0); });
      const Q = W.path; if (Q && Q.n) { if (!Q.b) { Q.b = Q.p.map((x) => buf(x)); Q.ba = buf(Q.a); Q.bi = buf(Q.i); } gl.uniform4f(U.g, me.FOV, up * 2 / h, 1, D0); gl.uniform1f(U.m, 0); at(Q.b[W.from], 0, 3, 0, 0); at(Q.b[W.view], 1, 3, 0, 0); at(Q.ba, 2, 3, 28, 0); at(Q.ba, 3, 4, 28, 12); at(Q.bi, 6, 3, 0, 0); for (const i of [4, 5]) { gl.disableVertexAttribArray(i); gl.vertexAttrib1f(i, 1); } gl.drawArrays(gl.LINES, 0, Q.n); for (const i of [4, 5]) gl.enableVertexAttribArray(i); }
    };
    // senza scheda video: gli stessi posti, meno puntini
    const flat = () => { const s = cv.width / w; G2.globalCompositeOperation = 'source-over'; G2.clearRect(0, 0, cv.width, cv.height); G2.globalCompositeOperation = 'lighter'; const e = me.ease(W.k), P = (S, i) => W.at([0, 1, 2].map((j) => { const a = S.p[W.from][i * 3 + j], b = S.p[W.view][i * 3 + j]; return a + (b - a) * e; })), lit = (S, i) => S.w[0][i] + (S.w[1][i] - S.w[0][i]) * W.fk; const col = (S, i) => `rgb(${[0, 1, 2].map((j) => (S.a[i * 7 + j] * 255) | 0)})`;
      for (let S = B.D, i = 0; i < S.n; i++) { const z = S.a[i * 7 + 6]; if (z > 12 || (z < 3 && i % 5)) continue; const a = P(S, i); G2.globalAlpha = Math.min(1, S.a[i * 7 + 5] * lit(S, i)); G2.fillStyle = col(S, i); G2.fillRect(a[0] * s, a[1] * s, z * s * 0.7, z * s * 0.7); } for (let S = B.L, j = 0; j < S.x.length; j += 6) { const i = S.x[j], a = P(S, i), b = P(S, S.x[j + 1]); G2.globalAlpha = Math.min(1, S.a[i * 7 + 5] * lit(S, i) * 1.6); G2.strokeStyle = col(S, i); G2.beginPath(); G2.moveTo(a[0] * s, a[1] * s); G2.lineTo(b[0] * s, b[1] * s); G2.stroke(); } };
    // busy: una scintilla nata dentro al giro chiama go(), che ne prenotava un secondo: i giri si sommavano senza fine, da lì i rallentamenti e la grafica che calava
    // Da sola è ferma e non costa niente: si disegna solo se si muove qualcosa. wake = quanto è sveglia: sale quando ci passi sopra, la giri o cambi vista, e poi si
    // riaddormenta dov'è, senza tornare indietro. Nel sonno ogni tanto una scintilla, e basta
    const frame = (now) => {
      raf = 0; if (!W.alive || W.off) return; busy = true; const gap = now - (last || now), dt = Math.min(50, gap); last = now; if (W.life && gl) { W.wake += ((now - woke < 1600 || W.hold || W.play || W.k < 1 ? 1 : 0) - W.wake) * (1 - Math.exp(-dt / (now - woke < 1600 ? 260 : 700))); if (W.wake < 0.02 && now - woke > 1600) W.wake = 0; W.T += dt / 1000 * 0.6 * W.wake; think(now); } else W.wake = 0;
      let soft = false; if (!still) { const q = 1 - Math.exp(-dt / 70), g = goal ? 1 : 0; if (goal) { soft = Math.abs(goal[0] - reach[0]) + Math.abs(goal[1] - reach[1]) > 0.5; reach[0] += (goal[0] - reach[0]) * q; reach[1] += (goal[1] - reach[1]) * q; } soft = soft || Math.abs(g - reach[2]) > 0.004; reach[2] = soft ? reach[2] + (g - reach[2]) * q : g; }
      if (!W.hold && (spin[0] || spin[1])) { to.yaw += spin[0] * dt; to.pitch += spin[1] * dt; const f = Math.exp(-dt / 260); spin = spin.map((x) => (Math.abs(x * f) < 2e-5 ? 0 : x * f)); limit(); }
      const e = still ? 1 : 1 - Math.exp(-dt / (W.k < 1 ? 240 : 52)); let mv = 0; for (const n of ['yaw', 'pitch', 'D']) { const d = (to[n] - cam[n]) * e; cam[n] += d; mv += Math.abs(d); } for (let i = 0; i < 3; i++) { const d = (to.t[i] - cam.t[i]) * e; cam.t[i] += d; mv += Math.abs(d); }
      if (W.k < 1) { W.k = still ? 1 : Math.min(1, (now - mt) / me.MORPH); if (W.k === 1) { W.from = W.view; if (wait != null) { const v = wait; wait = null; W.look(v); } } mv = 1; } if (W.fk < 1) { W.fk = still ? 1 : Math.min(1, (now - ft) / W.fade); mv = 1; } if (W.play) { W.play(Math.min(400, gap)); mv = 1; }
      W.moving = mv > 1e-4; const fast = W.moving || (soft && !Soul.live), live = fast || soft || W.wake > 0 || FIRE.length > 0;
      // un PC che proprio non ci sta dietro (meno di 20 disegni al secondo): meno pixel, ma solo finché si muove: appena si ferma torna nitida. Se un fotogramma costa più di un decimo di secondo anche
      // una pausa tra uno e l'altro: i clic e la musica vengono prima
      if (gl && live && gap > 0 && gap < 4000) { const g = gap - rest, bad = g > 100; slow += ((g > 50 ? 1 : 0) - slow) * (bad ? 0.3 : 0.03); tired += ((bad ? 1 : 0) - tired) * (bad ? 0.3 : 0.04); if (slow > 0.6 && lean > (bad ? 0.45 : 0.75)) { lean -= 0.15; slow = 0; } rest = tired > 0.5 ? Math.min(250, Math.max(60, g * 0.6)) : 0; }
      // girando o passandoci sopra al massimo 60 disegni al secondo, per il resto 30
      const end = !live && !W.calm; if (fast ? now - prev > 12 : live ? now - prev > 30 : end || still) { prev = now; if (!still) try { W.beat = Soul.live ? (1 - Soul.pulse(now)) ** 3 : 0; } catch (x) { W.beat = 0; } const z = !end && (fast || W.wake || rest) ? lean : 1; if (z !== sharp) { sharp = z; res(); } paint(now); W.paints++; if (each) each(W); W.calm = !live; }
      busy = false; if (!W.alive || (still && !W.moving)) return; if (!live && W.calm) { last = 0; raf = -setTimeout(wakeUp, 300); } else if (rest) raf = -setTimeout(wakeUp, rest); else raf = requestAnimationFrame(frame);
    }, wakeUp = () => { raf = W.alive ? requestAnimationFrame(frame) : 0; }, go = (W.go = () => { const nap = W.calm; W.calm = false; if (!W.alive || busy || W.off || hand) return; if (raf < 0 && nap) { clearTimeout(-raf); raf = 0; } if (!raf) { last = 0; raf = requestAnimationFrame(frame); } }), stir = (W.stir = () => { woke = performance.now(); go(); });
    const res = () => { px = hand ? 1 : Math.min(gl ? 1.5 : 1, devicePixelRatio || 1) * sharp; cv.width = Math.round(w * px); cv.height = Math.round(h * px); };
    W.size = (a, b) => { const was = D0; w = a; h = b; up = b > 480 ? 24 : 12; res(); D0 = fit(); if (!W.turned) W.reset(true); else to.D *= D0 / was; go(); };
    W.reset = (now) => { spin = [0, 0]; W.turned = false; D0 = fit(); Object.assign(to, me.CAM[W.view], { D: D0, t: [0, 0, 0] }); cam.yaw = Math.atan2(Math.sin(cam.yaw), Math.cos(cam.yaw)); if (now) Object.assign(cam, to, { t: [...to.t] }); go(); };
    // cambia vista: ogni puntino va al suo nuovo posto. Se è già in viaggio, prima arriva
    W.look = (v) => { if (W.k < 1) { wait = v; return; } if (v === W.view) return; woke = performance.now(); W.from = W.view; W.view = v; W.k = 0; mt = performance.now(); W.reset(); };
    // quanto è accesa ogni cosa: node(i), pair(i), genre(i), rest (polvere di nessuno). Passa morbido da com'è adesso
    W.light = (node, pair, genre, rest = 1) => { const f = W.fk; Ls.forEach((S) => { const [a, b] = S.w; for (let i = 0; i < S.n; i++) { a[i] += (b[i] - a[i]) * f; const o = S.o[i]; b[i] = o >= 1e6 ? pair(o - 1e6) : o >= 0 ? node(o) : o === -1 ? rest : genre(-2 - o); } if (gl) [a, b].forEach((x, j) => { gl.bindBuffer(gl.ARRAY_BUFFER, S.bw[j]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, x); }); }); W.fk = 0; ft = performance.now(); go(); };
    // il percorso di una serata: un filo che passa da un brano al successivo. prog = quanti passaggi sono già accesi
    W.route = (ids) => {
      if (W.path && W.path.b && gl) for (const b of [...W.path.b, W.path.ba, W.path.bi]) gl.deleteBuffer(b); W.path = null; if (!ids || ids.length < 2) return go(); const p = [[], [], []], A = [], I = [], rnd = me.rng(ids.join());
      for (let i = 1; i < ids.length; i++) { const a = T[ids[i - 1]], b = T[ids[i]]; if (a === b) continue; const ca = data.genres[a.g].c, cb = data.genres[b.g].c; for (let s = 0; s < 4; s++) { const M = [0, 1, 2].map((v) => { const l = Math.hypot(...a.P[v].map((x, j) => x - b.P[v][j])), m = me.mix(a.P[v], b.P[v], 0.5).map((x) => x + (rnd() - 0.5) * 0.09); m[v === 2 ? 2 : 1] -= (v === 2 ? -1 : 1) * l * 0.22; return m; }); const pt = (u) => [0, 1, 2].map((v) => [0, 1, 2].map((x) => (1 - u) ** 2 * a.P[v][x] + 2 * u * (1 - u) * M[v][x] + u * u * b.P[v][x])); for (let k = 0; k < 22; k++) for (const u of [k / 22, (k + 1) / 22]) { pt(u).forEach((x, v) => p[v].push(...x)); const c = me.mix(me.mix(ca, cb, u), me.WH, 0.35); A.push(c[0] / 255, c[1] / 255, c[2] / 255, i - 1 + u, rnd(), s ? 0.34 : 0.8, 1); I.push(a.g, b.g, u); } } }
      W.path = { p: p.map((x) => new Float32Array(x)), a: new Float32Array(A), i: new Float32Array(I), n: A.length / 7 }; go();
    };
    W.turn = (dx, dy) => { W.turned = true; const s = 3.2 / Math.min(w, h); to.yaw += dx * s; to.pitch -= dy * s; W.hand = [dx * s, -dy * s]; limit(); stir(); }; W.fling = (ms) => { spin = ms < 60 && W.hand ? W.hand.map((x) => clamp(x / 16, -0.004, 0.004)) : [0, 0]; W.hand = null; go(); }; W.stop = () => { spin = [0, 0]; };
    W.pan = (dx, dy) => { W.turned = true; const f = to.D / (me.FOV * h / 2), s = unrot([-dx * f, -dy * f, 0], to); to.t = to.t.map((x, i) => x + s[i]); limit(); go(); };
    // entra verso (x, y), alla profondità del brano più vicino al puntatore; uscendo torna piano al centro
    W.zoom = (f, x = w / 2, y = h / 2) => {
      W.turned = true; const D = to.D, N = clamp(D / f, 0.45, D0 * 1.4), g = 1 - N / D;
      if (f > 1) { let z = 0, best = 130; for (const t of T) { const p = t.P[W.view], [a, b] = W.at(p, to), d = Math.hypot(a - x, b - y); if (d < best) { best = d; z = rot(p, to)[2]; } } const k = (D - z) / (me.FOV * h / 2), m = unrot([(x - w / 2) * k * g, (y - h / 2 + up) * k * g, z * Math.min(1, g * 2.2)], to); to.t = to.t.map((q, i) => q + m[i]); }
      else if (N > D) { const e = clamp((N - D) / Math.max(0.01, D0 - D), 0, 1); to.t = to.t.map((q) => q * (1 - e)); } to.D = N; limit(); stir();
    };
    W.fly = (p, D) => { W.turned = true; spin = [0, 0]; to.t = [...p]; to.D = Math.min(D, D0); limit(); go(); };
    Object.defineProperty(W, 'D0', { get: () => D0 });
    // hand = true: non si muove da sola, ogni disegno lo chiede chi la usa (la cartolina della serata, night.js)
    W.draw = (fk, T) => { W.fk = fk; W.T = T; paint(performance.now()); };
    W.close = () => { W.alive = false; if (raf < 0) clearTimeout(-raf); else cancelAnimationFrame(raf); cv.removeEventListener('webglcontextlost', lost); cv.removeEventListener('webglcontextrestored', back); Soul.letGo(gl, cv); gl = null; };
    return W;
  },
};
