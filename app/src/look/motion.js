// ======================= Animazioni: copertina che vola, colpo dello switch, registrazione =======================
// Inserito da build.js dentro app.js: vede $, $$, ctx, decks, Automix, AutomixUI, Levels, SetHistory, clamp.
// Regole: si muovono solo transform e opacity, ogni animazione finisce da sola e nessuna fa aspettare la musica o i comandi.
// Tutto sta in un livello trasparente sopra i deck che non prende i clic. Con "riduci movimento" o la finestra nascosta non parte niente.
const Motion = {
  SPRING: 'cubic-bezier(.34,1.45,.5,1)', OUT: 'cubic-bezier(.16,1,.3,1)', IN: 'cubic-bezier(.5,0,.85,.4)',
  FLY: 640, REB: 900, // durata del volo fino all'impatto, e del rimbalzo
  busy: 0, // fino a quando sta volando qualcosa: i lavori pesanti in sottofondo aspettano (vedi calm)
  S: { A: null, B: null }, box: null, tr: null, hitAt: -1e4,
  get still() { return document.hidden || matchMedia('(prefers-reduced-motion:reduce)').matches; },
  // I lavori che possono aspettare (copie d'audio per voce e parti) si fermano finché la copertina è atterrata: al massimo 3 secondi
  async calm() { for (let i = 0; i < 30 && performance.now() < this.busy; i++) await new Promise((r) => setTimeout(r, 100)); },
  layer() { return this.box || (this.box = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'motion', ariaHidden: 'true' }))); },
  // pezzo temporaneo: si toglie con un timer, così non resta sullo schermo nemmeno se la finestra va in secondo piano
  put(cls, x, y, w, h, life, css) {
    const e = document.createElement('i'); e.className = cls; e.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css || ''}`;
    this.layer().append(e); if (life) setTimeout(() => e.remove(), life + 60); return e;
  },
  mid(r) { return [r.left + r.width / 2, r.top + r.height / 2]; },
  disc(id) { return decks[id].el.querySelector('.disc'); },
  // riquadro dell'elemento solo se si vede davvero (non scorso fuori dalla lista)
  seen(el, box) {
    if (!el || !el.offsetParent) return null; const r = el.getBoundingClientRect(), b = box.getBoundingClientRect(), [x, y] = this.mid(r);
    return r.width && x > b.left && x < b.right && y > b.top && y < b.bottom && y < innerHeight ? r : null;
  },

  // ---------- 1. brano caricato: la copertina parte dalla lista, vola e diventa il disco ----------
  // at = punto in cui l'hai lasciata cadere, se l'hai trascinata
  from(t, at) {
    if (at) return { left: at[0] - 20, top: at[1] - 20, width: 40, height: 40 };
    const all = (q) => $$(`${q}[data-cov="${t.id}"] .cov`), side = $('.sidepanel');
    for (const c of [...all('#queue .qitem'), ...all('#mashList '), ...all('#tab-info ')]) { const r = this.seen(c, side); if (r) return this.regrow(c, r); }
    const c = $(`#libBody tr.trk[data-id="${t.id}"] .cov`), r = this.seen(c, $('#lib')); return r ? this.regrow(c, r) : null;
  },
  // al posto di quella partita ne ricresce una
  regrow(c, r) { c.animate([{ transform: 'scale(0)' }, { transform: 'scale(0)', offset: 0.35 }, { transform: 'none' }], { duration: 620, easing: this.SPRING }); return r; },
  // true finché il disco vecchio deve restare al suo posto: il nuovo compare quando la copertina atterra
  holds(id) { const s = this.S[id]; return !!s && performance.now() < s.land; },
  load(d, t, at) {
    this.drop(d.id); if (this.still || !$('#settings').hidden || !$('#history').hidden) return;
    const D = this.disc(d.id).getBoundingClientRect(); if (!D.width) return;
    // subito dopo il drop l'Automix carica già il brano dopo: la copertina aspetta che il colpo sia finito, il caricamento no
    const wait = this.tr && !this.tr.done && this.tr.O === d.id ? 1000 : Math.max(0, this.hitAt + 950 - performance.now()), src = this.from(t, at), S = this.S[d.id] = { t, land: performance.now() + wait + this.FLY, done: false, down: false }; this.busy = performance.now() + wait + this.FLY + this.REB;
    if (wait) S.h = setTimeout(() => { if (this.S[d.id] === S) this.fly(d, S, src); }, wait); else this.fly(d, S, src);
  },
  // Curve calcolate prima e date al browser già pronte: ogni pezzo ha UNA sola animazione di transform, così la muove la scheda video
  // e resta fluida anche se la pagina è occupata. Due animazioni di transform sullo stesso elemento, o le percentuali, la riportano sulla pagina.
  curve(ms, f) { const n = Math.ceil(ms / 16); return Array.from({ length: n + 1 }, (_, i) => f((i / n) * ms)); },
  // da a a b in T ms, partendo fermo e arrivando con velocità v (unità al ms): i tratti si raccordano senza spigoli
  glide(t, T, a, b, v = 0) { const u = clamp(t / T, 0, 1); return a + (b - a) * u * u * (3 - 2 * u) + v * T * u * u * (u - 1); },
  // molla smorzata dopo l'impatto: 0 all'istante 0, affonda (negativo), risale, si ferma. 
  W: (2 * Math.PI) / 370, spring(t) { const T = this.REB; return t <= 0 || t >= T ? 0 : -Math.sin(this.W * t) * Math.exp(-t / 450) * (1 - (t / T) ** 3); },
  DIP: 0.17, SINK: 0.16, // quanto cambia la grandezza e quanto scende, in parti del disco
  bounce(D, s, k = 1, delay = 0) {
    return D.animate(this.curve(this.REB, (t) => { const w = this.spring(t) * k; return { transform: `translateY(${(-w * s * this.SINK).toFixed(2)}px) scale(${(1 + w * this.DIP).toFixed(4)})` }; }), { duration: this.REB, delay });
  },
  fly(d, S, src) {
    const t = S.t, D = this.disc(d.id), R = D.getBoundingClientRect(), s = R.width, T = this.FLY, ALL = T + this.REB; if (!s || this.still) { S.land = 0; this.S[d.id] = null; return; }
    const [x1, y1] = this.mid(R), [x0, y0] = src ? this.mid(src) : [x1, y1 - s * 0.9], k0 = src ? src.width / s : 1.5, dir = d.id === 'A' ? -1 : 1;
    const col = `--dc:var(--${d.id.toLowerCase()});`, art = t.cover ? `background-image:url('${t.cover}')` : '', old = Hands.S[d.id].track, was = old && old !== t && D.querySelector('.disc-art').style.backgroundImage;
    // sale sopra il deck, cade sul disco e la velocità della caduta è quella con cui la molla comincia ad affondare
    const UP = src ? T * 0.6 : 0, dx = x0 - x1, dy = y0 - y1, top = src ? Math.min(dy, 0) - s * 0.7 : dy, k1 = src ? 1.3 : k0, vy = this.W * s * this.SINK, vk = -this.W * this.DIP;
    const at = (t) => {
      const w = this.spring(t - T), f = t - UP, F = T - UP;
      return [this.glide(t, T * 0.86, dx, 0), t < UP ? this.glide(t, UP, dy, top) : t < T ? this.glide(f, F, top, 0, vy) : -w * s * this.SINK, t < UP ? this.glide(t, UP, k0, k1) : t < T ? this.glide(f, F, k1, 1, vk) : 1 + w * this.DIP];
    };
    const tf = ([x, y, k], a) => `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${a.toFixed(2)}deg) scale(${k.toFixed(4)})`, o = { duration: ALL, fill: 'both' };
    const box = this.put('mo-fly', x1 - s / 2, y1 - s / 2, s, s, 0, col);
    // scia della luce del deck, dietro la copertina
    if (src) for (const late of [36, 16]) { const e = box.appendChild(document.createElement('i')); e.className = 'mo-tail'; e.animate(this.curve(T, (t) => { const q = at(Math.max(0, t - late)), u = t / T; return { transform: tf([q[0], q[1], q[2] * (late > 30 ? 0.55 : 0.8)], 0), opacity: +(Math.min(1, u * 4) * Math.min(1, (1 - u) * 5) * (late > 30 ? 0.35 : 0.6)).toFixed(3) }; }), { duration: T, fill: 'both' }); }
    // l'impatto lancia fuori il disco di prima, verso l'esterno: sta sotto a quello che arriva
    if (old && old !== t) {
      const e = box.appendChild(document.createElement('i')), M = 440; e.className = 'mo-disc' + (was ? '' : ' none'); e.innerHTML = '<i></i>'; e.firstChild.style.backgroundImage = was || '';
      e.animate(this.curve(M, (t) => { const u = t / M; return { transform: tf([dir * s * 1.25 * u, s * (0.95 * u * u - 0.62 * u), 1 - 0.4 * u], dir * 260 * u), opacity: t ? +(1 - u * u).toFixed(3) : 0 }; }), { duration: M, delay: T - 20, fill: 'both' });
    }
    const body = box.appendChild(document.createElement('i')), badge = box.appendChild(document.createElement('b')); body.className = 'mo-body'; badge.className = 'mo-badge'; badge.textContent = d.id;
    body.innerHTML = `<i class="mo-disc${art ? '' : ' none'}"><i style="${art}"></i></i><i class="cov${art ? '' : ' none'}" style="${art}"></i>`; const [disc, sq] = body.children, spin = disc.firstChild;
    body.animate(this.curve(ALL, (t) => ({ transform: tf(at(t), this.glide(t, T, 0, dir * 360)) })), o);
    badge.animate(this.curve(ALL, (t) => { const q = at(t); return { transform: tf([q[0], q[1], q[2] * this.glide(t - T * 0.6, T * 0.3, 0.2, 1)], 0), opacity: +this.glide(t - T * 0.6, T * 0.25, 0, 1).toFixed(3) }; }), o);
    // mentre gira la copertina quadrata lascia il posto al vinile
    sq.animate([{ opacity: 1 }, { opacity: 0 }], { duration: T * 0.22, delay: T * 0.34, fill: 'both' }); disc.animate([{ opacity: 0 }, { opacity: 1 }], { duration: T * 0.16, delay: T * 0.26, fill: 'both' });
    // il disco vero rimbalza sotto alla copertina con la stessa curva e nello stesso istante, così il passaggio non si vede
    S.b = this.bounce(D, s, 1, T); S.x = box; S.land = performance.now() + T; this.busy = S.land + this.REB;
    // mentre cade il vinile si mette già all'angolo del disco vero (la tacca segue la posizione nel brano)
    setTimeout(() => { if (this.S[d.id] === S && S.done) spin.animate([{ transform: 'none' }, { transform: `rotate(${((d.pos / TURN) % 1 + 1.5) % 1 * 360 - 180}deg)` }], { duration: T * 0.36, easing: 'ease-in-out', fill: 'both' }); }, T * 0.6);
    S.h = setTimeout(() => {
      if (this.S[d.id] !== S) return; S.down = true; S.b = null;
      if (S.done) this.leave(d.id, true); else spin.animate([{ transform: 'none' }, { transform: 'rotate(360deg)' }], { duration: 1400, iterations: 30 }); // file grande ancora in lettura: il disco gira finché è pronto
    }, T);
  },
  // il brano è pronto (o non si legge): appena la copertina è a terra lascia il posto al disco vero
  loaded(d, t, ok) { const S = this.S[d.id]; if (!S || S.t !== t) return; if (!ok) return this.drop(d.id); S.done = true; if (S.down) this.leave(d.id); },
  leave(id, landed) { const S = this.S[id]; if (!S) return; this.S[id] = null; S.land = 0; if (S.b) S.b.cancel(); if (!S.x) return; const ms = landed ? 420 : 220; S.x.animate([{ opacity: 1 }, { opacity: 1, offset: landed ? 0.7 : 0.3 }, { opacity: 0 }], { duration: ms, fill: 'both' }); setTimeout(() => S.x.remove(), ms + 20); },
  drop(id) { const S = this.S[id]; if (!S) return; clearTimeout(S.h); this.leave(id); },
  // i sei raggi dell'asterisco: solo sullo storico, a set salvato. Attorno ai dischi Vega non li vuole
  rays(x, y, r, len, css, ms) {
    for (let i = 0; i < 6; i++) {
      const a = i * 60 - 90, e = this.put('mo-ray', x, y - 3, len, 6, ms, css + `transform:rotate(${a}deg)`); e.innerHTML = '<i></i>';
      e.firstChild.animate([{ transform: `translateX(${r * 0.8}px) scaleX(.1)`, opacity: 1 }, { transform: `translateX(${r}px) scaleX(1)`, opacity: 1, offset: 0.4 }, { transform: `translateX(${r + len * 0.9}px) scaleX(.05)`, opacity: 0 }], { duration: ms, easing: this.OUT, fill: 'both' });
    }
  },

  // ---------- 2. switch dell'Automix: la luce sul bordo passa da un deck all'altro, un passo a ogni beat del mix ----------
  // Tutto dentro i deck: niente al centro dello schermo (Vega, 23/12/2026).
  tick() {
    if (!ctx) return; const tr = Automix.trans, w = this.tr;
    if (tr && (!w || w.tr !== tr)) { this.off(); const drop = tr.tEnd - 0.03; this.tr = { tr, O: tr.O.id, I: tr.I.id, drop, bd: tr.bd, n: Math.max(4, Math.round((drop - tr.tStart) / tr.bd)), k: -1e9 }; return; }
    if (!w) return;
    if (w.done) { if (!tr) this.tr = null; return; }
    if (!tr && ctx.currentTime < w.drop) return this.off(); // Automix fermato prima del drop
    const n = (ctx.currentTime - (ctx.outputLatency || 0) - w.drop) / w.bd, k = Math.floor(n); if (k === w.k || k < -w.n) return;
    w.k = k;
    if (k < 0) { if (this.still) return; this.edges(w, (k + w.n + 1) / (w.n + 1)); if (k >= -4) this.charge(w, k + 4); return; }
    w.done = true; if (!this.still && n * w.bd < 0.4) this.strike(w); this.unlight(w, 520);
  },
  // p = quanto mix è passato: la cornice di chi esce si svuota verso il mixer, quella di chi entra si riempie partendo dal mixer
  edges(w, p) {
    if (!w.edge) {
      const x = (id) => decks[id].el.getBoundingClientRect().left, left = x(w.O) < x(w.I) ? w.O : w.I;
      w.edge = [w.O, w.I].map((id) => {
        const e = document.createElement('i'), side = id === left ? 1 : -1; e.className = 'mo-edge'; e.ariaHidden = 'true'; e.style.setProperty('--dc', `var(--${id.toLowerCase()})`); e.innerHTML = '<i><i></i></i>';
        decks[id].el.append(e); return { e, side, out: id === w.O, at: id === w.O ? 0 : 1 };
      });
    }
    const o = { duration: Math.min(420, w.bd * 900), easing: this.OUT, fill: 'both' }, wide = w.edge.map((g) => g.e.offsetWidth);
    // finestra e cornice si muovono in versi opposti: la cornice resta ferma e se ne vede solo un pezzo
    w.edge.forEach((g, i) => { const to = g.out ? p : 1 - p, a = g.at * wide[i] * g.side, b = to * wide[i] * g.side, m = g.e.firstChild; g.at = to; for (const [q, z] of [[m, 1], [m.firstChild, -1]]) { const n = q.animate([{ transform: `translateX(${a * z}px)` }, { transform: `translateX(${b * z}px)` }], o); if (q._mo) q._mo.cancel(); q._mo = n; } });
  },
  unlight(w, ms) { const g = w.edge; w.edge = null; if (g) for (const { e } of g) { e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-in', fill: 'both' }); setTimeout(() => e.remove(), ms + 20); } },
  // ultimi 4 beat: il disco che esce batte il tempo
  charge(w, i) { this.disc(w.O).animate([{ transform: 'none' }, { transform: `scale(${1.02 + i * 0.012})`, offset: 0.15 }, { transform: 'none' }], { duration: Math.min(320, w.bd * 800), easing: 'ease-out' }); },
  // drop: la cornice è tutta di chi entra, il suo deck si accende per un attimo e il disco rimbalza
  strike(w) {
    this.hitAt = performance.now(); this.edges(w, 1); const D = this.disc(w.I), r = decks[w.I].el.getBoundingClientRect(), left = r.left < decks[w.O].el.getBoundingClientRect().left;
    const e = this.put('mo-wash ' + (left ? 'l' : 'r'), r.left, r.top, r.width, r.height, 950, `--dc:var(--${w.I.toLowerCase()});--to:${left ? 'left' : 'right'}`); e.innerHTML = '<i></i>';
    e.firstChild.animate([{ transform: `translateX(${(left ? 1.62 : -1.62) * r.width}px)`, opacity: 1, easing: this.OUT }, { transform: 'none', opacity: 1, offset: 0.36 }, { transform: 'none', opacity: 0 }], { duration: 950, fill: 'both' });
    this.bounce(D, D.offsetWidth, 1.25); this.busy = Math.max(this.busy, performance.now() + this.REB);
    AutomixUI.turn = (AutomixUI.turn || 0) + 360; $('#amToggle .am-star').style.transform = `rotate(${AutomixUI.turn}deg)`; // l'asterisco sul tasto fa un giro intero
  },
  off() { const w = this.tr; this.tr = null; if (w) this.unlight(w, 200); },

  // ---------- 4. Rec: il tasto si trasforma, a fine set il file si posa nello storico ----------
  // paint cambia scritta e colori; qui il colore nuovo si allarga dal puntino e i tasti accanto scivolano invece di saltare
  rec(b, st, paint) {
    if (this.still || !b.offsetParent) return paint();
    const near = [...b.parentNode.children].filter((e) => e.offsetParent && e !== b), at = near.map((e) => e.getBoundingClientRect().left), r0 = b.getBoundingClientRect(); paint();
    const r1 = b.getBoundingClientRect(), dot = b.querySelector('.dot').getBoundingClientRect(), o = { duration: 440, easing: this.SPRING };
    near.forEach((e, i) => { const dx = at[i] - e.getBoundingClientRect().left; if (Math.abs(dx) > 0.5) e.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], o); });
    b.animate([{ transform: `translateX(${(r0.left + r0.width / 2) - (r1.left + r1.width / 2)}px) scale(${st === 'arm' ? 1.12 : 0.92})` }, { transform: 'none' }], o);
    const x = dot.left - r1.left + dot.width / 2, y = r1.height / 2, f = document.createElement('i'); f.className = 'rec-fill ' + st; f.style.cssText = `left:${x - 10}px;top:${y - 10}px`; b.prepend(f);
    f.animate([{ transform: 'scale(0)', opacity: 1 }, { transform: `scale(${Math.ceil(r1.width / 10)})`, opacity: 1, offset: 0.75 }, { transform: `scale(${Math.ceil(r1.width / 10)})`, opacity: 0 }], { duration: 480, easing: 'cubic-bezier(.3,.1,.3,1)', fill: 'both' }); setTimeout(() => f.remove(), 500);
    b.querySelector('.lbl').animate([{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: this.SPRING });
    if (st === 'arm') { const d = document.createElement('i'); d.className = 'rec-left'; b.append(d); d.animate([{ transform: 'none' }, { transform: 'scaleX(0)' }], { duration: 3000, fill: 'both' }); setTimeout(() => d.remove(), 3000); } // quanto tempo resta per confermare
    else b.querySelector('.rec-left')?.remove();
    if (st === 'on') { const [cx, cy] = this.mid(dot); for (let i = 0; i < 3; i++) this.put('mo-ring', cx - 20, cy - 20, 40, 40, 1000, '--dc:#ff2d4d;').animate([{ transform: 'scale(.4)', opacity: 1 }, { transform: 'scale(3.4)', opacity: 0 }], { duration: 760, delay: i * 120, easing: this.OUT, fill: 'both' }); }
  },
  // andamento del set, un valore ogni mezzo secondo: quando sono troppi si uniscono a due a due
  env(R) { const e = R.env || (R.env = { v: [], n: 1, c: 0, m: 0 }); e.m = Math.max(e.m, Levels.S.A.pk, Levels.S.B.pk); if (++e.c < e.n) return; e.v.push(e.m); e.c = e.m = 0; if (e.v.length >= 128) { e.v = e.v.filter((_, i) => i % 2).map((x, i) => Math.max(x, e.v[i * 2])); e.n *= 2; } },
  // esce dal tasto appena fermi; ritorna cosa fare quando il salvataggio è finito
  recOut(R, secs) {
    if (this.still) return (ok) => { if (ok) this.fresh(); };
    const b = $('#rec').getBoundingClientRect(), w = 236, h = 58, x = clamp(b.left + b.width / 2 - w / 2, 8, innerWidth - w - 8), y = b.bottom + 12, v = R.env && R.env.v.length ? R.env.v : [0], N = 22;
    const bars = Array.from({ length: N }, (_, i) => { const a = Math.floor(i * v.length / N), m = Math.max(...v.slice(a, Math.max(a + 1, Math.floor((i + 1) * v.length / N)))); return Math.max(0.1, (m / 100) ** 2); });
    const wx = this.put('mo-file', x, y, w, h), wy = wx.appendChild(document.createElement('i')), t0 = performance.now(), ox = b.left + b.width / 2 - (x + w / 2);
    wy.innerHTML = `<span class="mo-card"><span class="mo-bars">${bars.map((k) => `<i style="--h:${k.toFixed(2)}"></i>`).join('')}</span><span class="mo-ft"><b>Set registrato</b><span>${SetHistory.ts(secs)} · ${R.m.ext.toUpperCase()}</span></span></span>`; const card = wy.firstChild;
    card.animate([{ transform: `translate(${ox}px,-40px) scale(.15)`, opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 460, easing: this.SPRING, fill: 'both' });
    card.querySelectorAll('.mo-bars i').forEach((e, i) => e.animate([{ transform: 'scaleY(0)' }, { transform: 'scaleY(var(--h))' }], { duration: 380, delay: 140 + i * 16, easing: this.SPRING, fill: 'both' }));
    return (ok) => setTimeout(() => {
      const to = ok && this.seen($('#histBtn'), $('#sideNav'));
      if (!to) { card.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(-14px) scale(.94)', opacity: 0 }], { duration: 240, easing: this.IN, fill: 'both' }); setTimeout(() => wx.remove(), 260); if (ok) this.fresh(); return; }
      const T = 700, ic = $('#histBtn svg').getBoundingClientRect(), [x1, y1] = this.mid(ic), dx = x1 - (x + w / 2), dy = y1 - (y + h / 2), o = { duration: T, fill: 'both' };
      wx.animate([{ transform: 'none' }, { transform: `translateX(${dx}px)` }], { ...o, easing: 'cubic-bezier(.5,0,.35,1)' }); wy.animate([{ transform: 'none' }, { transform: `translateY(${dy}px)` }], { ...o, easing: 'cubic-bezier(.45,-.3,.6,1)' });
      card.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(1.06) rotate(-5deg)', offset: 0.25 }, { transform: 'scale(.42) rotate(8deg)', opacity: 1, offset: 0.85 }, { transform: 'scale(.08) rotate(0)', opacity: 0 }], { ...o, easing: 'ease-in-out' });
      setTimeout(() => { wx.remove(); this.fresh(true); }, T - 20);
    }, Math.max(0, 1050 - (performance.now() - t0)));
  },
  // puntino rosso su "Storico dei set" finché non lo apri
  fresh(hit) {
    const b = $('#histBtn'); b.classList.add('fresh'); if (!hit || this.still) return; const ic = b.querySelector('svg'), [x, y] = this.mid(ic.getBoundingClientRect()), o = { duration: 520, easing: this.SPRING };
    b.animate([{ transform: 'translateY(4px) scale(.96)' }, { transform: 'none' }], o); ic.animate([{ transform: 'scale(1.9) rotate(-60deg)' }, { transform: 'none' }], o);
    this.put('mo-ring', x - 16, y - 16, 32, 32, 560, '--dc:#ff2d4d;').animate([{ transform: 'scale(.5)', opacity: 1 }, { transform: 'scale(2.6)', opacity: 0 }], { duration: 540, easing: this.OUT, fill: 'both' }); this.rays(x, y, 14, 22, '--dc:#ff2d4d;', 420);
  },
  // aprendo lo storico la serata registrata fa un cenno
  opened() { const b = $('#histBtn'); if (!b.classList.contains('fresh')) return; b.classList.remove('fresh'); const s = $('#history .hs-list button'), h = $('#history .hs-sub'); if (this.still) return; for (const e of [s, h]) if (e) e.animate([{ transform: 'translateX(-16px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 480, delay: 160, easing: this.SPRING, fill: 'backwards' }); }
};
// un'animazione che si rompe non deve mai fermare un caricamento, uno switch o una registrazione
for (const [k, alt] of [['load'], ['fly'], ['loaded'], ['tick'], ['opened'], ['fresh'], ['env'], ['rec', (b, st, paint) => paint()], ['recOut', () => () => { }]]) {
  const f = Motion[k]; Motion[k] = function (...a) { try { return f.apply(this, a); } catch (e) { console.warn('Animazione', k, e); return alt && alt(...a); } };
}
