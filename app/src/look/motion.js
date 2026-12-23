// ======================= Animazioni: copertina che vola, colpo dello switch, registrazione =======================
// Inserito da build.js dentro app.js: vede $, $$, ctx, decks, Automix, AutomixUI, Levels, SetHistory, clamp.
// Regole: si muovono solo transform e opacity, ogni animazione finisce da sola e nessuna fa aspettare la musica o i comandi.
// Tutto sta in un livello trasparente sopra i deck che non prende i clic. Con "riduci movimento" o la finestra nascosta non parte niente.
const Motion = {
  SPRING: 'cubic-bezier(.34,1.45,.5,1)', OUT: 'cubic-bezier(.16,1,.3,1)', IN: 'cubic-bezier(.5,0,.85,.4)',
  FLY: 640, // durata del volo fino all'impatto
  S: { A: null, B: null }, box: null, tr: null, hitAt: -1e4,
  get still() { return document.hidden || matchMedia('(prefers-reduced-motion:reduce)').matches; },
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
    const wait = this.tr && !this.tr.done && this.tr.O === d.id ? 1000 : Math.max(0, this.hitAt + 950 - performance.now()), src = this.from(t, at), S = this.S[d.id] = { t, land: performance.now() + wait + this.FLY, done: false, down: false };
    if (wait) S.h = setTimeout(() => { if (this.S[d.id] === S) this.fly(d, S, src); }, wait); else this.fly(d, S, src);
  },
  fly(d, S, src) {
    const t = S.t, D = this.disc(d.id).getBoundingClientRect(), s = D.width, T = this.FLY; if (!s || this.still) { S.land = 0; this.S[d.id] = null; return; }
    const [x1, y1] = this.mid(D), [x0, y0] = src ? this.mid(src) : [x1, y1 - s * 0.9], k0 = src ? src.width / s : 1.5;
    const col = `--dc:var(--${d.id.toLowerCase()});`, art = t.cover ? `background-image:url('${t.cover}')` : '', dir = d.id === 'A' ? -1 : 1;
    const mover = (cls, delay) => {
      const x = this.put(cls, x1 - s / 2, y1 - s / 2, s, s, 0, col), y = x.appendChild(document.createElement('i')), o = { duration: T - delay, delay, fill: 'both' };
      x.animate([{ transform: `translateX(${x0 - x1}px)` }, { transform: 'none' }], { ...o, easing: 'cubic-bezier(.45,0,.3,1)' });
      // sale sopra il deck, resta un attimo sospesa e cade sul disco accelerando: l'impatto è il punto più veloce
      const top = Math.min(y0 - y1, 0) - s * (src ? 0.75 : 0), fall = 'cubic-bezier(.5,0,.95,.7)';
      y.animate(src ? [{ transform: `translateY(${y0 - y1}px)`, easing: 'cubic-bezier(.4,0,.3,1)' }, { transform: `translateY(${top}px)`, offset: 0.66, easing: fall }, { transform: 'none' }] : [{ transform: `translateY(${top}px)`, easing: fall }, { transform: 'none' }], o); return [x, y];
    };
    // scia della luce del deck, dietro la copertina
    if (src) for (let i = 4; i; i--) { const [x, y] = mover('mo-tail', i * 34), k = 0.95 - i * 0.14; y.innerHTML = '<i></i>'; y.firstChild.animate([{ transform: `scale(${k0 * 0.6})`, opacity: 0 }, { opacity: 0.8 - i * 0.14, offset: 0.35 }, { opacity: 0.8 - i * 0.14, transform: `scale(${k})`, offset: 0.8 }, { transform: `scale(${k})`, opacity: 0 }], { duration: T, fill: 'both' }); setTimeout(() => x.remove(), T + 80); }
    const [x, y] = mover('mo-fly', 0);
    y.innerHTML = `<i class="mo-rot"><i class="mo-disc${art ? '' : ' none'}"><i style="${art}"></i></i><i class="cov${art ? '' : ' none'}" style="${art}"></i></i><b class="mo-badge">${d.id}</b>`;
    const [rot, badge] = y.children, [disc, sq] = rot.children;
    // giro e grandezza vanno per conto loro: un movimento solo ciascuno, senza scatti in mezzo
    rot.animate([{ rotate: '0deg' }, { rotate: `${dir * 360}deg` }], { duration: T, easing: 'cubic-bezier(.35,0,.45,1)', fill: 'both' });
    rot.animate([{ scale: k0, easing: 'cubic-bezier(.4,0,.3,1)' }, { scale: 1.32, offset: 0.66, easing: 'cubic-bezier(.5,0,.95,.7)' }, { scale: 1 }], { duration: T, fill: 'both' });
    // mentre gira la copertina quadrata lascia il posto al vinile
    sq.animate([{ opacity: 1 }, { opacity: 1, offset: 0.34 }, { opacity: 0, offset: 0.56 }, { opacity: 0 }], { duration: T, fill: 'both' });
    disc.animate([{ opacity: 0 }, { opacity: 0, offset: 0.26 }, { opacity: 1, offset: 0.42 }, { opacity: 1 }], { duration: T, fill: 'both' });
    badge.animate([{ opacity: 0, transform: 'scale(0)' }, { opacity: 0, transform: 'scale(0)', offset: 0.72 }, { opacity: 1, transform: 'none' }], { duration: T, easing: 'linear', fill: 'both' });
    S.x = x; S.land = performance.now() + T;
    // mentre cade il vinile si mette già all'angolo del disco vero (la tacca segue la posizione nel brano)
    setTimeout(() => { if (this.S[d.id] === S && S.done) disc.firstChild.animate([{ rotate: '0deg' }, { rotate: `${((d.pos / TURN) % 1 + 1.5) % 1 * 360 - 180}deg` }], { duration: T * 0.34, easing: 'ease-in-out', fill: 'both' }); }, T * 0.66);
    // l'impatto lancia fuori il disco di prima, verso l'esterno
    const old = Hands.S[d.id].track, was = old && old !== t && this.disc(d.id).querySelector('.disc-art').style.backgroundImage;
    if (old && old !== t) setTimeout(() => {
      if (this.S[d.id] !== S) return; const o = this.put('mo-disc' + (was ? '' : ' none'), x1 - s / 2, y1 - s / 2, s, s, 460, col); o.innerHTML = '<i></i>'; o.firstChild.style.backgroundImage = was || ''; this.box.prepend(o); // sotto a quello che arriva
      o.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dir * s * 0.5}px,${-s * 0.18}px) rotate(${dir * 120}deg) scale(.86)`, opacity: 0.9, offset: 0.45 }, { transform: `translate(${dir * s * 1.25}px,${s * 0.5}px) rotate(${dir * 300}deg) scale(.6)`, opacity: 0 }], { duration: 460, easing: 'cubic-bezier(.3,.1,.7,.9)', fill: 'both' });
    }, T - 40);
    S.h = setTimeout(() => {
      if (this.S[d.id] !== S) return; S.down = true; this.bounce([this.disc(d.id), x], s); // copertina e disco vero rimbalzano insieme, così il passaggio non si vede
      if (S.done) this.leave(d.id, true); else rot.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], { duration: 1400, iterations: 30 }); // file grande ancora in lettura: il disco gira finché è pronto
    }, T);
  },
  // il brano è pronto (o non si legge): appena la copertina è a terra lascia il posto al disco vero
  loaded(d, t, ok) { const S = this.S[d.id]; if (!S || S.t !== t) return; if (!ok) return this.drop(d.id); S.done = true; if (S.down) this.leave(d.id); },
  leave(id, landed) { const S = this.S[id]; if (!S) return; this.S[id] = null; S.land = 0; if (!S.x) return; const ms = landed ? 420 : 220; S.x.animate([{ opacity: 1 }, { opacity: 1, offset: landed ? 0.7 : 0.3 }, { opacity: 0 }], { duration: ms, fill: 'both' }); setTimeout(() => S.x.remove(), ms + 20); },
  drop(id) { const S = this.S[id]; if (!S) return; clearTimeout(S.h); this.leave(id); },
  // schianto sul disco: affonda, rimbalza verso l'alto e si assesta come una molla. k = forza
  bounce(els, s, k = 1) {
    const N = 40, HALF = 165, MS = HALF * 5, f = Array.from({ length: N + 1 }, (_, i) => {
      const u = i / N, q = -Math.sin(u * 5 * Math.PI) * Math.exp(-u * 2.3) * (1 - u ** 3) * k, w = q > 0 ? q * 1.6 : q; // negativo = premuto giù, in su salta di più
      return { transform: `translateY(${(-w * s * 0.16).toFixed(2)}px) scale(${(1 + w * 0.17).toFixed(4)})` };
    });
    for (const e of els) e.animate(f, { duration: MS });
  },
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
    const o = { duration: Math.min(420, w.bd * 900), easing: this.OUT, fill: 'both' };
    // finestra e cornice si muovono in versi opposti: la cornice resta ferma e se ne vede solo un pezzo
    for (const g of w.edge) { const to = g.out ? p : 1 - p, a = g.at * 100 * g.side, b = to * 100 * g.side, m = g.e.firstChild; g.at = to; m.animate([{ transform: `translateX(${a}%)` }, { transform: `translateX(${b}%)` }], o); m.firstChild.animate([{ transform: `translateX(${-a}%)` }, { transform: `translateX(${-b}%)` }], o); }
  },
  unlight(w, ms) { const g = w.edge; w.edge = null; if (g) for (const { e } of g) { e.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-in', fill: 'both' }); setTimeout(() => e.remove(), ms + 20); } },
  // ultimi 4 beat: il disco che esce batte il tempo
  charge(w, i) { this.disc(w.O).animate([{ transform: 'none' }, { transform: `scale(${1.02 + i * 0.012})`, offset: 0.15 }, { transform: 'none' }], { duration: Math.min(320, w.bd * 800), easing: 'ease-out' }); },
  // drop: la cornice è tutta di chi entra, il suo deck si accende per un attimo e il disco rimbalza
  strike(w) {
    this.hitAt = performance.now(); this.edges(w, 1); const D = this.disc(w.I), r = decks[w.I].el.getBoundingClientRect(), left = r.left < decks[w.O].el.getBoundingClientRect().left;
    const e = this.put('mo-wash ' + (left ? 'l' : 'r'), r.left, r.top, r.width, r.height, 950, `--dc:var(--${w.I.toLowerCase()});--to:${left ? 'left' : 'right'}`); e.innerHTML = '<i></i>';
    e.firstChild.animate([{ transform: `translateX(${left ? 101 : -101}%)`, opacity: 1, easing: this.OUT }, { transform: 'none', opacity: 1, offset: 0.36 }, { transform: 'none', opacity: 0 }], { duration: 950, fill: 'both' });
    this.bounce([D], D.offsetWidth, 1.25);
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
