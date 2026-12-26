// ======================= Automix Soul: l'anima di un Automix =======================
// Un cervello di punti di luce che pensa: connessioni che si accendono, corrono da un punto all'altro e cambiano colore. Aperto (explore in style.js)
// ha anche spina dorsale e nervi. Ogni stile ha il suo: le sei famiglie di switch (fusioni, voce, loop, eco, tagli, vinile) sono sei zone, più accese e
// gonfie quelle che quel DJ usa di più; il codice della scheda decide pieghe e colori. Stessi numeri = stessa anima su ogni PC.
// È una nuvola di punti scritta direttamente nei pixel: un solo giro di disegno per tutte, solo per quelle che si vedono. Con meno movimento, ferme.
const Soul = {
  MAX: 8, vis: new Set(), data: new WeakMap(), seen: new Set(), timer: 0, F: 11, // F: numeri per punto
  RGB: [[63, 162, 255], [98, 118, 255], [160, 128, 255], [226, 112, 214], [255, 108, 92], [255, 158, 66]],
  // zone sulla corteccia (davanti è a sinistra): fronte, tempia, sommità, nuca alta, nuca; la sesta è il cervelletto
  ZONE: [[-0.85, -0.1, 0.3], [-0.2, 0.42, 0.6], [-0.25, -0.7, 0.3], [0.38, -0.6, 0.35], [0.85, 0, 0.3], [0.64, 0.5, 0.2]],
  // dove si posano le etichette: sul lato che si vede; e i punti lungo la spina (genere, BPM, durata, volumi, in onda)
  SPOT: [[-0.8, -0.12, 0.4], [-0.16, 0.38, 0.62], [-0.3, -0.62, 0.36], [0.34, -0.56, 0.4], [0.86, -0.04, 0.3], [0.7, 0.5, 0.36]], NODE: [0.2, 0.39, 0.58, 0.77, 0.95],
  // numeri della scheda → corpo. mini = il cervello con un pezzetto di spina
  from(c, rays, mini, wide) {
    let h = 2166136261; for (const ch of c && c.id ? c.id : 'mixmafia') h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
    const rnd = () => { h = (h + 0x6d2b79f5) >>> 0; let x = Math.imul(h ^ (h >>> 15), 1 | h); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    const R = rays && rays.some((x) => x) ? rays : [0.4, 0.4, 0.4, 0.4, 0.4, 0.4], sd = [rnd() * 6, rnd() * 6, rnd() * 6], shift = (rnd() * 6) | 0, flip = rnd() < 0.5 ? 1 : 5, at = R.map((_, i) => (shift + i * flip) % 6), col = at.map((i) => this.RGB[i]), O = [];
    // un punto: x y z, colore, forza, w = quale parte (-1 cervello, -2 connessione, 0 spina e nervi, 2 coda), v = quanto è lontano dall'inizio, ph = fase, zona
    const add = (x, y, z, k, a, w = -1, v = 0, ph = rnd(), zi = -1) => { const q = w !== -2 && rnd() < 0.07 ? [235, 238, 255] : k; O.push(x, y, z, q[0], q[1], q[2], a, w, v, ph, zi); }, GREY = [150, 160, 196], den = mini ? 0.62 : wide ? 1.7 : 1, skin = [];
    // pieghe: dove questa somma passa per zero c'è un solco
    const fold = (x, y, z) => Math.abs(Math.sin(7.2 * x + 2.3 * Math.sin(4.9 * y + sd[0]) + sd[1]) + Math.sin(7.8 * y + 2.4 * Math.sin(4.6 * x + sd[2]) + sd[0]) + 0.8 * Math.sin(6.4 * z + 2 * Math.sin(5.5 * x) + sd[1]));
    for (let i = 0, n = 0; n < 3600 * den && i < 24000; i++) {
      const u = rnd() * 2 - 1, f = rnd() * Math.PI * 2, q = Math.sqrt(1 - u * u), lobe = rnd() < 0.2; let x = q * Math.cos(f), y = q * Math.sin(f), z = u; const g = fold(x, y, z); if (g < 0.3 + rnd() * 0.45) continue;
      let zi = 0, best = 9; for (let m = 0; m < 5; m++) { const Z = this.ZONE[m], e = (x - Z[0]) ** 2 + (y - Z[1]) ** 2 + (Math.abs(z) - Z[2]) ** 2; if (e < best) { best = e; zi = m; } }
      const r = 1 + 0.05 * Math.min(1, g) + 0.09 * R[zi] * Math.exp(-best * 1.6) - (y < 0.25 ? 0.13 * Math.exp(-((z / 0.09) ** 2)) : 0);
      if (lobe) { zi = 1; x = -0.16 + x * 0.52; y = 0.36 + y * 0.23; z = Math.sign(z) * (0.4 + Math.abs(z) * 0.24); } else { x *= r; z *= r * 0.72 * (x < 0 ? 1 - x * x * 0.16 : 1); y = y > 0 ? y * r * 0.46 : y * r * 0.78 * (1 - 0.1 * x * x); }
      add(x, y, z, col[zi], (0.3 + 0.7 * R[zi]) * (0.35 + 0.65 * Math.min(1, g * 0.75)), -1, 0, rnd(), zi); if (n++ % 4 === 0) skin.push([x, y, z, zi]);
    }
    for (let i = 0; i < 420 * den; i++) { const u = rnd() * 2 - 1, f = rnd() * Math.PI * 2, q = Math.sqrt(1 - u * u), y = Math.round(q * Math.sin(f) * 7 + rnd() * 0.35) / 7; add(0.64 + q * Math.cos(f) * 0.32, 0.5 + y * 0.22, u * 0.44, col[5], 0.25 + 0.75 * R[5], -1, 0, rnd(), 5); }
    // il pensiero: catene che saltano tra punti vicini della corteccia. Partono più spesso dalle zone che quel DJ usa di più
    for (let k = 0, K = mini ? 16 : wide ? 170 : 130, tr = 0; k < K && tr < 2000; tr++) {
      let p = skin[(rnd() * skin.length) | 0]; if (!p || rnd() > 0.25 + R[p[3]]) continue; const zi = p[3], ph = rnd(), hops = 3 + ((rnd() * 4) | 0), n = mini ? 7 : 13; k++;
      for (let j = 0; j < hops; j++) { let b = null, bd = 9; for (let t = 0; t < 14; t++) { const q = skin[(rnd() * skin.length) | 0], d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (Math.abs(d - 0.34) < bd) { bd = Math.abs(d - 0.34); b = q; } }
        for (let i = 0; i < n; i++) { const e = i / n, arc = Math.sin(Math.PI * e) * 0.05; add(p[0] + (b[0] - p[0]) * e, p[1] + (b[1] - p[1]) * e - arc, p[2] + (b[2] - p[2]) * e, [at[zi], j, 0], 0.9, -2, (j + e) / hops, ph, zi); } p = b; }
    }
    if (mini) for (let i = 0; i < 230; i++) { const e = rnd(), a = rnd() * 6.3, q = 0.085 * (1 - e * 0.35) * (0.75 + 0.25 * rnd()); add(0.36 + 0.1 * Math.sin(e * 2.6) + Math.cos(a) * q, 0.5 + e * 0.8, Math.sin(a) * q, GREY, (i % 5 ? 0.75 : 1) * (1.05 - e * 0.75)); }
    else {
      // spina: midollo, vertebre a spina di pesce, nervi. x = 0…1 lungo la spina
      const V = 19; for (let i = 0; i < 300; i++) add(rnd(), (rnd() - 0.5) * 0.05, (rnd() - 0.5) * 0.05, rnd() < 0.5 ? GREY : col[(rnd() * 6) | 0], 0.75, 0, 0);
      for (let k = 0; k < V; k++) { const w = (k + 0.5) / V, m = (k + shift) % 6, len = (0.2 + 0.5 * Math.sin(Math.PI * Math.min(1, w * 1.05 + 0.08))) * (0.75 + 0.5 * R[m]); for (const sg of [-1, 1]) {
        for (let i = 1; i < 6; i++) add(w + i * 0.0035, sg * i * 0.026, 0, col[m], 1, 0, 0);
        for (const q of [0, 1]) { const L = len * (q ? 0.6 + rnd() * 0.3 : 1), bend = 0.1 + rnd() * 0.1, dz = (rnd() - 0.5) * 0.9, n = Math.round(12 + L * 34); for (let i = 1; i <= n; i++) { const e = i / n; add(w + bend * e * e + (rnd() - 0.5) * 0.004, sg * (0.1 + L * Math.sin(e * 1.45) * 0.92), dz * e, col[m], (0.3 + 0.55 * R[m]) * (1 - e * 0.55), 0, e, w); } }
      } }
      for (let k = 0; k < 18; k++) { const ph = rnd(), sp = (rnd() - 0.5) * 2, n = 34; for (let i = 0; i < n; i++) add(i / n, sp, ph * 6.3, col[k % 6], 0.9 * (1 - i / n), 2, k % 6, ph); }
    }
    // la piccola vista da lontano: poche connessioni tra le stesse zone che si trovano entrando, dal nodo di una zona alla corteccia o a un'altra zona
    const link = []; if (mini) { const hub = this.SPOT.map((Z) => [Z[0] * 0.8, Z[1] * 0.84, Z[2] * 0.9]); for (let i = 0, tr = 0; i < 20 && tr < 900; tr++) { const m = (rnd() * 6) | 0; if (rnd() > 0.2 + R[m]) continue; const o = hub[m], far = i % 3 === 0, q = far ? hub[(m + 1 + ((rnd() * 5) | 0)) % 6] : skin[(rnd() * skin.length) | 0], d = Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]); if (!far && (d < 0.25 || d > 0.95)) continue; link.push({ a: o, b: [q[0], q[1], q[2]], k: at[m], ph: rnd(), up: (rnd() - 0.6) * 0.3 }); i++; } }
    return { A: new Float32Array(O), n: O.length / this.F, R, mini, col, at, link, skin: wide ? skin : null, rnd, tint: col[R.indexOf(Math.max(...R))], slow: c && c.len === 64 ? 0.8 : c && c.len === 8 ? 1.25 : 1, ph: rnd() * 6 };
  },
  // alone morbido dietro il cervello, disegnato una volta per colore
  halo(k) { k = k.join(); this._h = this._h || {}; if (this._h[k]) return this._h[k]; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [o, a] of [[0, 0.55], [0.35, 0.3], [0.7, 0.07], [1, 0]]) r.addColorStop(o, `rgba(${k},${a})`); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return (this._h[k] = c); },
  // dentro il cervello aperto: da ogni zona un nodo coi suoi raggi, da lì un nodo per ogni tipo di switch, e da quello uno per ogni situazione (genere e BPM).
  // hubs: [{ z: zona, n: 0…1, kids: [{ n, kids: [{ n }] }] }]. A ogni nodo dà una posizione p e torna i raggi, divisi per colore
  web(P, hubs) {
    const L = this.RGB.map(() => []), rnd = P.rnd, ray = (a, b, k, lv) => L[k % 6].push(a[0], a[1], a[2], b[0], b[1], b[2], lv, rnd());
    for (const h of hubs) {
      const Z = this.SPOT[h.z], o = (h.p = [Z[0] * 0.8, Z[1] * 0.84, Z[2] * 0.9]), k0 = P.at[h.z], near = P.skin.filter((q) => Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]) < 0.36 + h.n * 0.5); h.c = this.RGB[k0];
      for (let i = 0, n = Math.min(near.length, Math.round(14 + h.n * 170)); i < n; i++) ray(o, near[(rnd() * near.length) | 0], k0 + (rnd() < 0.25 ? 1 : 0), 0);
      const a0 = rnd() * 6.3; h.kids.forEach((s, j) => {
        const a = a0 + j * 6.283 / h.kids.length, d = 0.17 + 0.05 * rnd(), q = (s.p = [o[0] + Math.cos(a) * d, o[1] + Math.sin(a) * d * 0.85, o[2] + 0.04]), k = k0 + 1 + j; s.c = this.RGB[k % 6]; for (let i = 0; i < 5; i++) ray(o, q, k, 1);
        for (let i = 0, n = Math.round(16 + s.n * 60); i < n; i++) { const f = rnd() * 6.3, l = 0.04 + rnd() * 0.17; ray(q, [q[0] + Math.cos(f) * l, q[1] + Math.sin(f) * l, q[2] + (rnd() - 0.5) * 0.12], k, 1); }
        s.kids.forEach((t, m) => { const f = a + 0.5 + m * 6.283 / s.kids.length, l = 0.075, e = (t.p = [q[0] + Math.cos(f) * l, q[1] + Math.sin(f) * l * 0.8, q[2] + 0.02]), kk = k + 2 + m; t.c = this.RGB[kk % 6]; for (let i = 0; i < 4; i++) ray(q, e, kk, 2); for (let i = 0, n = Math.round(10 + t.n * 34); i < n; i++) { const g = rnd() * 6.3, u = 0.012 + rnd() * 0.05; ray(e, [e[0] + Math.cos(g) * u, e[1] + Math.sin(g) * u, e[2]], kk, 2); } });
      });
    }
    return { L, hubs };
  },
  // dove cade ogni parte in un canvas W×H, in questo istante
  place(W, H, P, T, wide, cam) {
    const mini = P.mini, S = mini ? Math.min(W, H) * 0.43 : Math.min(H * 0.36, W * 0.17), bx = mini ? W * 0.49 : S * 1.32, by = mini ? H * 0.4 : H * 0.41, yaw = Math.sin(T * 0.42 + P.ph) * (wide ? 0.24 / (cam ? cam.z : 1) : 0.5) + 0.12, cy = Math.cos(yaw), sy = Math.sin(yaw);
    const x0 = bx + S * 0.36 * cy, y0 = by + S * 0.5, x1 = W - H * 0.34, y1 = H * 0.62;
    const z = cam ? cam.z : 1, ox = cam ? W / 2 - (W / 2 + cam.x * W) * z : 0, oy = cam ? H / 2 - (H / 2 + cam.y * H) * z : 0;
    return { S, bx, by, cy, sy, z, ox, oy, see: (x, y) => [x * z + ox, y * z + oy], brain: (x, y, z) => { const Zr = z * cy - x * sy; return [bx + (x * cy + z * sy) * S, by + (y + Zr * 0.1) * S, Zr]; }, NX: (w) => x0 + (x1 - x0) * w, NY: (w) => y0 + (y1 - y0) * Math.min(1, w * 1.3) + Math.sin(w * 3.1) * H * 0.13 + Math.sin(T * 1.1 - w * 5 + P.ph) * H * 0.035 * w, x1 };
  },
  // un fotogramma nei pixel del canvas. grow 0…1 = i punti si radunano da una nuvola sparsa e la spina cresce; run = dov'è l'impulso lungo la spina;
  // hot = lampo; ripe = quanti punti ha già (pochi voti, pochi punti); focus = zona da mettere in luce (0-5 cervello, 6-10 spina)
  draw(g, W, H, P, t, { grow = 1, run = -1, hot = 0, ripe = 1, focus = -1, wide = false, cam = null, web = null } = {}) {
    const I = g._im && g._im.width === W && g._im.height === H ? g._im : (g._im = g.createImageData(W, H)), D = I.data, A = P.A, T = t * P.slow, mini = P.mini, F = this.F, RGB = this.RGB; D.fill(0);
    const G = this.place(W, H, P, T, wide, cam), { ox, oy, z: zm, S, bx, by, cy, sy, NX, NY, x1 } = G, big = zm > 2.6 ? 3 : H > 150 ? 2 : 1, node = focus > 5 ? this.NODE[focus - 6] : -1, gain = mini ? 2.1 : wide ? 1.9 : 1.5;
    const dot = (x, y, r, gg, b, k, z) => {
      if (k <= 0.02) return; if (zm !== 1) { x = x * zm + ox; y = y * zm + oy; } x |= 0; y |= 0; if (x < 0 || y < 0 || x + z > W || y + z > H) return; k = k > 1 ? 255 : k * 255;
      for (let j = 0; j < z; j++) for (let i = 0; i < z; i++) { const o = ((y + j) * W + x + i) * 4, a = D[o + 3]; if (a) { const q = k / (a + k); D[o] += (r - D[o]) * q + 26; D[o + 1] += (gg - D[o + 1]) * q + 26; D[o + 2] += (b - D[o + 2]) * q + 26; } else { D[o] = r; D[o + 1] = gg; D[o + 2] = b; } D[o + 3] = a + k; }
    };
    const back = grow < 1, be = 1 - (1 - clamp(grow * 1.5, 0, 1)) ** 3, tip = clamp(grow * 1.7 - 0.6, 0, 1);
    for (let i = 0, o = 0; i < P.n; i++, o += F) {
      const x = A[o], y = A[o + 1], z = A[o + 2], w = A[o + 7], v = A[o + 8], ph = A[o + 9], zi = A[o + 10]; let a = A[o + 6], X, Y, s = big, r = A[o + 3], gg = A[o + 4], b = A[o + 5];
      if (w < 0) {
        const Zr = z * cy - x * sy; X = bx + (x * cy + z * sy) * S; Y = by + (y + Zr * 0.1) * S; let lit = 0.22 + 0.78 * clamp(0.5 + Zr * 0.8, 0, 1);
        if (w === -2) {
          // il segnale corre lungo la catena; finito il giro la connessione riparte con un altro colore, come le bande di un encefalogramma
          const q = T * 0.38 + ph * 7, f = q % 1, e = Math.exp(-(((v - f * 1.5 + 0.12) / 0.13) ** 2)), k = RGB[(r + (q | 0) * 2 + gg) % 6]; a = (0.1 + 1.25 * e) * (0.45 + 0.55 * lit); r = k[0] + (255 - k[0]) * e * 0.45; gg = k[1] + (255 - k[1]) * e * 0.45; b = k[2] + (255 - k[2]) * e * 0.45; if (e < 0.4) s = 1;
        } else {
          // onde lente di attività che attraversano la corteccia, ogni zona col suo ritmo
          a *= gain * (lit + hot * 0.7) * (0.62 + 0.5 * Math.sin(T * (1.1 + zi * 0.23) - x * 4.2 + y * 2.6 + zi * 1.7) ** 2 + 0.16 * Math.sin(T * 3 + ph * 40)); if (ripe < 1 && ph > ripe) a *= 0.12; if (ph < 0.72) s = 1; if (mini) a *= 0.34 + 0.66 * Math.min(1, ((X - bx) / S) ** 2 * 1.3 + ((Y - by) / S / 0.72) ** 2 * 1.3); // al centro più rado: si vede che dentro c'è altro
        }
        if (focus >= 0) a *= zi === focus ? 1.7 : 0.26;
        if (back) { const q = 1 - be; X += Math.cos(ph * 97) * S * 2.4 * q * (0.4 + ph); Y += Math.sin(ph * 61) * S * 1.7 * q * (0.4 + ph); a *= 0.25 + 0.75 * be; }
      } else if (w < 1) {
        if (x > tip * 1.02) continue; const off = v * v * Math.sin(T * 1.7 + ph * 9 - v * 3.2 + (y > 0 ? 1 : 0)) * 0.07; X = NX(x) + off * S * 0.8; Y = NY(x) + (y * (1 - 0.16 * Math.abs(sy)) + off) * S * 0.92 + z * sy * S * 0.12;
        const q = x + v * 0.22; a *= 1.25 * (0.62 + (run >= 0 ? 2.2 * Math.exp(-(((q - run * 1.35) / 0.07) ** 2)) : 0) + hot * 0.5) * clamp((tip * 1.4 - x) * 3, 0, 1); if (v > 0.02) s = 1; if (focus >= 0) a *= node >= 0 ? 0.25 + 1.6 * Math.exp(-(((x - v * 0.1 - node) / 0.075) ** 2)) : 0.3;
      } else {
        if (tip < 1) continue; X = x1 + x * H * 0.32; Y = NY(1) + (y * x * 0.2 + Math.sin(T * 2 + z - x * 4) * 0.075 * x) * H; a *= 0.8 + (run >= 0 ? 1.8 * Math.exp(-(((x + 1 - run * 1.9) / 0.12) ** 2)) : 0) + hot; if (ph < 0.6) s = 1; if (focus >= 0) a *= 0.3;
      }
      dot(X, Y, r, gg, b, a, s);
    }
    g.putImageData(I, 0, 0); g.globalCompositeOperation = 'destination-over'; g.globalAlpha = Math.min(1, (mini ? 0.42 : 0.36) * be * ripe * (1 + hot)); { const q = S * (mini ? 1.05 : 1.75) * zm, [hx, hy] = G.see(bx, by); g.drawImage(this.halo(P.tint), hx - q, hy - q * 0.85, q * 2, q * 1.7); } g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; if (mini) { g.globalCompositeOperation = 'lighter'; P.R.forEach((v, i) => { const Z = this.SPOT[i], [x, y] = G.brain(Z[0] * 0.8, Z[1] * 0.84, Z[2]), q = S * (0.12 + 0.3 * v) * (0.85 + 0.15 * Math.sin(T * 1.9 + i * 2)); g.globalAlpha = clamp((0.25 + 0.75 * v) * ripe * be + hot, 0, 1); g.drawImage(this.halo(P.col[i]), x - q, y - q, q * 2, q * 2); }); if (be === 1) this.links(g, G, P, T, ripe, hot); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
    if (web && be === 1) this.rays(g, W, H, G, web, T, focus); return G;
  },

  // le connessioni della piccola: ognuna si accende, lascia passare un impulso, si spegne e torna più tardi con un altro colore. Accese insieme sono sei o sette
  links(g, G, P, T, ripe, hot) {
    const S = G.S; for (const l of P.link) {
      const q = T * 0.17 + l.ph, f = (q % 1) / 0.34; if (f >= 1 || l.ph > ripe) continue; const k = this.RGB[(l.k + (q | 0)) % 6], on = Math.min(1, Math.sin(Math.PI * f) * 1.5), a = G.brain(...l.a), b = G.brain(...l.b), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 + l.up * S, u = clamp(f * 1.5 - 0.25, 0, 1), v = 1 - u, x = v * v * a[0] + 2 * u * v * mx + u * u * b[0], y = v * v * a[1] + 2 * u * v * my + u * u * b[1];
      g.strokeStyle = `rgb(${k})`; g.lineWidth = Math.max(1.2, S * 0.032); g.globalAlpha = on; g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(mx, my, b[0], b[1]); g.stroke();
      const r = S * 0.13; g.globalAlpha = on; g.drawImage(this.halo(k), x - r, y - r, r * 2, r * 2); g.drawImage(this.halo([255, 255, 255]), x - r * 0.5, y - r * 0.5, r, r); g.globalAlpha = 0.6 * on; g.drawImage(this.halo([255, 255, 255]), b[0] - r * 0.4, b[1] - r * 0.4, r * 0.8, r * 0.8);
    }
  },
  // i raggi dei nodi: linee sottili che si sommano. Quelli più interni compaiono avvicinandosi
  rays(g, W, H, G, web, T, focus) {
    const z = G.z, in1 = clamp((z - 1.5) / 1.2, 0, 1), in2 = clamp((z - 3.6) / 1.4, 0, 1), A = [0.17, 0.05 + 0.3 * in1, 0.4 * in2]; g.globalCompositeOperation = 'lighter';
    web.L.forEach((L, c) => {
      const k = this.RGB[c].join(); for (let lv = 0; lv < 3; lv++) for (const hot of [0, 1]) {
        // un raggio su sei è acceso, e non è sempre lo stesso: è il segnale che passa
        g.beginPath(); let n = 0; for (let i = 0; i < L.length; i += 8) { if (L[i + 6] !== lv || ((((L[i + 7] + T * 0.09) % 1) < 0.16) ? 1 : 0) !== hot) continue; const a = G.see(...G.brain(L[i], L[i + 1], L[i + 2])), b = G.see(...G.brain(L[i + 3], L[i + 4], L[i + 5])); if (Math.max(a[0], b[0]) < 0 || Math.min(a[0], b[0]) > W || Math.max(a[1], b[1]) < 0 || Math.min(a[1], b[1]) > H) continue; g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); n++; }
        if (!n) continue; g.lineWidth = hot ? 1.5 : 1; g.strokeStyle = `rgb(${k})`; g.globalAlpha = Math.min(1, A[lv] * (hot ? 2.4 : 1) * (focus >= 0 ? 0.6 : 1)); g.stroke();
      }
    });
    const orb = (n, r, a) => { const [x, y] = G.see(...G.brain(...n.p)); if (a < 0.03 || x < -r || y < -r || x > W + r || y > H + r) return; g.globalAlpha = Math.min(1, a); g.drawImage(this.halo(n.c), x - r, y - r, r * 2, r * 2); g.drawImage(this.halo([255, 255, 255]), x - r * 0.35, y - r * 0.35, r * 0.7, r * 0.7); };
    for (const h of web.hubs) { orb(h, G.S * (0.12 + 0.22 * h.n) * Math.sqrt(z), focus < 0 ? 0.9 : focus === h.z ? 1 : 0.4); for (const s of h.kids) { orb(s, G.S * (0.05 + 0.07 * s.n) * Math.sqrt(z), in1); for (const t of s.kids) orb(t, G.S * 0.04 * Math.sqrt(z), in2); } }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  },

  // ---------- a schermo ----------
  // dà vita a un <canvas>: pw e ph = misure a schermo; born = nasce adesso (o tra tot ms); calm = la piccola accanto all'Automix, sempre in vista;
  // wide = aperta in grande; each = chiamata a ogni fotogramma con le posizioni (etichette)
  put(el, c, rays, pw, ph, { born = false, ripe = 1, calm = false, wide = false, each = null, hubs = null, cam = null } = {}) {
    const k = wide ? Math.min(1.25, devicePixelRatio || 1) : Math.min(2, Math.max(1.5, devicePixelRatio || 1)); el.width = Math.round(pw * k); el.height = Math.round(ph * k); const t = performance.now(), P = this.from(c, rays, !wide && pw < ph * 1.3, wide);
    this.data.set(el, { P, web: hubs && this.web(P, hubs), cam, ripe, calm, wide, each, focus: -1, k, born: born && !this.still ? t + (born === true ? 0 : born) : 0, hot: 0, extra: 0, next: 0, g: el.getContext('2d') });
    this.io = this.io || new IntersectionObserver((L) => { for (const x of L) if (x.isIntersecting) { this.vis.add(x.target); this.paint(x.target, performance.now()); } else this.vis.delete(x.target); this.run(); });
    this.io.observe(el); this.paint(el, t);
  },
  get still() { return VoteUI.still; },
  // lampo: si illumina e pensa più in fretta, poi si calma
  rush(el) { const d = this.data.get(el); if (d) { d.hot = performance.now(); d.next = 0; } },
  focus(el, i) { const d = this.data.get(el); if (d && d.focus !== i) { d.focus = i; if (this.still) this.paint(el, performance.now()); } },
  // l'impulso lungo la spina: con la musica parte a ogni battito del brano in onda, altrimenti ogni tanto
  pulse(now) {
    const d = [decks.A, decks.B].filter((x) => x.a && Guard.onAir(x)).sort((x, y) => Guard.level(y) - Guard.level(x))[0]; this.live = !!d; if (!d) return (now / 3200) % 1.4;
    const b = d.beatOf(d.pos); return ((b % 1) + 1) % 1;
  },
  paint(el, now, run = -1) {
    const d = this.data.get(el); if (!d) return; const still = this.still, hot = d.hot && !still ? Math.max(0, 1 - (now - d.hot) / 1300) : 0; if (hot) d.extra += hot * 0.05;
    if (d.step) d.step(now); const beat = this.live && run >= 0 ? (1 - run) ** 3 * 0.35 : 0, G = this.draw(d.g, el.width, el.height, d.P, (still ? 3 : now / 1000) + d.extra, { grow: d.born ? clamp((now - d.born) / 1250, 0, 1) : 1, run: still ? -1 : run, hot: Math.max(hot ** 2, beat), ripe: d.ripe, focus: d.focus, wide: d.wide, cam: d.cam, web: d.web });
    if (d.each) d.each(G, d.k);
  },
  // un giro solo: 24 fotogrammi al secondo nelle schede; la piccola sempre in vista ne fa 14 con la musica e 9 da ferma, così il PC non scalda
  run() {
    if (this.timer || !this.vis.size || this.still || document.hidden) return; let fast = 0; for (const el of this.vis) { const d = this.data.get(el); if (d && d.wide) { fast = 26; break; } if (d && (!d.calm || d.hot)) fast = 42; }
    this.timer = setTimeout(() => {
      this.timer = 0; const now = performance.now(); let n = 0, r = -1; try { r = this.pulse(now); } catch (e) { }
      for (const el of this.vis) { if (!el.isConnected) { this.vis.delete(el); this.io.unobserve(el); continue; } const d = this.data.get(el); if (d.hot && now - d.hot > 1300) d.hot = 0; if (now + 8 < d.next || n++ >= this.MAX) continue; d.next = now + (d.wide ? 0 : d.calm && !d.hot ? (this.live ? 70 : 110) : 40); this.paint(el, now, r); }
      this.run();
    }, fast || (this.live ? 70 : 110));
  },

  // ---------- l'anima entra in MixMafia ----------
  // I punti escono dal cervello toccato e si allargano come un'onda, per un attimo compongono un cervello grande quanto lo schermo, poi si spezzano e
  // vanno a posarsi sui bordi dei riquadri, sui dischi e sulle onde, dove vibrano e si fondono. Tre secondi, un canvas che non prende clic e poi sparisce.
  shapes() {
    const L = [], box = (e, k) => { const r = e.getBoundingClientRect(); if (r.width > 20 && r.height > 8 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) L.push({ k, x: r.left, y: r.top, w: r.width, h: r.height, n: k === 'disc' ? r.width * 3 : k === 'wave' ? r.width * 0.55 : (r.width + r.height) * 0.6 }); };
    for (const e of document.querySelectorAll('.disc')) box(e, 'disc'); for (const e of document.querySelectorAll('.wv')) box(e, 'wave'); for (const e of document.querySelectorAll('.deck,.mixer,.panel,.fr-side,.fr-main')) box(e, 'edge'); return L;
  },
  invade(el) {
    const d = this.data.get(el), a = el.getBoundingClientRect(); if (this.still || !d || !a.width) return; if (this._inv) this._inv();
    const c = document.createElement('canvas'), W = (c.width = innerWidth), H = (c.height = innerHeight), g = c.getContext('2d'), P = d.P, A = P.A, F = this.F, sh = this.shapes(), tot = sh.reduce((s, x) => s + x.n, 0); c.className = 'soul-in'; document.body.append(c);
    // i punti di partenza sono quelli del cervello vero, con i suoi colori
    const src = []; for (let i = 0; i < P.n; i++) if (A[i * F + 7] === -1) src.push(i * F); const N = 2400, G = this.place(a.width, a.height, P, performance.now() / 1000 * P.slow, d.wide, d.cam), B = Math.min(H * 0.47, W * 0.3), Q = [], far = Math.hypot(W, H);
    for (let i = 0; i < N; i++) {
      const o = src[(i * 7919) % src.length], x = A[o], y = A[o + 1], z = A[o + 2], [px, py] = G.see(...G.brain(x, y, z)), p = { x0: a.left + px, y0: a.top + py, x1: W / 2 + (x + z * 0.12) * B, y1: H * 0.5 + (y - 0.05) * B, c: `rgb(${A[o + 3]},${A[o + 4]},${A[o + 5]})`, r: Math.random(), z };
      let q = Math.random() * tot, s = sh[0]; for (const e of sh) { q -= e.n; if (q < 0) { s = e; break; } } p.s = s; p.u = Math.random(); p.dir = Math.random() < 0.5 ? -1 : 1;
      p.d1 = (Math.hypot(p.x1 - p.x0, p.y1 - p.y0) / far) * 420 + p.r * 160; p.d2 = 1500 + Math.abs(x) * 160 + p.r * 260; Q.push(p);
    }
    Q.sort((x, y) => (x.c < y.c ? -1 : 1)); const E = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (x * 6 - 15) + 10)), t0 = performance.now(), END = 3700; let raf = 0;
    // dov'è il punto sul riquadro che ha scelto, e come vibra
    const land = (p, t) => { const s = p.s; if (!s) return [p.x1 + p.dir * 400 * p.u, p.y1 + 300 * p.u]; const vib = Math.sin(t / 26 + p.r * 60) * 2.2;
      if (s.k === 'disc') { const f = p.u * 6.283 + t * 0.0016, R = s.w / 2 * (p.r < 0.6 ? 1 : 0.35 + p.r * 0.6) + vib; return [s.x + s.w / 2 + Math.cos(f) * R, s.y + s.h / 2 + Math.sin(f) * R]; }
      if (s.k === 'wave') { const f = (p.u + t * 0.00006 * p.dir + 1) % 1; return [s.x + f * s.w, s.y + s.h / 2 + Math.sin(f * 60 + t / 90) * s.h * 0.34 * Math.sin(f * 9 + p.r) + vib]; }
      let q = ((p.u + t * 0.00004 * p.dir + 1) % 1) * 2 * (s.w + s.h); if (q < s.w) return [s.x + q, s.y + vib]; q -= s.w; if (q < s.h) return [s.x + s.w + vib, s.y + q]; q -= s.h; if (q < s.w) return [s.x + s.w - q, s.y + s.h + vib]; return [s.x + vib, s.y + s.h - (q - s.w)]; };
    const step = (now) => {
      const t = now - t0; if (t > END) return stop(); g.globalAlpha = 1; g.clearRect(0, 0, W, H); let last = '';
      for (const p of Q) {
        const e1 = E((t - p.d1) / 760), e2 = E((t - p.d2) / 720); let x = p.x0 + (p.x1 - p.x0) * e1, y = p.y0 + (p.y1 - p.y0) * e1, k = 0.7 + 0.3 * e1;
        const sw = Math.sin(Math.PI * e1) * 60 * (p.r - 0.5); x += sw * Math.cos(p.r * 40); y += sw * Math.sin(p.r * 40);
        if (e1 === 1 || e2) { const m = Math.sin(t / 70 + p.x1 / 46) * 2.4; x += m * 0.4; y += m; } // il cervello grande vibra come una corda
        if (e2) { const L = land(p, t); x += (L[0] - x) * e2; y += (L[1] - y) * e2;  }
        const out = clamp((END - t - p.r * 500) / 700, 0, 1); k *= out * (0.55 + 0.45 * clamp(0.5 + p.z, 0, 1)) * Math.min(1, t / 160); if (k < 0.02) continue;
        if (p.c !== last) g.fillStyle = last = p.c; g.globalAlpha = k; const s = p.r > 0.75 ? 3 : 2; g.fillRect(x, y, s, s);
      }
      raf = requestAnimationFrame(step);
    }, stop = (this._inv = () => { cancelAnimationFrame(raf); c.remove(); this._inv = null; }); raf = requestAnimationFrame(step); setTimeout(() => { if (c.isConnected) stop(); }, END + 1500);
  },
};
document.addEventListener('visibilitychange', () => Soul.run());
