// ======================= Livelli e onda del master =======================
// Inserito da build.js dentro app.js: vede ctx, master, limiter, outBus, decks, clamp, WAVE_PAL, $.
// Livelli: quanto ogni deck esce davvero dal programma, dopo fader, crossfader e master. Barra = volume medio, trattino = picco.
// Il rosso si accende solo quando il limitatore sta abbassando il segnale, cioè quando si spinge troppo.
const Levels = {
  S: { A: { v: 0, pk: 0 }, B: { v: 0, pk: 0 } }, el: null, t: 0,
  pct(x) { return x > 0 ? clamp((20 * Math.log10(x) + 48) / 48, 0, 1) * 100 : 0; },
  tick() {
    if (!ctx) return;
    const E = this.el || (this.el = { A: [$('#vuA'), $('#pkA')], B: [$('#vuB'), $('#pkB')] }), out = master.gain.value * outBus.gain.value, hot = limiter.reduction < -1;
    const now = performance.now(), dt = Math.min(0.1, (now - this.t) / 1000); this.t = now;
    for (const id of ['A', 'B']) {
      const s = this.S[id], ch = decks[id].ch, pk = ch.level() * out, rms = ch.rms * out, h = this.pct(rms);
      s.rms = rms; s.db = pk > 0 ? 20 * Math.log10(pk) + (hot ? 15 : 0) : null; s.v += (h - s.v) * (1 - Math.exp(-dt / (h > s.v ? 0.03 : 0.22))); if (s.v < 0.3) s.v = 0; // sale subito, scende con calma
      s.pk = Math.max(this.pct(pk), s.pk - 36 * dt);
      const [bar, tick] = E[id], tf = `scaleY(${(1 - Math.round(s.v * 0.32) / 32).toFixed(3)})`, pb = (s.pk / 2).toFixed(0) * 2, red = hot && s.pk > 80;
      if (bar._t !== tf) { bar._t = tf; bar.style.transform = tf; }
      if (tick._b !== pb) { tick._b = pb; tick.style.transform = pb ? `translateY(calc(${100 - pb}% - 2px))` : 'translateY(100%)'; }
      if (tick._h !== red) { tick._h = red; tick.classList.toggle('hot', red); }
    }
    MasterWave.hear('A', out); MasterWave.hear('B', out); MasterWave.tick(now);
  }
};

// Onda del master, che serve a controllare il clipping: le due righe sottili sono lo 0 dB, più l'onda si avvicina più si è forti in uscita.
// È la musica vera: ogni gobba è un colpo uscito in quel momento, niente ondulazioni disegnate. Ogni deck è un nastro di linee tra la curva
// dei bassi (fino a circa 200 Hz: cassa, 808) da una parte e quella del resto (voce, melodia, rullante) dall'altra; in una pausa si chiude.
// Dove suonano insieme i colori si fondono nel viola.
// Il tratto diventa rosso dove il limitatore ha lavorato. Al centro della riga sotto c'è il picco vero degli ultimi secondi. Circa 25 disegni al secondo, fermo col silenzio.
const MasterWave = {
  N: 42, STEP: 60, G: 2.2, LINES: 8, H: null, last: 0, head: 0, still: 0, cv: null, an: null, pk: 0, pkT: 0, red: 0,
  reset() { const f = () => new Float32Array(this.N + 3); this.H = { A: { lo: f(), hi: f(), l: 0, h: 0, nl: 0, nh: 0 }, B: { lo: f(), hi: f(), l: 0, h: 0, nl: 0, nh: 0 }, red: f() }; },
  // A ogni fotogramma: picco dei bassi e del resto nei campioni appena letti da Levels (ch.vuBuf, nessuna lettura in più).
  // La più forte delle due arriva al picco vero del deck, così la distanza dalle righe resta quella dallo 0 dB. Tra una colonna e l'altra si tiene il massimo.
  hear(id, out) {
    if (!this.H) this.reset(); const h = this.H[id], x = decks[id].ch.vuBuf, n = x.length, k = 1 - Math.exp(-2 * Math.PI * 200 / ctx.sampleRate); let l = x[0], l2 = l, lo = 0, hi = 0, pk = 0;
    for (let i = 0; i < n; i++) { const v = x[i]; l += (v - l) * k; l2 += (l - l2) * k; const a = Math.abs(l2), b = Math.abs(v - l), c = Math.abs(v); if (a > lo) lo = a; if (b > hi) hi = b; if (c > pk) pk = c; }
    // il picco degli ultimi secondi dà l'altezza (scala dei dB), il rapporto con quel picco dà la forma: così i colpi si staccano da quello che c'è in mezzo
    const now = performance.now(), m = Math.max(lo, hi); pk *= out; h.top = Math.max(pk, (h.top || 0) * Math.pow(0.63, (now - (h.at || now)) / 1000)); h.at = now;
    if (pk < 0.004 || !m) return; const v = clamp((Levels.pct(h.top) - 25) / 75, 0, 1), f = (y) => v * Math.pow(y / m * pk / h.top, this.G);
    h.nl = Math.max(h.nl, f(lo)); h.nh = Math.max(h.nh, f(hi));
  },
  // picco che esce davvero (deck, eco e crossfader insieme), tenuto due secondi
  peak(now) {
    if (!this.an) { this.an = ctx.createAnalyser(); this.an.fftSize = 1024; this.buf = new Float32Array(1024); master.connect(this.an); this.out = $('#masterPk'); }
    this.an.getFloatTimeDomainData(this.buf); let m = 0; for (const v of this.buf) { const a = Math.abs(v); if (a > m) m = a; }
    m *= outBus.gain.value; const lim = limiter.reduction < -1; if (lim) this.red = now;
    if (m >= this.pk || now - this.pkT > 2000) { this.pk = m; this.pkT = now; }
    const hot = this.red && now - this.red < 2000, db = Math.round(20 * Math.log10(this.pk || 1e-9)), t = this.pk < 0.004 ? '' : (db > 0 ? '+' : db < 0 ? '−' : '') + Math.abs(db) + ' dB';
    if (this._t !== t) { this._t = t; this.out.textContent = t; } if (this._r !== !!hot) { this._r = !!hot; this.out.classList.toggle('over', !!hot); }
    return lim;
  },
  tick(now) {
    if (now - this.last < 38) return; const dt = Math.min(200, now - this.last); this.last = now;
    const cv = this.cv || (this.cv = $('#masterWave'));
    if (!this._ro && typeof ResizeObserver !== 'undefined') {
      const upd = () => { this._cw = cv.clientWidth; this._ch = cv.clientHeight; };
      upd(); this._ro = new ResizeObserver((es) => { const r = es[0]?.contentRect; if (r) { this._cw = Math.round(r.width); this._ch = Math.round(r.height); } else upd(); });
      this._ro.observe(cv);
    }
    const w = this._cw ?? cv.clientWidth, hh = this._ch ?? cv.clientHeight;
    const lim = this.peak(now); if (!w || !hh) return;
    if (!this.H) this.reset(); const H = this.H;
    H.r = Math.max(lim ? 1 : 0, (H.r || 0) * 0.7);
    this.still = H.A.nl + H.A.nh + H.B.nl + H.B.nh < 0.01 ? this.still + dt : 0;
    if (this.still > this.N * this.STEP + 400 && cv._w === w) return; // tutto uscito: non si disegna più
    this.head += dt / this.STEP; if (this.head >= 1) for (const id of ['A', 'B']) { const q = H[id]; q.l = q.nl; q.h = q.nh; q.nl = q.nh = 0; }
    while (this.head >= 1) {
      this.head--; const e = this.N + 2; H.red.copyWithin(0, 1); H.red[e] = H.r;
      for (const id of ['A', 'B']) { const q = H[id]; q.lo.copyWithin(0, 1); q.hi.copyWithin(0, 1); q.lo[e] = q.l; q.hi[e] = q.h; }
    }
    this.draw(cv, w, hh);
  },
  // colori un po' più profondi di quelli dei deck: sommati devono dare viola e non bianco
  tint(hex) { const c = this._c || (this._c = {}); return c[hex] || (c[hex] = 'rgb(' + [1, 3, 5].map((i) => Math.round(225 * Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 1.5))) + ')'); },
  ribbon(g, id, W, HH, r) {
    const n = this.N + 3, dx = W / this.N, mid = HH / 2, amp = HH / 2 - r * 2, q = this.H[id], L = this.LINES, side = id === 'A' ? -1 : 1;
    const a = this._a || (this._a = new Float32Array(n)), b = this._b || (this._b = new Float32Array(n)); let any = 0;
    for (let i = 0; i < n; i++) {
      const x = clamp((i - this.head) / this.N, 0, 1), env = Math.min(1, x * 5, (1 - x) * 9), e = env * env * (3 - 2 * env);
      const soft = (u) => Math.max(u[i] * 0.8, (u[i - 1] || 0) * 0.27 + u[i] * 0.46 + (u[i + 1] || 0) * 0.27); a[i] = side * soft(q.lo) * e; b[i] = -side * soft(q.hi) * e; any = Math.max(any, q.lo[i], q.hi[i]);
    }
    if (any < 0.01) return false;
    g.strokeStyle = this.tint(WAVE_PAL[id][1]); g.lineWidth = Math.max(1, r * 0.85); g.lineJoin = 'round';
    for (let j = 0; j < L; j++) {
      const f = j / (L - 1); g.globalAlpha = 0.35 + 0.65 * Math.abs(f * 2 - 1) ** 2; g.beginPath(); let px = 0, py = 0;
      for (let i = 0; i < n; i++) { const X = (i - this.head) * dx, Y = mid + amp * (a[i] * (1 - f) + b[i] * f); if (!i) g.moveTo(X, Y); else g.quadraticCurveTo(px, py, (px + X) / 2, (py + Y) / 2); px = X; py = Y; }
      g.stroke();
    }
    g.globalAlpha = 1; return true;
  },
  draw(cv, w, hh) {
    const r = Math.min(1.5, devicePixelRatio || 1), W = Math.round(w * r), HH = Math.round(hh * r), g = cv._g || (cv._g = cv.getContext('2d')), two = this.two || (this.two = document.createElement('canvas')), g2 = two._g || (two._g = two.getContext('2d'));
    for (const c of [cv, two]) if (c.width !== W || c.height !== HH) { c.width = W; c.height = HH; } cv._w = w;
    g.clearRect(0, 0, W, HH); this.ribbon(g, 'A', W, HH, r);
    g2.clearRect(0, 0, W, HH); if (this.ribbon(g2, 'B', W, HH, r)) { g.globalCompositeOperation = 'lighter'; g.drawImage(two, 0, 0); }
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = '#ff2d4d'; const dx = W / this.N;
    for (let i = 0; i < this.N + 3; i++) { const v = this.H.red[i]; if (v > 0.05) { g.globalAlpha = Math.min(1, v); g.fillRect((i - this.head - 0.5) * dx, 0, dx + 1, HH); } }
    g.globalAlpha = 1; g.globalCompositeOperation = 'destination-over'; g.fillStyle = 'rgba(255,255,255,.13)'; g.fillRect(0, 0, W, r); const gap = 52 * r; g.fillRect(0, HH - r, W / 2 - gap, r); g.fillRect(W / 2 + gap, HH - r, W / 2 - gap, r); g.globalCompositeOperation = 'source-over';
  }
};
