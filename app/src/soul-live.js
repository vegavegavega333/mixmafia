// ======================= Stile Soul nei momenti che contano =======================
// Quattro animazioni brevi, ognuna dentro il suo riquadro: l'Automix che si accende e si spegne, il filo tra le due Soul in B2B, i brani in analisi
// che si raggruppano per genere, il logo all'apertura. Deck, mixer e libreria non si toccano.
// Regole: nessuna fa aspettare la musica, l'analisi o i comandi; le tele non prendono clic; finite si fermano e si tolgono da sole;
// con "riduci movimento" o la finestra nascosta non si muove niente.
const SoulLive = {
  get still() { return Soul.still || document.hidden; },
  ease: (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x)),
  // tela nitida grande w×h, g già in pixel dello schermo
  fit(cv, w, h) { const k = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(w * k); cv.height = Math.round(h * k); cv.style.width = w + 'px'; cv.style.height = h + 'px'; const g = cv.getContext('2d'); g.setTransform(k, 0, 0, k, 0, 0); return g; },
  // disegna per ms millisecondi e poi chiama end. Il timer la chiude anche se i fotogrammi si fermano. Torna la funzione che la interrompe
  play(ms, draw, end) {
    const t0 = performance.now(); let raf = 0, over = false; const stop = () => { if (over) return; over = true; cancelAnimationFrame(raf); clearTimeout(k); end(); };
    const k = setTimeout(stop, ms + 400), go = () => { const t = performance.now() - t0; if (t >= ms) return stop(); try { draw(t); } catch (e) { console.warn('Animazione:', e); return stop(); } raf = requestAnimationFrame(go); }; raf = requestAnimationFrame(go); return stop;
  },
  glow(g, k, x, y, r, a) { if (a <= 0.01) return; g.globalAlpha = Math.min(1, a); g.drawImage(Soul.halo(k), x - r, y - r, r * 2, r * 2); },
  WH: [255, 255, 255], GREY: [120, 126, 142],
  bez(a, b, c, d, u) { const v = 1 - u, p = v * v * v, q = 3 * v * v * u, r = 3 * v * u * u, s = u * u * u; return [p * a[0] + q * b[0] + r * c[0] + s * d[0], p * a[1] + q * b[1] + r * c[1] + s * d[1]]; },

  // ---------- 1. l'Automix si accende e si spegne ----------
  // Come la Soul: l'energia sale dai filamenti fino all'asterisco, che si accende, e da lì corre sul tasto fino al cervellino. Spegnendo fa la strada inversa.
  // lit = com'è adesso lo schermo; chi chiama dice solo com'è l'Automix, così uno stop seguito subito da una ripartenza non lampeggia
  lit: false, _am: null, _amT: 0, ON: 1500, OFF: 1250,
  automix(on) { this.want = on; clearTimeout(this._amT); this._amT = setTimeout(() => { if (this.want === this.lit) return; this.lit = this.want; try { this.power(this.lit); } catch (e) { console.warn('Animazione:', e); } }, 60); },
  power(on) {
    if (this._am) this._am(); const go = $('#tab-automix .am-go'), b = $('#amToggle'), st = $('#amState'); if (this.still || !go.offsetParent || Styles.open) return;
    const G = go.getBoundingClientRect(), B = b.getBoundingClientRect(), s = b.querySelector('.am-star').getBoundingClientRect(), W = G.width, H = Math.round(clamp(st.getBoundingClientRect().bottom - G.top + 34, 150, 230));
    const cv = document.createElement('canvas'); cv.className = 'sl-am'; cv.setAttribute('aria-hidden', 'true'); const g = this.fit(cv, W, H); go.append(cv);
    // il tasto premuto è un po' rimpicciolito: si torna alle misure vere
    const z = B.width / b.offsetWidth || 1, mx = B.left + B.width / 2, my = B.top + B.height / 2, sx = mx + (s.left + s.width / 2 - mx) / z - G.left, sy = my + (s.top + s.height / 2 - my) / z - G.top, x0 = b.offsetLeft - go.offsetLeft * (go !== b.offsetParent) + 1, x1 = x0 + b.offsetWidth - 2, y1 = b.offsetHeight - 1, soul = $('#amBy canvas'), d = soul && Soul.data.get(soul), C = d && d.P && !d.dead ? d.P.col : Soul.RGB, N = 30, F = [], M = 34;
    for (let i = 0; i < N; i++) {
      const u = (i + 0.5) / N, x = u * W, j = Math.sin(i * 12.9898) * 0.5, L = [], a = [x, H + 4], b2 = [x + j * 44, H - (H - y1) * 0.55], c = [sx + (x - sx) * 0.1 + j * 14, y1 + 46], e = [sx + (x - sx) * 0.012, sy];
      for (let m = 0; m <= M; m++) L.push(this.bez(a, b2, c, e, m / M)); F.push({ L, k: C[Math.min(5, (u * 6) | 0)], lag: 0.16 * Math.abs(Math.sin(i * 78.233)), ph: Math.abs(Math.sin(i * 39.42)) });
    }
    const rim = (x) => [[x, 1], [x, y1]], flash = (k) => { this.glow(g, this.WH, sx, sy, 20, k); this.glow(g, C[2], sx, sy, 46, 0.8 * k); };
    // filamenti: f = dove è arrivata l'onda (0 in fondo, 1 all'asterisco), base = quanto resta acceso dietro; su = la luce sta sotto l'onda (accende) o sopra (spegne)
    const wires = (f, base, fade) => { for (const w of F) {
      const q = f - w.lag * (1 - f); g.lineWidth = 1; for (let m = 0; m < M; m++) { const u = m / M, e = Math.exp(-(((u - q) / 0.11) ** 2)), side = u < q ? base : 0, a = (side + 0.75 * e) * fade * Math.min(1, 0.2 + u * 3) * (1 - 0.72 * this.ease((u - 0.6) / 0.35)); if (a < 0.02) continue; g.globalAlpha = Math.min(1, a); g.strokeStyle = `rgb(${w.k})`; g.beginPath(); g.moveTo(...w.L[m]); g.lineTo(...w.L[m + 1]); g.stroke(); }
      const i = q * M; if (i > 0 && i < M) { const p = w.L[i | 0]; const dim = 1 - 0.8 * this.ease((q - 0.6) / 0.35); this.glow(g, w.k, p[0], p[1], 7 + 5 * w.ph, 0.9 * fade * dim); g.globalAlpha = fade * dim; g.fillStyle = '#fff'; g.fillRect(p[0] - 0.9, p[1] - 0.9, 1.8, 1.8); } } };
    const run = (x, k) => { for (const p of rim(x)) { this.glow(g, x < (sx + x1) / 2 ? C[2] : C[4], p[0], p[1], 17, k); this.glow(g, this.WH, p[0], p[1], 5, k); } };
    let hit = false; const star = (n) => { if (hit) return; hit = true; AutomixUI.turn = (AutomixUI.turn || 0) + n; b.querySelector('.am-star').style.transform = `rotate(${AutomixUI.turn}deg)`; }; let fed = false;
    const on1 = (t) => {
      const f = this.ease(t / 760) * 1.12, fade = 1 - this.ease((t - 900) / 560); wires(f, 0.3, fade); if (t > 640) { star(180); flash(Math.exp(-(((t - 760) / 190) ** 2))); }
      const r = (t - 740) / 420; if (r > 0 && r < 1) { const q = this.ease(r); run(sx + (x1 - sx) * q, Math.sin(Math.PI * r)); run(sx + (x0 - sx) * q, 0.6 * Math.sin(Math.PI * r)); } if (r >= 0.9 && !fed) { fed = true; if (soul && soul.isConnected) Soul.rush(soul); }
    }, off1 = (t) => {
      const r = t / 300; if (r < 1) { const q = 1 - this.ease(r); run(sx + (x1 - sx) * q, Math.sin(Math.PI * Math.min(1, r + 0.1))); } if (t > 200) star(-120); flash(Math.exp(-(((t - 290) / 130) ** 2)));
      if (t > 220) { const f = 1.1 - this.ease((t - 220) / 860) * 1.35; wires(f, 0.22 * (1 - this.ease((t - 220) / 860)), 1 - this.ease((t - 900) / 300)); }
    };
    this._am = this.play(on ? this.ON : this.OFF, (t) => { g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; (on ? on1 : off1)(t); g.globalAlpha = 1; if (!on) g.clearRect(x0, 0, x1 - x0, y1); /* da spento il tasto è bianco: la luce gli passa solo attorno */ }, () => { this._am = null; cv.remove(); });
  },

  // ---------- 2. B2B: un filo di luce tra la tua Soul e quella del socio ----------
  // Al socio va solo l'aspetto (colori, forma, zone): niente voti, gusti o brani. Un MixMafia vecchio non lo manda: resta la foto, e il filo arriva lì
  mine() {
    const c = Styles._me; if (!c) return null; const L = Look.of(c), v = Styles.view(c);
    return { s: Math.round(Look.rng(c.id + '·')() * 1e9), k: L.k, pal: L.pal, sh: L.shift, fl: L.flip, den: +L.den.toFixed(3), sz: +L.sz.toFixed(3), r: (v.rays || []).map((x) => +x.toFixed(2)), ripe: +Styles.ripe().toFixed(2), on: !!SetMemory.on };
  },
  clean(o) {
    if (!o || typeof o !== 'object') return null; const n = (v, a, b) => (Number.isFinite(v) ? clamp(v, a, b) : null), R = Array.isArray(o.r) && o.r.length === 6 ? o.r.map((x) => n(x, 0, 1)) : null, P = Array.isArray(o.pal) && o.pal.length === 6 ? o.pal.map((c) => (Array.isArray(c) && c.length === 3 && c.every(Number.isFinite) ? c.map((x) => Math.round(clamp(x, 0, 255))) : null)) : null;
    const k = Look.ok(o.k), q = { s: n(o.s, 0, 1e9), sh: n(o.sh, 0, 5), den: n(o.den, 0.5, 1.4), sz: n(o.sz, 0.6, 1.4), ripe: n(o.ripe, 0, 1) }; if (!k || !R || !P || P.includes(null) || R.includes(null) || Object.values(q).includes(null)) return null;
    return { ...q, s: Math.round(q.s), sh: Math.round(q.sh), k, pal: P, fl: o.fl === 5 ? 5 : 1, r: R, on: o.on !== false };
  },
  brain(cv, o, born) { const L = { q: 'b2b' + o.s, k: o.k, pal: o.pal, shift: o.sh, flip: o.fl, den: o.den, sz: o.sz }; Soul.put(cv, { id: 'b2b' + o.s }, o.r, 42, 42, { ripe: Math.max(0.25, o.ripe), looks: Array(12).fill(L), calm: true, born }); if (!o.on) Soul.life(cv, false, true); },
  duo: null, MEET: 1500,
  // la sezione B2B si riscrive spesso: le tele restano le stesse e si rimettono al loro posto
  tie(partner, link) {
    const box = $('#tab-connect .bb-duo.on .bb-link'), up = partner && (link === 'direct' || link === 'relay'); if (!partner || !B2B.active) { if (this.duo) this.untie(); return; } if (!box) return;
    let D = this.duo; if (D && D.id !== partner.id) { this.untie(); D = null; } if (!D && !up) return;
    if (!D) { const mk = (c) => Object.assign(document.createElement('canvas'), { className: c, ariaHidden: 'true' }); D = this.duo = { id: partner.id, a: mk('sl-a'), b: mk('sl-b'), t: mk('sl-t'), sa: '', sb: '', at: performance.now(), next: 0, dir: 1, raf: 0, hot: 0, w: 0 }; }
    D.up = up; box.classList.add('soul'); if (D.t.parentNode !== box) { box.prepend(D.t, D.a, D.b); box.onpointerenter = () => { D.hot = performance.now(); this.weave(); }; }
    const me = this.mine(), ja = JSON.stringify(me), jb = JSON.stringify(partner.soul || null), born = performance.now() - D.at < 900;
    if (D.sa !== ja) { D.sa = ja; D.ca = null; if (me) { this.brain(D.a, me, born); D.ca = Soul.data.get(D.a).P.tint; } } if (D.sb !== jb) { D.sb = jb; D.cb = null; if (partner.soul) { this.brain(D.b, partner.soul, born); D.cb = Soul.data.get(D.b).P.tint; } } D.a.hidden = !me; D.b.hidden = !partner.soul;
    for (const c of [D.a, D.b]) if (!c.hidden) { Soul.look(c); } D.w = 0; this.weave();
  },
  untie() { const D = this.duo; this.duo = null; cancelAnimationFrame(D.raf); clearTimeout(D.tm); for (const c of [D.a, D.b, D.t]) { if (Soul.io) Soul.io.unobserve(c); Soul.vis.delete(c); c.remove(); } },
  // Da solo il filo è fermo: ogni 9-13 secondi passa un impulso, una volta da te e una dal socio. Si disegna solo mentre qualcosa si muove
  weave() {
    const D = this.duo; if (!D) return; cancelAnimationFrame(D.raf); clearTimeout(D.tm); const box = D.t.parentNode; if (!box || !box.isConnected) return; const w = box.clientWidth; if (!w) { D.tm = setTimeout(() => this.weave(), 1500); return; }
    if (D.w !== w) { D.w = w; D.g = this.fit(D.t, w, 54); } const g = D.g, now = performance.now(), still = this.still, m = still ? 9 : (now - D.at) / this.MEET, hot = still || !D.hot ? 0 : Math.max(0, 1 - (now - D.hot) / 1100);
    if (!D.next) D.next = D.at + this.MEET + 2500; if (D.hot && D.next > D.hot && D.next - now > 300 && now - D.hot < 50) D.next = now; let p = (now - D.next) / 1100; if (p >= 1) { D.next = now + 9000 + Math.random() * 4000; D.dir = -D.dir; p = -1; }
    const xa = D.a.hidden ? 4 : 36, xb = w - (D.b.hidden ? 4 : 36), y = 27, A = D.ca || [63, 162, 255], B = D.cb || [52, 208, 138], grow = this.ease((m - 0.18) / 0.5) * 0.5, k = D.up ? 1 : 0.3, S = 30, at = (u, i) => { const o = (i - 2) * 5.5, q = Math.sin(Math.PI * u); return [xa + (xb - xa) * u, y + q * o + Math.sin(u * 6.283 + i * 1.7) * 2.2 * q]; };
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, 54); g.globalCompositeOperation = 'lighter'; g.lineWidth = 1.1; const G = g.createLinearGradient(xa, 0, xb, 0); G.addColorStop(0, `rgb(${A})`); G.addColorStop(1, `rgb(${B})`); g.strokeStyle = G;
    for (let i = 0; i < 5; i++) { g.globalAlpha = k * ((i === 2 ? 0.95 : 0.42) + 0.3 * hot); for (const [s, e] of grow >= 0.5 ? [[0, 1]] : [[0, grow], [1 - grow, 1]]) { g.beginPath(); for (let j = 0; j <= S; j++) { const q = at(s + (e - s) * j / S, i); j ? g.lineTo(...q) : g.moveTo(...q); } g.stroke(); } }
    if (grow > 0 && grow < 0.5) for (const [u, c] of [[grow, A], [1 - grow, B]]) { const q = at(u, 2); this.glow(g, c, q[0], q[1], 13, 1); this.glow(g, this.WH, q[0], q[1], 5, 1); }
    const f = Math.exp(-(((m - 0.7) / 0.1) ** 2)); if (f > 0.01) { this.glow(g, this.WH, (xa + xb) / 2, y, 14, f); this.glow(g, [167, 139, 250], (xa + xb) / 2, y, 34, f); }
    if (p > 0 && p < 1 && D.up && !still) { const u = this.ease(p), q = at(D.dir > 0 ? u : 1 - u, 2), a = Math.sin(Math.PI * p); this.glow(g, D.dir > 0 ? A : B, q[0], q[1], 12, a); this.glow(g, this.WH, q[0], q[1], 5, a); } g.globalAlpha = 1;
    if (still) return; if (m < 1 || hot || (p > 0 && p < 1 && D.up)) D.raf = requestAnimationFrame(() => this.weave()); else D.tm = setTimeout(() => this.weave(), Math.max(60, D.next - now + 5));
  },

  // ---------- 3. analisi: ogni brano è un puntino che trova il suo genere ----------
  // Accanto ad "Analisi: 12 in corso" si vede in piccolo; un clic apre il riquadro coi nomi. Grigi = in attesa, colorati = analizzati, nel gruppo del loro genere
  MIN: 4, MAX: 500, ana: null,
  hue(id) { const i = Genres.LIST.findIndex((x) => x[0] === id); return id === 'altro' ? Galaxy.GREY : Galaxy.RGB[i === 6 ? 7 : i % Galaxy.RGB.length]; },
  // chiamata a ogni cambio della fila: pend = quanti ne mancano, tot = quanti erano
  queue(pend, tot) {
    let A = this.ana; if (!A) { if (pend < this.MIN) return; A = this.ana = { dots: [], groups: new Map(), n: 0, pend: 0, tot: 0, raf: 0, box: this.chip() }; A.box.hidden = false; }
    A.pend = pend; A.tot = Math.max(tot, pend); clearTimeout(A.bye); if (!pend) { A.bye = setTimeout(() => this.rest(), 2600); } this.stir();
  },
  done(t) {
    const A = this.ana; if (!A || t.status === 'errore') return; A.n++; const id = Genres.id(t); let G = A.groups.get(id); if (!G) { G = { id, n: 0, c: this.hue(id), x: null, y: 0, r: 0 }; A.groups.set(id, G); } G.n++;
    if (A.dots.length < this.MAX) A.dots.push({ G, i: G.n, at: performance.now(), a: Math.random() * 6.283, s: Math.random(), y: Math.random() }); this.stir();
  },
  chip() {
    let b = $('#anaSoul'); if (b) return b; b = document.createElement('button'); b.id = 'anaSoul'; b.hidden = true; b.title = 'Guarda i brani che si raggruppano per genere'; b.setAttribute('aria-label', b.title); b.setAttribute('aria-expanded', 'false'); b.innerHTML = '<canvas aria-hidden="true"></canvas>'; $('#anaStatus').before(b); b.onclick = () => this.open(!this.pop); return b;
  },
  open(on) {
    const b = this.chip(); if (!on) { const p = this.pop; if (!p) return; this.pop = null; b.setAttribute('aria-expanded', 'false'); document.removeEventListener('pointerdown', this._out, true); document.removeEventListener('keydown', this._esc, true); p.remove(); const A = this.ana; if (A && !A.pend) this.rest(); return; }
    if (!this.ana || this.pop) return; const p = (this.pop = document.createElement('div')), r = b.getBoundingClientRect(), w = Math.min(460, innerWidth - 24); p.className = 'sl-pop'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Analisi dei brani'); p.innerHTML = '<div class="sl-h"><b>Analisi</b><span></span></div><canvas aria-hidden="true"></canvas>';
    p.style.cssText = `width:${w}px;left:${clamp(r.left + r.width / 2 - w / 2, 12, innerWidth - w - 12)}px;top:${r.bottom + 10}px`; document.body.append(p); b.setAttribute('aria-expanded', 'true');
    this._out = (e) => { if (!p.contains(e.target) && !b.contains(e.target)) this.open(false); }; this._esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.open(false); b.focus({ preventScroll: true }); } }; document.addEventListener('pointerdown', this._out, true); document.addEventListener('keydown', this._esc, true); this.stir();
  },
  // finito: la piccola sfuma; il riquadro, se è aperto, resta finché non lo chiudi
  rest() { const A = this.ana; if (!A || A.pend || this.pop) return; A.box.classList.add('bye'); setTimeout(() => { if (this.ana !== A || A.pend || this.pop) { A.box.classList.remove('bye'); return; } cancelAnimationFrame(A.raf); clearTimeout(A.tm); this.ana = null; A.box.hidden = true; A.box.classList.remove('bye'); }, 420); },
  FLY: 1100,
  // un giro solo, al massimo 30 disegni al secondo e solo mentre un puntino viaggia
  stir() { const A = this.ana; if (!A || A.raf || A.tm || document.hidden) return; A.tm = setTimeout(() => { A.tm = 0; A.raf = requestAnimationFrame(() => { A.raf = 0; if (this.ana !== A) return; let more = false; try { more = this.cloud(A, performance.now()); } catch (e) { console.warn('Animazione:', e); } if (more) this.stir(); }); }, 24); },
  cloud(A, now) {
    const L = [...A.groups.values()].sort((a, b) => Genres.LIST.findIndex((x) => x[0] === a.id) - Genres.LIST.findIndex((x) => x[0] === b.id)), still = this.still; let more = false; const wait = A.tot ? A.pend / A.tot : 0;
    for (const d of A.dots) if (!d.old && now - d.at > this.FLY) d.old = true;
    const paint = (cv, W, H, big) => {
      if (cv._w !== W) { cv._w = W; cv._g = this.fit(cv, W, H); } const g = cv._g; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
      // i brani in attesa: una nuvola grigia a sinistra, che si svuota
      const LK = big ? 'lb' : 'ls', full = big ? 92 : 22, lt = A.pend ? full : 0; if (A[LK] == null || still) A[LK] = full; else if (Math.abs(lt - A[LK]) > 0.3) { A[LK] += (lt - A[LK]) * 0.14; more = true; } else A[LK] = lt; const left = A[LK], pn = Math.min(big ? 260 : 26, A.pend), px = full / 2, py = H / 2, pr = (big ? 40 : 9) * Math.sqrt(Math.max(0.15, wait)); g.fillStyle = `rgb(${this.GREY})`; for (let i = 0; i < pn; i++) { const r = pr * Math.sqrt((i + 0.5) / pn), a = i * 2.39996; g.globalAlpha = 0.35 + 0.4 * ((i * 7) % 5) / 5; g.fillRect(px + Math.cos(a) * r, py + Math.sin(a) * r, big ? 1.7 : 1.3, big ? 1.7 : 1.3); }
      // i gruppi: in fila, o su due righe se sono tanti. Quando ne nasce uno gli altri si spostano piano
      const rows = big && L.length > 4 ? 2 : 1, per = Math.ceil(L.length / rows), cw = (W - left) / Math.max(1, per), rh = H / rows, mx = Math.max(1, ...L.map((x) => x.n)), dot = big ? (A.n < 30 ? 3 : A.n < 120 ? 2.3 : 1.7) : 1.5, key = big ? 'B' : 'S';
      L.forEach((G, i) => { const x = left + cw * (i % per + 0.5), y = rh * ((i / per | 0) + 0.5) - (big ? 11 : 0), r = Math.min(cw * 0.42, rh * 0.5 - (big ? 24 : 2)) * (0.45 + 0.55 * Math.sqrt(G.n / mx)) * Math.min(1, 0.42 + G.n / 40), P = G[key] || (G[key] = { x, y, r: 0 }); for (const [k, v] of [['x', x], ['y', y], ['r', r]]) { const e = v - P[k]; if (Math.abs(e) > 0.3 && !still) { P[k] += e * 0.16; more = true; } else P[k] = v; }
        this.glow(g, G.c, P.x, P.y, P.r * 1.35 + 3, 0.34); });
      for (const d of A.dots) { const P = d.G[key], f = still || d.old ? 1 : this.ease((now - d.at) / this.FLY); if (!P) continue; if (f < 1) more = true; const r = P.r * Math.sqrt(d.s) * (0.35 + 0.65 * d.s), x1 = P.x + Math.cos(d.a) * r, y1 = P.y + Math.sin(d.a) * r, x = px + (x1 - px) * f, y = py + (y1 - py) * f - Math.sin(Math.PI * f) * (d.y - 0.5) * (big ? 46 : 8);
        if (f < 1) this.glow(g, d.G.c, x, y, big ? 9 : 4, Math.sin(Math.PI * f)); g.globalAlpha = f < 1 ? 1 : 0.55 + 0.45 * d.y; g.fillStyle = f < 1 ? '#fff' : `rgb(${d.G.c})`; const z = dot * (0.75 + 0.5 * d.y); if (z > 2) { g.beginPath(); g.arc(x, y, z / 2, 0, 6.3); g.fill(); } else g.fillRect(x - z / 2, y - z / 2, z, z); }
      if (big) { g.globalCompositeOperation = 'source-over'; g.textAlign = 'center'; for (const G of L) { const P = G[key], y = Math.min(H - 4, P.y + Math.min(rh * 0.5 - 12, P.r + 22)); g.globalAlpha = 1; g.font = `650 12.5px ${this.font}`; g.fillStyle = '#e8eaf0'; const t = Genres.name(G.id); g.fillText(`${t} ${G.n}`, P.x, y, cw - 6); } if (A.pend) { g.fillStyle = '#a9adba'; g.font = `600 12.5px ${this.font}`; g.fillText('In attesa', px, py + pr + 20); } } g.globalAlpha = 1;
    };
    if (!A.box.hidden) paint(A.box.firstElementChild, 104, 24, false);
    if (this.pop) { this.font = this.font || getComputedStyle(document.body).getPropertyValue('--num') || 'sans-serif'; const p = this.pop, s = p.querySelector('.sl-h span'), t = !A.n ? '' : A.pend ? `${A.n} ${A.n === 1 ? 'pronto' : 'pronti'}` : brani(A.n); if (s.textContent !== t) s.textContent = t; paint(p.querySelector('canvas'), p.clientWidth - 24, 230, true); }
    return more;
  },

  // ---------- 4. apertura: il logo si accende ----------
  // L'app è già pronta e si usa: è solo la polvere che si posa sul logo in alto a sinistra, partendo dall'asterisco. Un secondo e poco più
  BOOT: 1250,
  logo() {
    const el = $('header .logo'), s = el && el.querySelector('svg'); if (this.still || !s || !s.getBoundingClientRect().width) return; const R = s.getBoundingClientRect(), pad = 26, W = R.width + pad * 2, H = R.height + pad * 2, P = [];
    // i punti cadono sul disegno vero del logo scelto nelle Impostazioni
    for (const e of s.querySelectorAll('path,line')) { if (e.closest('defs')) continue; const M = e.getScreenCTM(), n = e.getTotalLength(), k = M.a, sw = (parseFloat(getComputedStyle(e).strokeWidth) || 2) * k, col = e.tagName === 'line', c = Math.min(160, Math.ceil(n * k * 1.5)); for (let i = 0; i < c; i++) { const q = e.getPointAtLength(n * i / c), r = Math.sin((P.length + 1) * 12.9898) * 43758.5453, u = r - Math.floor(r); P.push({ x: q.x * M.a + q.y * M.c + M.e - R.left + pad + (u - 0.5) * sw * 0.7, y: q.x * M.b + q.y * M.d + M.f - R.top + pad + (((u * 7) % 1) - 0.5) * sw * 0.7, u, col }); } }
    if (!P.length) return; const cv = document.createElement('canvas'); cv.className = 'sl-logo'; cv.setAttribute('aria-hidden', 'true'); cv.style.left = R.left - pad + 'px'; cv.style.top = R.top - pad + 'px'; const g = this.fit(cv, W, H), cx = W / 2, cy = H / 2, C = Soul.RGB; document.body.append(cv);
    for (const p of P) { const d = Math.abs(p.x - cx) / (W / 2); p.t0 = p.col ? p.u * 120 : 160 + d * 420 + p.u * 110; p.a = p.u * 50; p.k = C[Math.min(5, (clamp(p.x / W, 0, 0.99) * 6) | 0)]; }
    s.animate([{ opacity: 0.12 }, { opacity: 0.12, offset: 0.3 }, { opacity: 1, offset: 0.85 }, { opacity: 1 }], { duration: this.BOOT, easing: 'linear' });
    this.play(this.BOOT, (t) => {
      g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; const out = 1 - this.ease((t - 900) / 350), f = Math.exp(-(((t - 330) / 170) ** 2)); this.glow(g, this.WH, cx, cy, 13, f); this.glow(g, C[2], cx, cy, 34, f);
      for (const p of P) { const e = this.ease((t - p.t0) / 430); if (e <= 0) continue; const q = 1 - e, x = cx + (p.x - cx) * e + Math.cos(p.a) * 24 * q * e * 2, y = cy + (p.y - cy) * e + Math.sin(p.a) * 20 * q * e * 2; g.globalAlpha = Math.min(1, e * 2) * out; g.fillStyle = e < 1 ? `rgb(${p.k})` : p.col ? `rgb(${p.k})` : '#fff'; g.fillRect(x - 0.7, y - 0.7, 1.4, 1.4); } g.globalAlpha = 1;
    }, () => cv.remove());
  },
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) { SoulLive.stir(); SoulLive.weave(); } });
