// La porta di Effect Lab: la sinapsi in piccolo, viva come il cervellino accanto a "Mixa ora" e disegnata nel suo stesso giro (Soul.run), quindi solo quando si vede.
// Due cellule di puntini, tre fasci con gli impulsi che passano, e al centro il nucleo con la forma dell'ultimo switch su cui si è lavorato. Col mouse sopra si tende verso la mano.
const LabCell = {
  C: [[63, 162, 255], [255, 122, 61], [167, 139, 250]], el: null, mx: 0, my: 0, on: 0, over: false,
  make() {
    let s = 4211; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, A = [], ball = () => { const z = R() * 2 - 1, f = R() * 6.283, q = Math.sqrt(1 - z * z); return [q * Math.cos(f), q * Math.sin(f), z]; };
    // x y z, gruppo (0 1 cellule, 2 fasci, 3 nucleo), u lungo il filo (-1 = membrana), fase
    for (const g of [0, 1]) { for (let i = 0; i < 420; i++) { const d = ball(), r = i % 4 ? 0.94 + 0.1 * R() : R() ** 0.5; A.push(d[0] * r, d[1] * r, d[2] * r, g, -1, R()); } for (let i = 0; i < 64; i++) { const d = ball(), b = ball(), f = R(); for (let k = 1; k < 11; k++) { const u = k / 10 * (i % 3 ? 1 : 1.4), w = Math.sin(3.14 * Math.min(1, u)) * 0.2; A.push(d[0] * u + b[0] * w, d[1] * u + b[1] * w, d[2] * u + b[2] * w, g, u, f); } } }
    for (let b = 0; b < 3; b++) for (let i = 0; i < 4; i++) { const f = R(), j = (R() - 0.5) * (b === 2 ? 0.2 : 0.08); for (let k = 0; k < 46; k++) A.push(b, j, 0, 2, (k + R()) / 46, f); }
    for (let i = 0; i < 360; i++) A.push(R(), R(), R(), 3, i, R()); return new Float32Array(A);
  },
  // mette la tela nella porta; la porta si ridisegna spesso, la tela resta la stessa
  put(box) {
    if (!box) return; if (!this.el) { const c = (this.el = document.createElement('canvas')); c.className = 'lab-cell'; c.width = 276; c.height = 148; c.setAttribute('aria-hidden', 'true'); this.A = this.make(); }
    box.prepend(this.el); Soul.watch(this.el, { calm: true, g: this.el.getContext('2d'), draw: (d, t, beat) => this.draw(d.g, t, beat) }); const D = Soul.data.get(this.el); this.over = false; this.on = 0;
    this.warm(); box.onpointerenter = box.onfocus = () => this.warm(true);
    box.onpointermove = (e) => { const r = this.el.getBoundingClientRect(); this.mx = (e.clientX - r.left) / r.width * 276; this.my = (e.clientY - r.top) / r.height * 148; if (!this.over) { this.over = true; D.calm = false; D.next = 0; Soul.run(); } }; box.onpointerleave = () => { this.over = false; D.calm = true; };
  },
  // la sinapsi grande si prepara prima del clic: a porta visibile, nei momenti liberi e mai durante un passaggio. Dopo la chiusura, quando la mano torna sulla porta
  warm(now) {
    if (now) return LabOrg.warm(); if (this.set) return; this.set = true; const later = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 600);
    const go = () => { if (!this.el.offsetParent || document.hidden || Automix.trans) return void setTimeout(go, 1500); later(() => LabOrg.warm()); }; setTimeout(go, 500);
  },
  draw(g, t, beat) {
    if (typeof LabUI !== 'undefined' && LabUI.cur && g._im) return; const W = 276, H = 148, I = g._im || (g._im = g.createImageData(W, H)), D = I.data, A = this.A, K = this.C, S = 44, cx = [45, 231], cy = 74, yaw = Math.sin(t * 0.35) * 0.5, co = Math.cos(yaw), si = Math.sin(yaw); D.fill(0);
    this.on += ((this.over ? 1 : 0) - this.on) * 0.22; const on = this.on, mx = this.mx, my = this.my, q = Lab.now || Lab.BASE, F = LabOrg.F, sp = t * (LabOrg.SPIN[q.main] || 0.15) * 1.6, cs = Math.cos(sp), ss = Math.sin(sp);
    const dot = (x, y, c, a, hot, z) => {
      if (on > 0.02) { const dx = mx - x, dy = my - y, e = Math.exp(-(dx * dx + dy * dy) / 1500) * on; x += dx * e * 0.42; y += dy * e * 0.42; a *= 1 + 1.4 * e; hot = Math.min(1, hot + e * 0.25); } x |= 0; y |= 0; if (x < 0 || y < 0 || x + z > W || y + z > H || a < 0.02) return; a = Math.min(1, a) * 255; const r = c[0] + (255 - c[0]) * hot, gg = c[1] + (255 - c[1]) * hot, b = c[2] + (255 - c[2]) * hot;
      for (let j = 0; j < z; j++) for (let i = 0; i < z; i++) { const o = ((y + j) * W + x + i) * 4, p = D[o + 3]; if (p) { const m = a / (p + a); D[o] += (r - D[o]) * m + 8; D[o + 1] += (gg - D[o + 1]) * m + 8; D[o + 2] += (b - D[o + 2]) * m + 8; } else { D[o] = r; D[o + 1] = gg; D[o + 2] = b; } D[o + 3] = p + a; }
    };
    for (let i = 0; i < A.length; i += 6) {
      const x = A[i], y = A[i + 1], z = A[i + 2], k = A[i + 3], u = A[i + 4], f = A[i + 5];
      if (k < 2) {
        const w = 1 + 0.09 * Math.sin(3 * y + 2 * x + t * 0.95 + k * 2) + 0.06 * Math.sin(4 * z - t * 1.4) + beat * 0.25, X = (x * co + z * si) * w, Z = z * co - x * si, lit = 0.4 + 0.6 * clamp(0.5 + Z * 0.6, 0, 1);
        const e = u > 0 ? Math.exp(-(((u - (t * 0.3 + f * 9) % 1 * 2.2) * 5) ** 2)) : 0; dot(cx[k] + X * S, cy + y * w * S * 1.16, K[k], (u > 0 ? 0.36 + 0.9 * e : 0.95 * (0.65 + 0.4 * Math.sin(t * 1.3 + f * 30))) * lit, e * 0.55 + (f > 0.93 ? 0.7 : 0), u < 0 && f > 0.8 ? 3 : 2);
      } else if (k === 2) {
        const h = [-62, 0, 62][x], v = 1 - u, X = 45 * v ** 3 + 3 * 100 * v * v * u + 3 * 176 * v * u * u + 231 * u ** 3, Y = cy + h * 1.0 * 3 * v * u * 0.75 + (y * 60 + 3 * Math.sin(t * 1.1 + f * 20 + u * 5)) * Math.sin(3.14 * u), e = Math.exp(-(((u - ((t * 0.36 + f * 7) % 1) * 1.5 + 0.2) * 9) ** 2)), a = K[0], b = K[1];
        dot(X, Y, [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u], 0.6 + 0.6 * e, e * 0.6, e > 0.6 ? 3 : 2);
      } else { const p = F[q.main](u, x, y, z, q.rate), r = 47 * (1 + beat * 0.3 + 0.05 * Math.sin(t * 1.7 + f * 6)), Y = p[1] * cs - p[2] * ss, Z = p[1] * ss + p[2] * cs; dot(138 + (p[0] * 0.8 + Z * 0.55) * r, cy - Y * r, K[2], 0.95, f > 0.92 ? 0.7 : 0, 2); }
    }
    g.putImageData(I, 0, 0); g.globalCompositeOperation = 'lighter'; [[cx[0], 62, K[0]], [cx[1], 62, K[1]], [138, 50, K[2]]].forEach(([x, r, c], i) => { r *= 1 + 0.06 * Math.sin(t * 1.5 + i * 2) + beat * 0.4; g.globalAlpha = 0.8 + on * 0.2; g.drawImage(Soul.halo(c), x - r, cy - r, r * 2, r * 2); g.globalAlpha = i < 2 ? 0.9 : 0.3; g.drawImage(Soul.halo([255, 255, 255]), x - r * 0.2, cy - r * 0.2, r * 0.4, r * 0.4); }); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  }
};
