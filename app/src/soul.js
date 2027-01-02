// ======================= Automix Soul: l'anima di un Automix =======================
// Un cervello di punti di luce che pensa: connessioni che si accendono, corrono da un punto all'altro e cambiano colore. Aperto (explore in style.js)
// ha anche spina dorsale e nervi. Ogni stile ha il suo aspetto (soul-look.js): le sei famiglie di switch (fusioni, voce, loop, eco, tagli, vinile) sono sei zone, più accese e
// gonfie quelle che quel DJ usa di più; il codice della scheda decide pieghe e colori. Stessi numeri = stessa anima su ogni PC.
// È una nuvola di punti scritta direttamente nei pixel: un solo giro di disegno per tutte, solo per quelle che si vedono. Con meno movimento, ferme.
const Soul = {
  // libera la scheda video solo quando la tela non è più sullo schermo: una tela che perde il contesto diventa bianca, e durante la dissolvenza si vedeva un lampo
  letGo(gl, cv) { const x = gl && gl.getExtension('WEBGL_lose_context'), go = () => { if (cv.isConnected) setTimeout(go, 120); else setTimeout(() => x.loseContext(), 200); }; if (x) go(); },
  MAX: 8, vis: new Set(), data: new WeakMap(), seen: new Set(), timer: 0, F: 11, // F: numeri per punto
  RGB: [[63, 162, 255], [98, 118, 255], [160, 128, 255], [226, 112, 214], [255, 108, 92], [255, 158, 66]],
  // zone sulla corteccia (davanti è a sinistra): fronte, tempia, sommità, nuca alta, nuca; la sesta è il cervelletto
  ZONE: [[-0.85, -0.1, 0.3], [-0.2, 0.42, 0.6], [-0.25, -0.7, 0.3], [0.38, -0.6, 0.35], [0.85, 0, 0.3], [0.64, 0.5, 0.2]],
  // dove si posano le etichette: sul lato che si vede; e i punti lungo la spina (genere, BPM, durata, volumi, in onda)
  SPOT: [[-0.8, -0.12, 0.4], [-0.16, 0.38, 0.62], [-0.3, -0.62, 0.36], [0.34, -0.56, 0.4], [0.86, -0.04, 0.3], [0.7, 0.5, 0.36]], NODE: [0.17, 0.33, 0.49, 0.65, 0.81, 0.96],
  // numeri della scheda → corpo. il cervello con un pezzetto di spina; big = più fitto, per la chat; open = la base di quello aperto (soul3d.js)
  // looks: l'aspetto delle dodici parti (soul-look.js). Cambiarne una non sposta un punto delle altre
  from(c, rays, { big = false, open = false, looks } = {}) {
    const rnd = Look.rng(c && c.id ? c.id : 'mixmafia'), LK = looks || Array(12).fill(Look.of(c));
    const R = rays && rays.some((x) => x) ? rays : [0.4, 0.4, 0.4, 0.4, 0.4, 0.4], sd = [rnd() * 6, rnd() * 6, rnd() * 6], at = R.map((_, i) => (LK[i].shift + i * LK[i].flip) % 6), pal = R.map((_, i) => LK[i].pal), col = at.map((k, i) => pal[i][k]), O = [];
    // un punto: x y z, colore, forza, w = quale parte (-1 cervello, -2 connessione), v = quanto è lontano dall'inizio, ph = fase, zona
    const add = (x, y, z, k, a, w = -1, v = 0, ph = rnd(), zi = -1, wh = w !== -2 && rnd() < 0.07) => { const q = wh ? [235, 238, 255] : k; O.push(x, y, z, q[0], q[1], q[2], a, w, v, ph, zi); }, GREY = [150, 160, 196], den = open ? 1.7 : big ? 1.8 : 0.62, skin = [], raw = []; // raw: la corteccia com'è prima dell'aspetto, uguale per tutti
    // pieghe: dove questa somma passa per zero c'è un solco
    const fold = (x, y, z) => Math.abs(Math.sin(7.2 * x + 2.3 * Math.sin(4.9 * y + sd[0]) + sd[1]) + Math.sin(7.8 * y + 2.4 * Math.sin(4.6 * x + sd[2]) + sd[0]) + 0.8 * Math.sin(6.4 * z + 2 * Math.sin(5.5 * x) + sd[1]));
    for (let i = 0, n = 0; n < 4680 * den && i < 32000; i++) {
      const u = rnd() * 2 - 1, f = rnd() * Math.PI * 2, q = Math.sqrt(1 - u * u), lobe = rnd() < 0.2; let x = q * Math.cos(f), y = q * Math.sin(f), z = u; const g = fold(x, y, z); if (g < 0.3 + rnd() * 0.45) continue;
      let zi = 0, best = 9; for (let m = 0; m < 5; m++) { const Z = this.ZONE[m], e = (x - Z[0]) ** 2 + (y - Z[1]) ** 2 + (Math.abs(z) - Z[2]) ** 2; if (e < best) { best = e; zi = m; } }
      const r = 1 + 0.05 * Math.min(1, g) + 0.09 * R[zi] * Math.exp(-best * 1.6) - (y < 0.25 ? 0.13 * Math.exp(-((z / 0.09) ** 2)) : 0);
      if (lobe) { zi = 1; x = -0.16 + x * 0.52; y = 0.36 + y * 0.23; z = Math.sign(z) * (0.4 + Math.abs(z) * 0.24); } else { x *= r; z *= r * 0.72 * (x < 0 ? 1 - x * x * 0.16 : 1); y = y > 0 ? y * r * 0.46 : y * r * 0.78 * (1 - 0.1 * x * x); }
      const r1 = rnd(), r2 = rnd(), r3 = rnd(), ph = rnd(), wh = rnd() < 0.07; if (n % 4 === 3) raw.push([x, y, z]); const Z = this.ZONE[zi], q4 = Look.skin(LK[zi], [x, y, z], [Z[0] * 0.8, Z[1] * 0.7, Z[2] * Math.sign(z)], r1, r2, r3); n++; if (!q4) continue; [x, y, z] = q4;
      add(x, y, z, col[zi], (0.3 + 0.7 * R[zi]) * (0.35 + 0.65 * Math.min(1, g * 0.75)) * q4[3], -1, 0, ph, zi, wh); if (n % 4 === 0) skin.push([x, y, z, zi]);
    }
    for (let i = 0; i < 546 * den; i++) { const u = rnd() * 2 - 1, f = rnd() * Math.PI * 2, q = Math.sqrt(1 - u * u), y = Math.round(q * Math.sin(f) * 7 + rnd() * 0.35) / 7; const r1 = rnd(), r2 = rnd(), r3 = rnd(), ph = rnd(), wh = rnd() < 0.07, p = Look.skin(LK[5], [0.64 + q * Math.cos(f) * 0.32, 0.5 + y * 0.22, u * 0.44], [0.6, 0.5, 0.2 * Math.sign(u)], r1, r2, r3); if (p) add(p[0], p[1], p[2], col[5], (0.25 + 0.75 * R[5]) * p[3], -1, 0, ph, 5, wh); }
    // il pensiero: catene che saltano tra punti vicini della corteccia. Partono più spesso dalle zone che quel DJ usa di più
    for (let k = 0, K = open ? 0 : big ? 40 : 16, tr = 0; k < K && tr < 2000; tr++) {
      let p = skin[(rnd() * skin.length) | 0]; if (!p || LK[p[3]].off || rnd() > 0.25 + R[p[3]]) continue; const zi = p[3], ph = rnd(), hops = 3 + ((rnd() * 4) | 0), n = big ? 13 : 7; k++;
      for (let j = 0; j < hops; j++) { let b = null, bd = 9; for (let t = 0; t < 14; t++) { const q = skin[(rnd() * skin.length) | 0], d = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (Math.abs(d - 0.34) < bd) { bd = Math.abs(d - 0.34); b = q; } }
        for (let i = 0; i < n; i++) { const e = i / n, arc = Math.sin(Math.PI * e) * 0.05; add(p[0] + (b[0] - p[0]) * e, p[1] + (b[1] - p[1]) * e - arc, p[2] + (b[2] - p[2]) * e, [at[zi], j, 0], 0.9, -2, (j + e) / hops, ph, zi); } p = b; }
    }
    for (let i = 0, n = open ? 0 : big ? 420 : 230; i < n; i++) { const e = rnd(), a = rnd() * 6.3, q = 0.085 * (1 - e * 0.35) * (0.75 + 0.25 * rnd()); add(0.36 + 0.1 * Math.sin(e * 2.6) + Math.cos(a) * q, 0.5 + e * 0.8, Math.sin(a) * q, GREY, (i % 5 ? 0.75 : 1) * (1.05 - e * 0.75)); }
    // la piccola vista da lontano: poche connessioni tra le stesse zone che si trovano entrando, dal nodo di una zona alla corteccia o a un'altra zona
    const link = []; if (!open) { const hub = this.SPOT.map((Z) => [Z[0] * 0.8, Z[1] * 0.84, Z[2] * 0.9]); for (let i = 0, tr = 0; i < 20 && tr < 900; tr++) { const m = (rnd() * 6) | 0; if (LK[m].off || rnd() > 0.2 + R[m]) continue; const o = hub[m], far = i % 3 === 0, q = far ? hub[(m + 1 + ((rnd() * 5) | 0)) % 6] : skin[(rnd() * skin.length) | 0], d = Math.hypot(q[0] - o[0], q[1] - o[1], q[2] - o[2]); if (!far && (d < 0.25 || d > 0.95)) continue; link.push({ a: o, b: [q[0], q[1], q[2]], k: at[m], pal: pal[m], ph: rnd(), up: (rnd() - 0.6) * 0.3 }); i++; } }
    return { A: new Float32Array(O), n: O.length / this.F, R, col, at, pal, looks: LK, link, skin: open ? skin : null, raw, rnd, tint: col[R.indexOf(Math.max(...R))], slow: c && c.len === 64 ? 0.8 : c && c.len === 8 ? 1.25 : 1, ph: rnd() * 6 };
  },
  // alone morbido dietro il cervello, disegnato una volta per colore
  halo(k) { k = k.join(); this._h = this._h || {}; if (this._h[k]) return this._h[k]; const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [o, a] of [[0, 0.55], [0.35, 0.3], [0.7, 0.07], [1, 0]]) r.addColorStop(o, `rgba(${k},${a})`); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return (this._h[k] = c); },
  // dove cade ogni parte in un canvas W×H, in questo istante
  place(W, H, P, T) {
    const S = Math.min(W, H) * 0.43, bx = W * 0.5 - S * 0.02, by = H * 0.4, yaw = Math.sin(T * 0.42 + P.ph) * 0.5 + 0.12, cy = Math.cos(yaw), sy = Math.sin(yaw);
    return { S, bx, by, cy, sy, brain: (x, y, z) => { const Zr = z * cy - x * sy; return [bx + (x * cy + z * sy) * S, by + (y + Zr * 0.1) * S, Zr]; } };
  },
  // un fotogramma nei pixel del canvas. grow 0…1 = i punti si radunano da una nuvola sparsa;
  // hot = lampo; ripe = quanti punti ha già (pochi voti, pochi punti)
  draw(g, W, H, P, t, { grow = 1, hot = 0, ripe = 1, life = null } = {}) {
    const I = g._im && g._im.width === W && g._im.height === H ? g._im : (g._im = g.createImageData(W, H)), D = I.data, A = P.A, T = t * P.slow, F = this.F, RGB = this.RGB; D.fill(0);
    const G = this.place(W, H, P, T), { S, bx, by, cy, sy } = G, big = H > 200 ? 2 : 1;
    const dot = (x, y, r, gg, b, k, z) => {
      if (k <= 0.02) return; x |= 0; y |= 0; if (x < 0 || y < 0 || x + z > W || y + z > H) return; k = k > 1 ? 255 : k * 255;
      for (let j = 0; j < z; j++) for (let i = 0; i < z; i++) { const o = ((y + j) * W + x + i) * 4, a = D[o + 3]; if (a) { const q = k / (a + k); D[o] += (r - D[o]) * q + 26; D[o + 1] += (gg - D[o + 1]) * q + 26; D[o + 2] += (b - D[o + 2]) * q + 26; } else { D[o] = r; D[o + 1] = gg; D[o + 2] = b; } D[o + 3] = a + k; }
    };
    const LV = life ? clamp(life.f, 0, 1) * life.lo + (1 - clamp(life.f, 0, 1)) * life.hi : 1; // life: l'onda che spegne o riaccende (vedi life sotto)
    const back = grow < 1, be = 1 - (1 - clamp(grow * 1.5, 0, 1)) ** 3;
    for (let i = 0, o = 0; i < P.n; i++, o += F) {
      const x = A[o], y = A[o + 1], z = A[o + 2], w = A[o + 7], v = A[o + 8], ph = A[o + 9], zi = A[o + 10]; let a = A[o + 6], X, Y, s = big, r = A[o + 3], gg = A[o + 4], b = A[o + 5];
      const Zr = z * cy - x * sy; X = bx + (x * cy + z * sy) * S; Y = by + (y + Zr * 0.1) * S; let lit = 0.22 + 0.78 * clamp(0.5 + Zr * 0.8, 0, 1);
      if (w === -2) {
        // il segnale corre lungo la catena; finito il giro la connessione riparte con un altro colore, come le bande di un encefalogramma
        const q = T * 0.38 + ph * 7, f = q % 1, e = Math.exp(-(((v - f * 1.5 + 0.12) / 0.13) ** 2)), k = (P.pal[zi] || RGB)[(r + (q | 0) * 2 + gg) % 6]; a = (0.1 + 1.25 * e) * (0.45 + 0.55 * lit); r = k[0] + (255 - k[0]) * e * 0.45; gg = k[1] + (255 - k[1]) * e * 0.45; b = k[2] + (255 - k[2]) * e * 0.45; if (e < 0.4) s = 1;
      } else {
        // onde lente di attività che attraversano la corteccia, ogni zona col suo ritmo
        a *= 2.1 * (lit + hot * 0.7) * (0.62 + 0.5 * Math.sin(T * (1.1 + zi * 0.23) - x * 4.2 + y * 2.6 + zi * 1.7) ** 2 + 0.16 * Math.sin(T * 3 + ph * 40)); if (ripe < 1 && ph > ripe) a *= 0.12; if (ph < 0.72) s = 1; a *= 0.34 + 0.66 * Math.min(1, ((X - bx) / S) ** 2 * 1.3 + ((Y - by) / S / 0.72) ** 2 * 1.3); // al centro più rado: si vede che dentro c'è altro
      }
      if (life) { const e = (1.3 - y) / 2.2 - life.f, l = e < 0 ? life.lo : life.hi, c = Math.exp(-e * e / 0.006), m = 58 + 0.3 * (r + gg + b) / 3, u = Math.min(1, l + c); r = m + (r - m) * u + 120 * c; gg = m + (gg - m) * u + 120 * c; b = m + 8 + (b - m - 8) * u + 120 * c; a *= (w === -2 ? l : 0.5 + 0.5 * l) + 2 * c; }
      if (back) { const q = 1 - be; X += Math.cos(ph * 97) * S * 2.4 * q * (0.4 + ph); Y += Math.sin(ph * 61) * S * 1.7 * q * (0.4 + ph); a *= 0.25 + 0.75 * be; }
      dot(X, Y, r, gg, b, a, s);
    }
    g.putImageData(I, 0, 0); g.globalCompositeOperation = 'destination-over'; g.globalAlpha = Math.min(1, 0.42 * be * ripe * (1 + hot) * LV); { const q = S * 1.05; g.drawImage(this.halo(P.tint), bx - q, by - q * 0.85, q * 2, q * 1.7); } g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; if (LV > 0.01) { g.globalCompositeOperation = 'lighter'; P.R.forEach((v, i) => { const Z = this.SPOT[i], [x, y] = G.brain(Z[0] * 0.8, Z[1] * 0.84, Z[2]), q = S * (0.12 + 0.3 * v) * (0.85 + 0.15 * Math.sin(T * 1.9 + i * 2)); g.globalAlpha = clamp((0.25 + 0.75 * v) * ripe * be + hot, 0, 1) * LV; g.drawImage(this.halo(P.col[i]), x - q, y - q, q * 2, q * 2); }); if (be === 1) this.links(g, G, P, T, ripe * LV, hot); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; } return G;
  },

  // le connessioni della piccola: ognuna si accende, lascia passare un impulso, si spegne e torna più tardi con un altro colore. Accese insieme sono sei o sette
  links(g, G, P, T, ripe, hot) {
    const S = G.S; for (const l of P.link) {
      const q = T * 0.17 + l.ph, f = (q % 1) / 0.34; if (f >= 1 || l.ph > ripe) continue; const k = l.pal[(l.k + (q | 0)) % 6], on = Math.min(1, Math.sin(Math.PI * f) * 1.5), a = G.brain(...l.a), b = G.brain(...l.b), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 + l.up * S, u = clamp(f * 1.5 - 0.25, 0, 1), v = 1 - u, x = v * v * a[0] + 2 * u * v * mx + u * u * b[0], y = v * v * a[1] + 2 * u * v * my + u * u * b[1];
      g.strokeStyle = `rgb(${k})`; g.lineWidth = clamp(S * 0.032, 1.2, 2.4); g.globalAlpha = on; g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(mx, my, b[0], b[1]); g.stroke();
      const r = S * 0.13; g.globalAlpha = on; g.drawImage(this.halo(k), x - r, y - r, r * 2, r * 2); g.drawImage(this.halo([255, 255, 255]), x - r * 0.5, y - r * 0.5, r, r); g.globalAlpha = 0.6 * on; g.drawImage(this.halo([255, 255, 255]), b[0] - r * 0.4, b[1] - r * 0.4, r * 0.8, r * 0.8);
    }
  },

  // ---------- a schermo ----------
  // dà vita a un <canvas>: pw e ph = misure a schermo; born = nasce adesso (o tra tot ms); calm = la piccola accanto all'Automix, sempre in vista;
  put(el, c, rays, pw, ph, { born = false, ripe = 1, calm = false, looks } = {}) {
    const k = Math.min(2, Math.max(1.5, devicePixelRatio || 1)); el.width = Math.round(pw * k); el.height = Math.round(ph * k); const t = performance.now(), P = this.from(c, rays, { big: ph > 90, looks });
    this.data.set(el, { P, ripe, calm, born: born && !this.still ? t + (born === true ? 0 : born) : 0, hot: 0, extra: 0, next: 0, g: el.getContext('2d') });
    this.look(el); this.paint(el, t);
  },
  // una tela col suo disegno (d.draw) nello stesso giro: la porta di Effect Lab
  watch(el, d) { this.data.set(el, { extra: 0, next: 0, hot: 0, ...d }); this.look(el); this.paint(el, performance.now()); },
  look(el) {
    this.io = this.io || new IntersectionObserver((L) => { for (const x of L) if (x.isIntersecting) { this.vis.add(x.target); this.paint(x.target, performance.now()); } else this.vis.delete(x.target); this.run(); });
    this.io.observe(el);
  },
  get still() { return VoteUI.still; },
  // spenta: grigia e ferma, senza connessioni. Un'onda sale dalla spina al cervello e porta via la vita, o la riporta. f = dov'è l'onda, lo e hi = vita sotto e sopra
  WAVE: 1500, DEAD: { f: 2, lo: 0, hi: 0 },
  life(el, on, now) { const d = this.data.get(el); if (!d || !d.g || !d.dead === on) return; d.dead = !on; d.wave = now || this.still || !this.vis.has(el) ? 0 : performance.now(); d.hot = 0; d.next = 0; this.paint(el, performance.now()); this.run(); },
  lifeOf(d, now) { const f = d.wave ? (now - d.wave) / this.WAVE * 1.3 - 0.15 : 2; if (f >= 1.15) d.wave = 0; return d.wave ? { f, lo: d.dead ? 0 : 1, hi: d.dead ? 1 : 0 } : d.dead ? this.DEAD : null; },
  // lampo: si illumina e pensa più in fretta, poi si calma
  rush(el) { const d = this.data.get(el); if (d && !d.dead) { d.hot = performance.now(); d.next = 0; } },
  // il battito del brano in onda, 0…1 (senza musica, uno ogni tanto)
  pulse(now) {
    const d = [decks.A, decks.B].filter((x) => x.a && Guard.onAir(x)).sort((x, y) => Guard.level(y) - Guard.level(x))[0]; this.live = !!d; if (!d) return (now / 3200) % 1.4;
    const b = d.beatOf(d.pos); return ((b % 1) + 1) % 1;
  },
  paint(el, now, run = -1) {
    const d = this.data.get(el); if (!d) return; const still = this.still, hot = d.hot && !still ? Math.max(0, 1 - (now - d.hot) / 1300) : 0; if (hot) d.extra += hot * 0.05;
    const beat = this.live && run >= 0 ? (1 - run) ** 3 * 0.35 : 0; if (d.draw) return d.draw(d, still ? 3 : now / 1000, beat); this.draw(d.g, el.width, el.height, d.P, (still ? 3 : now / 1000) + d.extra, { grow: d.born ? clamp((now - d.born) / 1250, 0, 1) : 1, hot: d.dead ? 0 : Math.max(hot ** 2, beat), ripe: d.ripe, life: this.lifeOf(d, now) });
  },
  // un giro solo: 24 fotogrammi al secondo nelle schede; la piccola sempre in vista ne fa 14 con la musica e 9 da ferma, così il PC non scalda
  run() {
    if (this.timer || !this.vis.size || this.still || document.hidden) return; let fast = 0, any = false; for (const el of this.vis) { const d = this.data.get(el); if (!d || (d.dead && !d.wave)) continue; any = true; if (!d.calm || d.hot || d.wave) fast = 42; } if (!any) return;
    this.timer = setTimeout(() => {
      this.timer = 0; const now = performance.now(); let n = 0, r = -1; try { r = this.pulse(now); } catch (e) { }
      for (const el of DjSoul.full ? [] : this.vis) { if (!el.isConnected) { this.vis.delete(el); this.io.unobserve(el); continue; } const d = this.data.get(el); if (d.hot && now - d.hot > 1300) d.hot = 0; if ((d.dead && !d.wave) || now + 8 < d.next || n++ >= this.MAX) continue; d.next = now + (d.calm && !d.hot && !d.wave ? (this.live ? 70 : 110) : 40); this.paint(el, now, r); }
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
    const src = []; for (let i = 0; i < P.n; i++) if (A[i * F + 7] === -1) src.push(i * F); const N = 2400, G = d.at ? null : this.place(a.width, a.height, P, performance.now() / 1000 * P.slow), B = Math.min(H * 0.47, W * 0.3), Q = [], far = Math.hypot(W, H);
    for (let i = 0; i < N; i++) {
      const o = src[(i * 7919) % src.length], x = A[o], y = A[o + 1], z = A[o + 2], [px, py] = G ? G.brain(x, y, z) : d.at([x, y, z]), p = { x0: a.left + px, y0: a.top + py, x1: W / 2 + (x + z * 0.12) * B, y1: H * 0.5 + (y - 0.05) * B, c: `rgb(${A[o + 3]},${A[o + 4]},${A[o + 5]})`, r: Math.random(), z };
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
