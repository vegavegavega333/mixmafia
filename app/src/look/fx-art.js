// I disegni degli switch in stile Soul: fasci di fili, polvere e cellule. Blu chi esce, arancio chi entra, viola dove si toccano.
// Da soli sono fermi: ognuno si dipinge una volta sola e resta un'immagine, quindi non pesano. Da sinistra a destra scorre il tempo dello switch.
const FxArt = {
  W: 100, H: 40, K: 3, A: [63, 162, 255], B: [255, 122, 61], V: [167, 139, 250], _u: {},
  // l'immagine entra subito se è già dipinta, sennò un attimo dopo, uno alla volta, così l'apertura non rallenta (niente requestIdleCallback: a PC occupato li faceva aspettare mezzo minuto)
  img(id) { const u = this._u[id]; if (!u) { this.todo.add(id); this.soon(); } return `<img class="fxg" data-k="${id}" ${u ? `src="${u}"` : `data-art="${id}"`} alt="" draggable="false">`; },
  todo: new Set(), soon() { if (this.wait) return; this.wait = true; setTimeout(() => { this.wait = false; const id = this.todo.values().next().value; if (!id) return; this.todo.delete(id); const u = this.url(id); document.querySelectorAll(`img[data-art="${id}"]`).forEach((e) => { e.src = u; e.removeAttribute('data-art'); }); if (this.todo.size) this.soon(); }, 20); },
  url(id) {
    if (this._u[id]) return this._u[id];
    const c = document.createElement('canvas'), K = this.K; c.width = this.W * K; c.height = this.H * K; const g = c.getContext('2d'); g.scale(K, K); g.globalCompositeOperation = 'lighter'; g.lineCap = g.lineJoin = 'round';
    let s = 7; for (const k of id) s = (s * 31 + k.charCodeAt(0)) % 2147483647; this.R = () => (s = (s * 16807) % 2147483647) / 2147483647; this.g = g; this.D[id](this); return (this._u[id] = c.toDataURL());
  },
  // ---------- al passaggio: una volta sola si vede lo switch accadere, poi torna il disegno fermo ----------
  // Il disegno è già una linea del tempo: si abbassa la luce e la si riaccende da sinistra a destra, con un chiarore dove "suona adesso".
  // HEAD = dove si è arrivati (0-100) al momento t (0-1), se non è un cammino regolare; SPIN = dischi e bobine che girano (sempre giri interi, così alla fine combaciano col disegno fermo); DROP = dove esplode il nuovo.
  MS: 1700, DROP: { roll: 77, bridge: 80, brake: 79, tapestop: 79, backspin: 74, scratch: 77, spinback: 77, longspin: 82, baby: 77, rewind: 78, release: 77, drag: 78, transformer: 79, slam: 68, silence: 72 },
  HEAD: {
    roll: (t) => { const X = [4, 20, 33, 43, 50.5, 56, 60.5, 64, 77], i = X.length * Math.min(1, t / 0.72); return t < 0.72 ? X[Math.floor(i)] : 77 + (t - 0.72) * 90; },
    brake: (t) => t < 0.72 ? 74 * (1 - (1 - t / 0.72) ** 2.2) : 77 + (t - 0.72) * 90, tapestop: (t) => t < 0.72 ? 64 * (1 - (1 - t / 0.72) ** 2.2) : 77 + (t - 0.72) * 90,
    backspin: (t) => t < 0.66 ? 55 * Math.min(1, t / 0.2) : 72 + (t - 0.66) * 85, scratch: (t) => t < 0.72 ? 66 * t / 0.72 + 9 * Math.sin(t / 0.72 * 18.85) : 75 + (t - 0.72) * 95,
    spinback: (t) => t < 0.7 ? 68 * (1 - (1 - t / 0.7) ** 2.4) : 75 + (t - 0.7) * 90, longspin: (t) => t < 0.78 ? 76 * (1 - (1 - t / 0.78) ** 1.7) : 80 + (t - 0.78) * 100,
    baby: (t) => t < 0.72 ? 66 * t / 0.72 + 6 * Math.sin(t / 0.72 * 25.13) : 75 + (t - 0.72) * 95, rewind: (t) => t < 0.72 ? 70 * t / 0.72 : 76 + (t - 0.72) * 90,
    silence: (t) => t < 0.36 ? 38 * t / 0.36 : t < 0.64 ? 39 : 70 + (t - 0.64) * 85
  },
  SPIN: { brake: [[21, 20, 18, (t) => 12.566 * (1 - (1 - Math.min(1, t / 0.72)) ** 2.2)]], tapestop: [12, 46].map((x) => [x, 15, 10.8, (t) => 8.378 * (1 - (1 - Math.min(1, t / 0.72)) ** 2.2)]), spinback: [[18, 20, 15.5, (t) => -12.566 * (1 - (1 - Math.min(1, t / 0.7)) ** 2.4)]], rewind: [[16, 20, 12.5, (t) => -6.283 * Math.min(1, t / 0.72)]], backspin: [[26, 20, 22, (t) => -12.566 * Math.max(0, Math.min(1, (t - 0.12) / 0.54)) ** 2]] },
  play(img) {
    const id = img && img.dataset.k; if (!id || !img.naturalWidth || img._on || !img.offsetWidth || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const K = this.K, W = this.W * K, H = this.H * K, mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')]; }, [c, g] = mk(), [m, q] = mk(), head = this.HEAD[id] || ((t) => t * 104), drop = this.DROP[id], spin = this.SPIN[id] || [], t0 = performance.now();
    c.className = 'fxg-live'; c.setAttribute('aria-hidden', 'true'); c.style.cssText = `left:${img.offsetLeft}px;top:${img.offsetTop}px;width:${img.offsetWidth}px;height:${img.offsetHeight}px`; img._on = true; img.after(c); img.style.visibility = 'hidden';
    const end = () => { c.remove(); img._on = false; img.style.visibility = ''; }, lay = (x0, x1, stops, a, how) => { q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, W, H); q.drawImage(f, 0, 0); q.globalCompositeOperation = 'destination-in'; const z = q.createLinearGradient(x0 * K, 0, x1 * K, 0); stops.forEach((v, i) => z.addColorStop(i / (stops.length - 1), `rgba(0,0,0,${v})`)); q.fillStyle = z; q.fillRect(0, 0, W, H); g.globalCompositeOperation = how; g.globalAlpha = a; g.drawImage(m, 0, 0); };
    const [f, fg] = mk(); let hit = 0;
    const step = (now) => {
      const T = (now - t0) / this.MS; if (T >= 1 || !c.isConnected) return end(); const t = Math.max(0, Math.min(1, (T - 0.06) / 0.82)), x = head(t), out = Math.max(0, (T - 0.88) / 0.12), low = 1 - 0.76 * Math.min(1, T / 0.06) * (1 - out);
      // dischi e bobine: lo stesso disegno, girato dentro il suo cerchio
      fg.setTransform(1, 0, 0, 1, 0, 0); fg.globalCompositeOperation = 'source-over'; fg.clearRect(0, 0, W, H); fg.drawImage(img, 0, 0, W, H);
      for (const [cx, cy, r, a] of spin) { fg.save(); fg.beginPath(); fg.arc(cx * K, cy * K, r * K, 0, 6.3); fg.clip(); fg.clearRect(0, 0, W, H); fg.translate(cx * K, cy * K); fg.rotate(a(t)); fg.drawImage(img, -cx * K, -cy * K, W, H); fg.restore(); }
      g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.globalAlpha = low; g.drawImage(f, 0, 0);
      lay(x - 7, x + 1, [1, 0], 1, 'source-over'); if (t < 1) lay(x - 11, x + 4, [0, 1, 0], 0.9, 'lighter');
      if (drop) { if (!hit && x >= drop - 1) hit = now; if (hit) { const e = (now - hit) / 420; if (e < 1) { const r = (8 + 20 * e) * K, z = g.createRadialGradient(drop * K, H / 2, 0, drop * K, H / 2, r); z.addColorStop(0, this.ink(this.B, 0.75 * (1 - e), 0.5)); z.addColorStop(1, this.ink(this.B, 0)); g.globalAlpha = 1; g.globalCompositeOperation = 'lighter'; g.fillStyle = z; g.fillRect(0, 0, W, H); } } }
      requestAnimationFrame(step);
    }; step(t0);
  },
  // col mouse parte fermandosi un attimo sul riquadro (attraversandolo no); col dito quando lo si sceglie
  hover() {
    let k; const art = (e) => { const b = e.target.closest && e.target.closest('.fxcard'); return b && b.querySelector('.fxg'); }, go = (e) => this.play(art(e));
    document.addEventListener('pointerover', (e) => { const b = e.target.closest && e.target.closest('.fxcard'); if (e.pointerType !== 'mouse' || !b || b.contains(e.relatedTarget)) return; clearTimeout(k); k = setTimeout(go, 90, e); });
    document.addEventListener('pointerout', (e) => { const b = e.target.closest && e.target.closest('.fxcard'); if (b && !b.contains(e.relatedTarget)) clearTimeout(k); });
    document.addEventListener('click', (e) => { if (e.pointerType && e.pointerType !== 'mouse') go(e); });
  },
  ink: (c, a, hot = 0) => `rgba(${c.map((v) => Math.round(v + (255 - v) * hot))},${Math.max(0, Math.min(1, a)).toFixed(3)})`,
  dot(x, y, c, a, r = 0.45, hot = 0) { const g = this.g; g.fillStyle = this.ink(c, a, hot); g.beginPath(); g.arc(x, y, r, 0, 6.3); g.fill(); },
  glow(x, y, r, c, a) { const g = this.g, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, this.ink(c, a)); q.addColorStop(0.4, this.ink(c, a * 0.35)); q.addColorStop(1, this.ink(c, 0)); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); },
  // fascio: f(u) = punto, w = apertura, a = luce, n = fili attorno a quello portante (che dà il senso al disegno)
  strand(c, f, { w = () => 3.2, a = () => 1, n = 7, core = 1.45, dust = 60, N = 56, wide = false } = {}) {
    const g = this.g, R = this.R, at = (u, o) => { const p = f(u), q = f(Math.min(1, u + 0.01)), z = f(Math.max(0, u - 0.01)), dx = q[0] - z[0], dy = q[1] - z[1], l = Math.hypot(dx, dy) || 1; return [p[0] - dy / l * o, p[1] + dx / l * o]; };
    const line = (off, lw, k, hot) => { let p = at(0, off(0)); for (let i = 1; i <= N; i++) { const u = i / N, q = at(u, off(u)), al = a(u - 0.5 / N) * k; if (al > 0.02) { g.strokeStyle = this.ink(c, al, hot); g.lineWidth = lw; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); } p = q; } };
    g.lineCap = 'butt'; line(() => 0, core * 3, 0.1, 0); g.globalCompositeOperation = 'source-over'; // le linee si coprono: sommate, l'arancio diventerebbe giallo
    for (let i = 0; i < n; i++) { const s = (i + 0.5) / n * 2 - 1, f1 = R() * 6.3, k = 3 + R() * 4; line((u) => w(u) * s * (0.72 + 0.28 * Math.sin(u * k + f1)) * (wide ? 1 : 0.25 + 0.75 * Math.sin(3.1415 * u) ** 0.5), 0.5, 0.66, 0.1); }
    line(() => 0, core, 0.95, 0.06); g.lineCap = 'round'; g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < dust; i++) { const u = R(), s = (R() + R() - 1) * 1.9, p = at(u, w(u) * s); this.dot(p[0], p[1], c, a(u) * (0.35 + 0.5 * R()), 0.22 + 0.28 * R(), R() * 0.5); }
  },
  // cellula: alone, membrana di puntini, nucleo acceso
  cell(x, y, r, c, a = 1, ry = r) {
    const R = this.R, n = Math.round(26 + r * 9); this.glow(x, y, Math.max(r, ry) * 1.9, c, 0.5 * a);
    for (let i = 0; i < n; i++) { const t = i / n * 6.283 + R() * 0.2, k = 0.93 + 0.14 * R(); this.dot(x + Math.cos(t) * r * k, y + Math.sin(t) * ry * k, c, 0.85 * a, 0.36, 0.25 * R()); }
    for (let i = 0; i < n; i++) { const t = R() * 6.283, k = R() ** 0.7 * 0.9; this.dot(x + Math.cos(t) * r * k, y + Math.sin(t) * ry * k, c, 0.6 * a, 0.3, 0.4 * R()); }
    this.glow(x, y, Math.min(r, ry) * 0.6, [255, 255, 255], 0.95 * a);
  },
  // anello: membrana aperta, per loop e dischi
  ring(x, y, r, c, a = 1, lw = 1.2, ry = r) { const g = this.g, R = this.R; for (const [k, w, al] of [[1, lw * 3, 0.1], [1, lw, 0.9], [0.86, 0.4, 0.4], [1.13, 0.4, 0.3]]) { g.strokeStyle = this.ink(c, al * a, 0.1); g.lineWidth = w; g.beginPath(); g.ellipse(x, y, r * k, ry * k, 0, 0, 6.3); g.stroke(); } for (let i = 0; i < 12 + r * 3; i++) { const t = R() * 6.3, k = 0.8 + 0.45 * R(); this.dot(x + Math.cos(t) * r * k, y + Math.sin(t) * ry * k, c, 0.6 * a, 0.3, 0.3); } },
  // colpo: una membrana in verticale
  hit(x, h, c, a = 1, y = 20) { this.strand(c, (u) => [x + Math.sin(u * 3.14) * 0.5, y - h + 2 * h * u], { w: () => 1.1, a: (u) => a * (0.35 + 0.65 * Math.sin(3.14 * u)), n: 2, core: 1.5, dust: 12, N: 16 }); },
  // il drop: chi entra si accende di colpo e va avanti pieno
  drop(x, r = 7) { const y = 20, B = this.B; this.strand(B, (u) => [x + (98 - x) * u, y], { w: () => 4.6, n: 8, a: (u) => 1 - 0.45 * u, dust: 40, core: 1.9 }); this.cell(x, y, r, B, 1, r * 1.5); },
  // chi entra cresce da sotto
  rise(from = 0.3, y0 = 35, y1 = 9) { this.strand(this.B, (u) => { const k = Math.max(0, (u - from) / (1 - from)), e = k * k * (3 - 2 * k); return [2 + 95 * u, y0 + (y1 - y0) * e]; }, { w: (u) => 0.7 + 3 * Math.max(0, (u - from) / (1 - from)), a: (u) => 0.5 + 0.5 * u, n: 6, dust: 40 }); },
  D: {
    bassswap(o) { const s = (d) => (u) => { const k = Math.min(1, Math.max(0, (u - 0.34) / 0.32)), e = k * k * (3 - 2 * k); return [2 + 96 * u, 20 + d * 11 * (1 - 2 * e)]; }; o.strand(o.A, s(-1), { a: (u) => 1 - 0.3 * u }); o.strand(o.B, s(1), { a: (u) => 0.7 + 0.3 * u }); o.cell(50, 20, 5, o.V); },
    xfilter(o) { const f = (d) => (u) => [2 + 96 * u, 20 + d * 10 * Math.cos(u * 3.1416)]; o.strand(o.A, f(-1), { w: (u) => 9.5 * (1 - u) + 0.3, n: 12, wide: true, a: (u) => 1 - 0.45 * u, dust: 80 }); o.strand(o.B, f(1), { w: (u) => 9.5 * u + 0.3, n: 12, wide: true, a: (u) => 0.55 + 0.45 * u, dust: 80 }); },
    eqblend(o) { [[8, 74], [20, 50], [32, 26]].forEach(([y, x]) => { o.strand(o.A, (u) => [2 + (x - 2) * u, y], { w: () => 1.9, n: 4, dust: 22 }); o.strand(o.B, (u) => [x + (98 - x) * u, y], { w: () => 1.9, n: 4, dust: 22 }); o.cell(x, y, 3.3, o.V); }); },
    vocalswap(o) { const v = (c, x, w) => o.strand(c, (u) => [x + w * u, 12 + Math.sin(u * 25.13) * 7.5 * Math.sin(3.1416 * u) ** 0.6], { w: () => 1.6, n: 4, N: 90 }); o.strand(o.B, (u) => [2 + 96 * u, 33], { w: () => 2.4 }); v(o.A, 2, 50); v(o.B, 56, 42); },
    weave(o) { const s = (d) => (u) => [2 + 96 * u, 20 + d * 10.5 * Math.cos(u * 9.425)], g = o.g; for (let i = 1; i < 24; i++) { const u = i / 24, h = 10.5 * Math.cos(u * 9.425); g.strokeStyle = o.ink(o.V, 0.34); g.lineWidth = 0.5; g.beginPath(); g.moveTo(2 + 96 * u, 20 - h); g.lineTo(2 + 96 * u, 20 + h); g.stroke(); } o.strand(o.A, s(-1), { w: () => 1.7, n: 4, N: 80 }); o.strand(o.B, s(1), { w: () => 1.7, n: 4, N: 80 }); },
    breakdown(o) { const R = o.R; o.strand(o.A, (u) => [2 + 46 * u, 10 + 9 * u * u], { w: (u) => 2 + 7 * u, a: (u) => (1 - u) ** 0.9, n: 9, dust: 60 }); o.strand(o.B, (u) => [52 + 46 * u, 10 + 9 * (1 - u) ** 2], { w: (u) => 9 - 7 * u, a: (u) => u ** 0.9, n: 9, dust: 60 }); for (let i = 0; i < 190; i++) { const x = 50 + (R() + R() + R() - 1.5) * 32, y = 21 + (R() + R() - 1) * 15; o.dot(x, y, x < 44 ? o.A : x > 56 ? o.B : o.V, 0.75, 0.25 + 0.3 * R(), R() * 0.4); } },
    looproll(o) { [[14, 11, 1], [38, 7.5, 0.95], [55, 5, 0.9], [66.5, 3.2, 0.85]].forEach(([x, r, a]) => o.ring(x, 14, r, o.A, a, 1.6)); o.rise(0.45, 35, 10); },
    hook(o) { [[17, 1, 1], [46, 0.72, 0.75], [68, 0.48, 0.5]].forEach(([x, k, a]) => { [3, 7, 11, 6, 9, 4].forEach((h, i) => o.hit(x + (i - 2.5) * 4.4 * k, h * k, o.A, a, 14)); }); o.rise(0.5, 35, 10); },
    roll(o) { [4, 20, 33, 43, 50.5, 56, 60.5, 64].forEach((x, i) => o.hit(x, 13, o.A, 0.8 + i * 0.03)); o.drop(77); },
    // ponte: i colpi blu cambiano passo e diventano quelli del nuovo
    bridge(o) { [4, 17, 29, 40, 50, 59, 67].forEach((x, i) => o.hit(x, 12 - i * 0.6, i < 3 ? o.A : i < 5 ? o.V : o.B, 0.95 - i * 0.03)); o.strand(o.V, (u) => [4 + 63 * u, 34 - 9 * Math.sin(3.1416 * u)], { w: () => 1.6, n: 3, dust: 24 }); o.drop(80); },
    echo(o) { [[11, 9, 1], [32, 6.8, 0.75], [49, 5, 0.52], [63, 3.6, 0.36], [74, 2.5, 0.24]].forEach(([x, r, a]) => o.cell(x, 14, r, o.A, a)); o.rise(0.4, 35, 10); },
    brake(o) { o.ring(21, 20, 16, o.A, 1, 1.6); for (const r of [12.5, 9.6, 6.9]) o.ring(21, 20, r, o.A, 0.42, 0.7); o.cell(21, 20, 3, o.A); [41, 46, 53, 63].forEach((x, i) => o.hit(x, 11 - i * 2.4, o.A, 0.95 - i * 0.2)); o.drop(79); },
    tapestop(o) { for (const x of [12, 46]) { o.ring(x, 15, 10, o.A, 1, 1.5); o.cell(x, 15, 3, o.A); for (let i = 0; i < 3; i++) { const t = i * 2.094 + x; o.strand(o.A, (u) => [x + Math.cos(t) * (3 + 6 * u), 15 + Math.sin(t) * (3 + 6 * u)], { n: 0, core: 1, dust: 0, N: 6 }); } } o.strand(o.A, (u) => [12 + 34 * u, 25 + 10 * Math.sin(3.1416 * u)], { w: () => 1.4, n: 3, dust: 20 }); o.drop(79); },
    backspin(o) { o.strand(o.A, (u) => { const t = 0.4 - u * 15, r = 16.5 * (1 - u * 0.86); return [26 + Math.cos(t) * r * 1.12, 20 + Math.sin(t) * r]; }, { w: () => 1, n: 3, N: 130, a: (u) => 1 - 0.35 * u, core: 1.6 }); const g = o.g; g.strokeStyle = o.ink(o.A, 1, 0.3); g.lineWidth = 1.7; g.beginPath(); g.moveTo(37.5, 25); g.lineTo(43, 27); g.lineTo(47.5, 22.5); g.stroke(); o.drop(74); },
    scratch(o) { o.strand(o.A, (u) => { const k = u * 9, i = Math.floor(k), t = k - i, e = t * t * (3 - 2 * t); return [2 + 60 * u, 20 + (i % 2 ? 1 : -1) * (12 - 24 * e)]; }, { w: () => 1.5, n: 3, N: 140, dust: 60, core: 1.6 }); o.drop(77); },
    // spinback: il disco scatta indietro, poi i colpi sono sempre più deboli e lontani
    spinback(o) { o.ring(18, 20, 14, o.A, 1, 1.5); for (let i = 0; i < 3; i++) { const t0 = i * 2.094; o.strand(o.A, (u) => { const t = t0 - u * 1.5, r = 3.5 + 8 * u; return [18 + Math.cos(t) * r, 20 + Math.sin(t) * r]; }, { n: 0, core: 1.1, dust: 4, N: 14 }); } o.cell(18, 20, 2.6, o.A); [37, 42, 49, 58, 68].forEach((x, i) => o.hit(x, 14 - i * 2.5, o.A, 1 - i * 0.16)); o.drop(77); },
    // long backspin: una molla stretta che si apre man mano che il disco rallenta
    longspin(o) { o.strand(o.A, (u) => { const t = 36.2 * (1 - (1 - u) ** 1.45), a = 11.5 - 4 * u; return [9 + 62 * u ** 1.35 - Math.cos(t) * 5.5, 20 + Math.sin(t) * a]; }, { w: () => 0.8, n: 2, N: 260, a: (u) => 1 - 0.45 * u, core: 1.25, dust: 50 }); o.drop(82, 6.5); },
    // baby: avanti e indietro sullo stesso colpo, quattro volte
    baby(o) { [8, 25, 42, 59].forEach((x) => { o.strand(o.A, (u) => [x - 4 + 8 * u, 31 - 22 * Math.sin(3.1416 * u) ** 0.8], { w: () => 1, n: 2, N: 36, dust: 14, core: 1.5 }); o.cell(x, 30, 2.5, o.A); }); o.drop(77); },
    // rewind: il disco e le frecce che tornano indietro, sempre più piano
    rewind(o) { o.ring(16, 20, 11.5, o.A, 1, 1.4); o.ring(16, 20, 7, o.A, 0.45, 0.7); o.cell(16, 20, 2.6, o.A); o.hit(16, 3, o.A, 0.9, 11); [[34, 10, 1], [45, 8.4, 0.85], [55.5, 6.8, 0.7], [65, 5.2, 0.55]].forEach(([x, h, a]) => o.strand(o.A, (u) => [x + h * 0.75 * Math.abs(2 * u - 1), 20 - h + 2 * h * u], { w: () => 0.9, n: 2, N: 20, dust: 12, core: 1.6, a: () => a })); o.drop(78); },
    // release: due ventagli di fili che partono da un punto e si aprono, tagliati netti
    release(o) { for (const x of [5, 37]) { o.cell(x, 20, 2.6, o.A); o.strand(o.A, (u) => [x + 26 * u, 20], { w: (u) => 1.5 + 11 * u, n: 9, wide: true, core: 1.3, dust: 40, a: (u) => 1 - 0.25 * u }); o.hit(x + 26.5, 13, o.A, 0.9); } o.drop(77); },
    // drag: la nota ferma, trascinata su e poi giù
    drag(o) { o.strand(o.A, (u) => [3 + 62 * u, 27 - 19 * Math.exp(-(((u - 0.62) / 0.16) ** 2)) + 5 * Math.max(0, u - 0.75) / 0.25], { w: () => 3.4, n: 5, N: 80, dust: 50, core: 1.7 }); o.cell(42, 8, 2.8, o.A); o.drop(78); },
    // transformer: lo stesso suono aperto e chiuso dal fader, a blocchi
    transformer(o) { [[4, 3], [10, 5], [18, 3], [24, 9], [36, 3], [42, 12], [57, 3], [62.5, 3]].forEach(([x, w]) => o.strand(o.A, (u) => [x + w * u, 20], { w: () => 11, n: Math.round(5 + w / 2), wide: true, core: 1.2, dust: 10 + w * 3, N: 14 })); o.drop(79); },
    filter(o) { o.strand(o.A, (u) => [2 + 90 * u, 17 - 13 * u ** 2], { w: (u) => 13 * (1 - u) ** 0.8 + 0.2, n: 14, wide: true, a: (u) => 1 - 0.4 * u, dust: 90 }); o.strand(o.B, (u) => [2 + 96 * u, 36 - 11 * u], { w: (u) => 0.4 + 6 * u, n: 8, a: (u) => 0.5 + 0.5 * u }); },
    reverb(o) { const g = o.g, R = o.R; for (let i = 0; i < 6; i++) { const r = 10 + i * 8.5, a = 0.95 * (1 - i / 6.6) ** 1.3, h = Math.min(0.75, Math.asin(Math.min(1, 12.5 / r))); for (const [w, k] of [[1.5, 1], [4, 0.14]]) { g.strokeStyle = o.ink(o.A, a * k, 0.1); g.lineWidth = w; g.beginPath(); g.arc(8, 15, r, -h, h); g.stroke(); } for (let j = 0; j < 16; j++) { const t = (R() - 0.5) * 2 * h, q = r + R() * 7; o.dot(8 + Math.cos(t) * q, 15 + Math.sin(t) * q, o.A, a * 0.8, 0.3, 0.3); } } o.cell(8, 15, 5.5, o.A); o.rise(0.45, 36, 11); },
    slam(o) { [[10, 57], [20, 43], [30, 29]].forEach(([y, x], i) => o.strand(o.A, (u) => [2 + (x - 2) * u, y], { w: () => 2.2, n: 4, dust: 26, core: 1.1 + i * 0.5 })); const g = o.g; for (let i = 0; i < 18; i++) { const t = i / 18 * 6.283 + 0.1, r = 12 + o.R() * 7; g.strokeStyle = o.ink(o.B, 0.6, 0.1); g.lineWidth = 0.55; g.beginPath(); g.moveTo(68 + Math.cos(t) * 6, 20 + Math.sin(t) * 8); g.lineTo(68 + Math.cos(t) * r, 20 + Math.sin(t) * r); g.stroke(); } o.drop(68, 7.5); },
    silence(o) { o.strand(o.A, (u) => [2 + 32 * u, 20], { w: () => 8, n: 10, wide: true }); o.hit(35, 12, o.A); o.drop(72); }
  }
};
FxArt.hover();
