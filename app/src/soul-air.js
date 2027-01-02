// ======================= In onda dentro la Soul: il brano che va, quello dopo e la sinapsi che li unisce =======================
// Vale per DJ Soul (le tre viste) e per Automix Soul. È una tela sottile sopra il disegno 3D: così la galassia o il cervello sotto possono restare fermi e
// non pesare, e si muove solo il filo. Gli impulsi partono sul tempo del brano in onda. Solo fatti veri: niente in onda, niente filo; il brano dopo c'è
// solo se è già su un deck o lo ha scelto l'Automix. Con "riduci movimento" il filo si vede e resta fermo.
const SoulAir = {
  WH: [255, 255, 255], GREY: [196, 202, 220],
  // { cur, next, mix, style }: mix = si sentono tutti e due, style = lo switch che l'Automix ha preparato. null = non c'è musica in onda
  state() {
    const D = Jam.decks().filter((d) => d && d.track), on = (d) => (d.remote ? !!(d.playing && d.air) : Guard.onAir(d)), L = D.filter(on); if (!L.length) return null;
    const heard = (d) => (d._hT === d.track ? d._heard || 0 : 0), AM = Automix.on ? Automix : null, tr = AM && AM.trans; L.sort((a, b) => heard(b) - heard(a) || (a.playedAt || 0) - (b.playedAt || 0));
    const c = tr ? tr.O : AM && AM.lead && AM.lead.track ? AM.lead : L[0], two = tr ? (on(tr.I) ? tr.I : null) : L.find((d) => d !== c), same = (t) => !t || Same.copy(t, c.track); let next = tr ? tr.I.track : two ? two.track : null;
    if (!next) { const fresh = (d) => d !== c && !same(d.track) && (d.remote ? !d.playing && d.pos < 30 : !(d._hT === d.track && (d._logged || d._heard > 5))), o = c.other, q = o && o.due; next = q && !same(q) ? q : o && o.track && fresh(o) ? o.track : (D.find(fresh) || {}).track || (AM && AM.queue[0]) || null; }
    if (same(next)) next = null; return { cur: c.track, next, mix: !!(two && next === two.track), style: tr ? tr.style : AM && AM.plan && AM.plan.style || '' };
  },
  facts(t) { const v = trackView(t), g = genreView(t), k = v && v.key; return { key: t.key, title: t.title || t.name || '', bpm: (v && v.bpm && Math.round(v.bpm)) || 0, num: (k && k.camelotNum) || 0, let: (k && k.camelotLetter) || '', genre: (g && g.name) || '', hue: SoulLive.hue(Genres.id(t)) }; },

  // o: { box = dove stanno le etichette, V() = la vista 3D, size() = [w, h], place(brano, 'cur' | 'next') = { p: dov'è adesso, c: colore }, mid(a, b, stato) = il punto da cui
  //      passa il filo, show() = quanto si vede 0…1, hard() e soft() = riquadri da non coprire e da evitare, glide = i punti scivolano da un posto all'altro, tag(stato) }
  open(o) {
    const cv = document.createElement('canvas'), g = cv.getContext('2d'), me = this, N = new Map(), FIRE = [], W = [], M = 26, A = { boxes: [], keys: [], st: null }; cv.className = 'sa-cv'; cv.setAttribute('aria-hidden', 'true'); o.box.prepend(cv);
    let w = 0, h = 0, k = 1, last = 0, tm = 0, raf = 0, dead = false, grow = 0, pair = '', was = 0, beats = 0, due = 0, flare = 0, sig = '', read = 0;
    const size = () => { const [a, b] = o.size(), q = Math.min(1.5, devicePixelRatio || 1); w = a; h = b; if (q !== k) { k = q; F = null; } };
    // la tela è grande quanto il filo, non quanto lo schermo: a ogni disegno si rifà solo quel pezzo. Cambia misura a scatti, e solo se non ci sta più o è troppo larga
    let F = null; const frame = (r) => {
      const a = [Math.max(0, r[0]), Math.max(0, r[1]), Math.min(w, r[2]), Math.min(h, r[3])]; if (a[2] <= a[0] || a[3] <= a[1]) return false; if (F && a[0] >= F[0] && a[1] >= F[1] && a[2] <= F[2] && a[3] <= F[3] && (F[2] - F[0]) * (F[3] - F[1]) < ((a[2] - a[0] + 120) * (a[3] - a[1] + 120)) * 1.9) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); return true; }
      const S = 32; F = [Math.max(0, Math.floor((a[0] - S) / S) * S), Math.max(0, Math.floor((a[1] - S) / S) * S), Math.min(w, Math.ceil((a[2] + S) / S) * S), Math.min(h, Math.ceil((a[3] + S) / S) * S)]; cv.width = Math.round((F[2] - F[0]) * k); cv.height = Math.round((F[3] - F[1]) * k); cv.style.cssText = `left:${F[0]}px;top:${F[1]}px;width:${F[2] - F[0]}px;height:${F[3] - F[1]}px`; return true;
    };
    const el = (n) => { const e = document.createElement('div'); e.className = 'sa-t'; e.innerHTML = '<b></b><span><i></i><em data-v="1"></em><em data-v="2"></em><em data-v="0"></em></span>'; e.hidden = true; o.box.append(e); n.e = e; n.w = 0; };
    // chi c'è adesso: si rilegge quattro volte al secondo, i fatti del brano solo quando cambia qualcosa
    const look = (now) => {
      if (now - read < 250) return; read = now; let s = null; try { s = me.state(); } catch (e) { s = null; } A.st = s; const want = s ? [['cur', s.cur], ['next', s.next]].filter((x) => x[1]) : [], keys = want.map((x) => x[1].key); A.keys = keys;
      for (const [r, t] of want) { let n = N.get(t.key); if (!n) { N.set(t.key, (n = { a: 0 })); el(n); } const f = me.facts(t), tag = r === 'cur' ? 'In onda' : s.mix ? 'Sta entrando' : o.tag ? o.tag(s) : 'Dopo', z = [r, tag, f.title, f.bpm, f.num, f.let, f.genre].join('|'); n.r = r; n.f = f; n.hot = r === 'cur' || s.mix; if (n.z !== z) { n.z = z; const E = n.e; E.className = 'sa-t ' + r; E.firstChild.textContent = f.title; const [i, b, q, j] = E.lastChild.children; i.textContent = tag; b.textContent = f.bpm ? f.bpm + ' BPM' : ''; q.textContent = f.num ? f.num + f.let : ''; j.textContent = f.genre; n.w = 0; } }
      for (const [x, n] of N) n.on = keys.includes(x); const p = keys.length > 1 ? keys.join('>') : ''; if (p !== pair) { pair = p; grow = 0; FIRE.length = 0; beats = 0; due = now + 500; }
    };
    const glow = (c, x, y, r, a) => { if (a < 0.01) return; g.globalAlpha = Math.min(1, a); g.drawImage(Soul.halo(c), x - r, y - r, r * 2, r * 2); };
    // l'etichetta sta accanto al suo punto, dove non copre niente; cambia lato solo se lì non ci sta più
    const tags = (L) => {
      const hard = o.hard(), soft = o.soft ? o.soft() : [], hit = (r, q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]; A.boxes = [];
      for (const n of L) { const E = n.e, [x, y, z] = n.s, off = z > 8 || x < 0 || y < 0 || x > w || y > h || n.a < 0.05; if (E.hidden !== off) E.hidden = off; if (off) continue; if (!n.w) { n.w = E.offsetWidth; n.h = E.offsetHeight; } const d = n.R + 6, S = [[x + d, y - n.h / 2], [x - d - n.w, y - n.h / 2], [x - n.w / 2, y - d - n.h], [x - n.w / 2, y + d]]; let best = 1e9, at = 0;
        S.forEach((p, i) => { const r = [p[0] - 3, p[1] - 3, p[0] + n.w + 3, p[1] + n.h + 3], c = (r[0] < 4 || r[1] < 4 || r[2] > w - 4 || r[3] > h - 4 ? 20 : 0) + [...hard, ...A.boxes].filter((q) => hit(r, q)).length * 10 + soft.filter((q) => hit(r, q)).length * 2 + W.filter((q) => hit(r, [q[0], q[1], q[0], q[1]])).length * 0.5 + (i === n.side ? -3 : o.side && o.side[n.r] === i ? -1.5 : i * 0.1); if (c < best) { best = c; at = i; } });
        n.side = at; const X = clamp(S[at][0], 4, Math.max(4, w - n.w - 4)), Y = clamp(S[at][1], 4, Math.max(4, h - n.h - 4)); E.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`; E.style.opacity = Math.min(1, n.a).toFixed(2); A.boxes.push([X - 3, Y - 3, X + n.w + 3, Y + n.h + 3]); }
      const z = A.boxes.map((r) => r.map((v) => Math.round(v / 6))).join(); if (z !== sig) { sig = z; if (o.moved) o.moved(); } // le altre etichette fanno posto
    };
    const draw = (now) => {
      size(); const V = o.V(), dt = last ? Math.min(80, now - last) : 16, still = Soul.still; last = now; look(now); const show = V ? o.show() : 0, L = []; A.boxes = []; const blank = () => { if (F) { F = null; cv.width = cv.height = 1; } }; if (!w || !V) { for (const n of N.values()) n.e.hidden = true; A.on = false; if (sig) { sig = ''; if (o.moved) o.moved(); } return blank(); }
      for (const [x, n] of N) { n.a = still ? +n.on : clamp(n.a + (n.on ? dt : -dt) / 420, 0, 1); if (!n.on && !n.a) { n.e.remove(); N.delete(x); continue; } if (show < 0.02) { n.e.hidden = true; continue; } const q = o.place(n.f, n.r); if (!q) { n.e.hidden = true; continue; } n.p = n.p && o.glide && !still ? n.p.map((v, i) => v + (q.p[i] - v) * (1 - Math.exp(-dt / 260))) : q.p; n.c = q.c; n.s = V.at(n.p); n.R = 13 * clamp(Math.sqrt(V.D0 / V.cam.D), 0.8, 2); n.e.style.setProperty('--c', `rgb(${n.c})`); if (n.on) L.push(n); else if (!n.e.hidden) n.e.style.opacity = n.a.toFixed(2); }
      if (!L.length) { blank(); A.on = false; if (sig) { sig = ''; if (o.moved) o.moved(); } return; } A.on = true; let run = 0; try { run = Soul.pulse(now); } catch (e) { run = 0; } const beat = still ? 0 : (1 - clamp(run, 0, 1)) ** 3, a = L.find((n) => n.r === 'cur'), b = L.find((n) => n.r === 'next'), mix = A.st && A.st.mix; let P = [], amp = 0; W.length = 0;
      if (a && b && a.s[2] < 8 && b.s[2] < 8) { const m = o.mid(a.p, b.p, A.st), C = a.p.map((v, i) => 2 * m[i] - (v + b.p[i]) / 2); for (let i = 0; i <= M; i++) { const u = i / M, q = 1 - u; P.push(V.at(a.p.map((v, j) => q * q * v + 2 * u * q * C[j] + u * u * b.p[j]))); }
        if (P.every((p) => p[2] < 8)) { amp = clamp(Math.hypot(a.s[0] - b.s[0], a.s[1] - b.s[1]) * 0.045, 3, 15); W.push(...P); } else P = []; }
      let box = [1e9, 1e9, -1e9, -1e9]; const take = (x, y, r) => { box = [Math.min(box[0], x - r), Math.min(box[1], y - r), Math.max(box[2], x + r), Math.max(box[3], y + r)]; }; for (const n of L) if (n.s[2] < 8) take(n.s[0], n.s[1], n.R * 4.6); for (const p of P) take(p[0], p[1], amp + 18);
      if (!frame(box)) { FIRE.length = 0; return tags(L); } g.setTransform(k, 0, 0, k, -F[0] * k, -F[1] * k); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
      if (P.length) { grow = still ? 1 : Math.min(1, grow + dt / 900); { const Q = P.map((p, i) => { const x = P[Math.max(0, i - 1)], y = P[Math.min(M, i + 1)], l = Math.hypot(y[0] - x[0], y[1] - x[1]) || 1; return [-(y[1] - x[1]) / l, (y[0] - x[0]) / l]; }), T = still ? 2 : now / 1000, e = grow * grow * (3 - 2 * grow), al = show * Math.min(a.a, b.a) * (mix ? 1 : 0.72);
          // sei filamenti che respirano piano, legati ai due capi
          const at = (j, u) => { const f = u * M, i = Math.min(M - 1, f | 0), q = f - i, s = Math.sin(Math.PI * u) * amp * Math.sin(u * (3.2 + j * 0.7) + T * (0.5 + j * 0.07) + j * 1.9) * (j ? 1 : 0.25), n = Q[i]; return [P[i][0] + (P[i + 1][0] - P[i][0]) * q + n[0] * s, P[i][1] + (P[i + 1][1] - P[i][1]) * q + n[1] * s]; }, G = g.createLinearGradient(a.s[0], a.s[1], b.s[0] + 0.01, b.s[1]); G.addColorStop(0, `rgb(${a.c})`); G.addColorStop(1, `rgb(${b.c})`); g.strokeStyle = G;
          for (let j = 0; j < 6; j++) { g.globalAlpha = al * (j ? 0.42 : 0.9); g.lineWidth = j ? 1.1 : 1.9; g.beginPath(); for (let i = 0; i <= M; i++) { const u = i / M * e, p = at(j, u); i ? g.lineTo(...p) : g.moveTo(...p); } g.stroke(); }
          // gli impulsi: uno ogni due battiti, uno a battito quando si sentono tutti e due
          if (!still && grow === 1) { const hit = run < was - 0.5; if (hit) beats++; if ((hit && beats % (mix ? 1 : 2) === 0 && FIRE.length < 4) || now - due > 2200) { FIRE.push({ t: now, j: (Math.random() * 6) | 0 }); due = now; A.shots = (A.shots || 0) + 1; } }
          for (let i = FIRE.length - 1; i >= 0; i--) { const f = FIRE[i], x = (now - f.t) / (mix ? 850 : 1150); if (x >= 1) { FIRE.splice(i, 1); flare = 1; continue; } const u = x * x * (3 - 2 * x), c = u < 0.5 ? a.c : b.c, fade = Math.min(1, x * 8, (1 - x) * 8 + 0.3); let p = at(f.j, u); for (let q = 1; q <= 7; q++) { const z = at(f.j, Math.max(0, u - q * 0.022)); g.globalAlpha = show * fade * (1 - q / 8); g.strokeStyle = `rgb(${c.map((v) => (v + 255) >> 1)})`; g.lineWidth = 2.4 - q * 0.22; g.beginPath(); g.moveTo(...p); g.lineTo(...z); g.stroke(); p = z; } p = at(f.j, u); glow(c, p[0], p[1], 17, 0.85 * fade * show); glow(me.WH, p[0], p[1], 5, fade * show); }
        }
      } else FIRE.length = 0;
      was = run; flare = Math.max(0, flare - dt / 520);
      for (const n of L) { const [x, y, z] = n.s; if (z > 8 || x < -60 || y < -60 || x > w + 60 || y > h + 60) continue; const q = n.hot ? beat : 0, f = n === b ? flare : 0, v = n.a * show * (n.hot ? 1 : 0.72), R = n.R; const r = R * (3.3 + 0.5 * q + 0.7 * f), e = v * (0.8 + 0.2 * q + 0.2 * f); glow(n.c, x, y, r, e); glow(n.c, x, y, r * 0.55, e); glow(me.WH, x, y, R * 0.95, v); if (n.hot) glow(me.WH, x, y, R * 0.6, v); g.globalAlpha = v * 0.85; g.strokeStyle = `rgb(${n.c.map((c) => (c + 255) >> 1)})`; g.lineWidth = 1.3; g.beginPath(); g.arc(x, y, R * (0.92 + 0.1 * f), 0, 6.3); g.stroke(); if (n.hot && !still) { g.globalAlpha = v * 0.5 * (1 - run) * +(run < 1); g.beginPath(); g.arc(x, y, R * (1 + 0.75 * clamp(run, 0, 1)), 0, 6.3); g.stroke(); } }
      g.globalAlpha = 1; tags(L);
    };
    // circa 30 disegni al secondo con la musica in onda, due letture al secondo quando non c'è niente. Con la finestra nascosta si ferma
    const safe = (now) => { A.paints = (A.paints || 0) + 1; try { draw(now); } catch (e) { if (!A.bad) { A.bad = e.message; console.warn('In onda:', e); } } }, loop = () => { clearTimeout(tm); if (dead) return; const busy = A.on || N.size; tm = setTimeout(() => { raf = requestAnimationFrame((now) => { if (dead) return; if (now - last > 24) safe(now); loop(); }); }, busy && !Soul.still ? 20 : 400); };
    // chiamata dalla vista 3D quando ha disegnato: i punti si sono mossi, il filo li segue nello stesso fotogramma
    A.sync = () => { if (!dead && (N.size || A.on)) safe(performance.now()); }; A.poke = () => { read = 0; }; A.nodes = N; A.close = () => { dead = true; clearTimeout(tm); cancelAnimationFrame(raf); cv.remove(); for (const n of N.values()) n.e.remove(); N.clear(); }; A.cv = cv; safe(performance.now()); loop(); return A;
  },
};
