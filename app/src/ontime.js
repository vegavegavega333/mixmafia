// ======================= All'ora esatta =======================
// Il DJ sceglie un brano e un'ora: "drop alle 00:00" oppure "finisce alle 04:00". L'Automix ci arriva da solo: sceglie quanti brani mettere prima,
// su quale battuta fare lo switch, e negli ultimi minuti sposta di pochissimo il tempo del brano in onda (mai più del 3%) per cadere sul secondo.
//
// Non cambia come suonano gli switch: makePlan decide tutto come sempre, qui si sposta solo il beat d'uscita. Le funzioni dell'Automix sono
// avvolte in fondo al file. Se il DJ fa altro (Mixa ora, brano caricato a mano) vince lui.
const OnTime = {
  K: 'mmOnTime', MIN: 80, MAXR: 0.03, SOON: 90e3,
  list: [], // { key, at (ms), end } in ordine d'ora
  load() { try { const l = JSON.parse(localStorage.getItem(this.K)); if (Array.isArray(l)) this.list = l.filter((x) => x && typeof x.key === 'string' && x.at > Date.now()); } catch (e) { } },
  save() { this.list.sort((a, b) => a.at - b.at); try { localStorage.setItem(this.K, JSON.stringify(this.list)); } catch (e) { } this.render(); },
  track(x) { return x && lib.tracks.find((t) => t.key === x.key); },
  get first() { return this.list.find((x) => this.track(x)); },
  isNext(t) { const x = this.first; return x && t && x.key === t.key ? x : null; },
  ids() { return this.list.map((x) => this.track(x)).filter(Boolean).map((t) => t.id); },

  // ---------- conti ----------
  // quando deve arrivare il drop (secondi dell'orologio audio). "Finisce alle": si torna indietro di quanto dura il brano dal drop in poi
  target(x, a, land) {
    const at = ctx.currentTime + (x.at - Date.now()) / 1000; if (!x.end) return at;
    return at - (gPosOfBeat(a, a.lastSoundBeat) - gPosOfBeat(a, land != null ? land : Automix.dropOf(a)));
  },
  // secondi da adesso al drop del nuovo se il vecchio esce al beat m e va a velocità r: stessi conti di rampOut
  eta(O, u, p, m, r) {
    let t = (O.posOfBeat(m - p.R) - O.pos) / r; for (let k = 1; k <= p.R; k++) t += O.a.beatLen / (r + (p.rO - r) * k / p.R);
    return t + p.L * u;
  },
  // velocità che fa cadere il drop dopo "want" secondi
  rate(O, u, p, m, want) {
    let r = 1; for (let i = 0; i < 6; i++) { const e = this.eta(O, u, p, m, r), s = (O.posOfBeat(m - p.R) - O.pos) / r, w = s + want - e; if (w <= 0.05) return 9; r = s * r / w; } return r;
  },
  // quanto può ancora suonare un brano, dal punto in cui è
  left(O) { return (gPosOfBeat(O.a, O.a.lastSoundBeat) - O.pos) / O.rate; },

  // brano da mettere adesso perché è ora, altrimenti null: ci sta ancora un altro in mezzo
  next(O) {
    const x = this.first, t = this.track(x); if (!t || !O || !O.a || O.track === t || Jam.on) return null;
    if (Automix.broken.has(t.id)) { this.drop(x); toast(`"${t.title}" non si legge: tolto dall'orario`); return null; }
    if (!t.a) { Analyzer.bump(t); return null; }
    const w = this.target(x, t.a) - ctx.currentTime; if (w > this.left(O) * (1 + this.MAXR * 0.7) - 1) return null;
    return w <= (Automix.genreFast(O.a) ? 170 : 260) ? t : null;
  },
  // passaggio appena deciso: si sposta il beat d'uscita. Verso il brano dell'orario per centrare l'ora, verso gli altri per lasciargli il posto
  fit(O, I, p) {
    const x = this.first, T = this.track(x); if (!p || p.mode === 'now' || !T || !T.a || Jam.on || O.remote || I.remote || !O.playing || !O.a || !I.a) return p;
    const a = O.a, u = I.a.beatLen, cur = O.beatOf(O.pos), hit = I.track === T;
    const q = Object.assign({}, p); if (!q.far && hit) q.R = 16; // si parte da una velocità ritoccata: serve sempre la rincorsa
    const room = q.far ? 4 : Math.ceil(q.L * u * q.rO / a.beatLen), from = cur + q.R + 6, to = a.lastSoundBeat - room, want = this.target(x, T.a, hit ? q.land : null) - ctx.currentTime;
    const grid = (k, n) => (((k - a.phraseOffset) % n) + n) % n === 0, start = a.barOffset + Math.ceil((from - a.barOffset) / 4) * 4;
    let best = null, bc = Infinity;
    if (hit) {
      for (let k = start; k <= to; k += 4) {
        const e = Math.abs(this.rate(O, u, q, k, want) - 1), c = e + (grid(k, 16) ? 0 : grid(k, 8) ? 0.004 : 0.01) - ((a.sec || []).some((s) => s.beat === k) ? 0.003 : 0) + (e > this.MAXR ? 1 : 0);
        if (c < bc) { bc = c; best = k; }
      }
      if (best == null) return p;
      q.m = best; q.ot = x; q.where = x.end ? 'per finire in orario' : 'per arrivare in orario'; return q;
    }
    // un altro brano prima: dopo di lui deve restare il tempo giusto, abbastanza per farlo sentire e non più di quanto dura
    if (want > 1200) return p;
    const len = (gPosOfBeat(I.a, I.a.lastSoundBeat) - gPosOfBeat(I.a, p.land)) * (1 + this.MAXR * 0.7) - 1, r = O.rate;
    const ok = (m) => { const rest = want - this.eta(O, u, q, m, r); return rest >= this.MIN * 2 || (rest >= this.MIN && rest <= len); };
    if (ok(p.m)) return p;
    const soft = Math.max(from, (O._amFrom || 0) + 32);
    for (let k = start; k <= to; k += 4) { if (!ok(k)) continue; const c = Math.abs(k - p.m) + (grid(k, 16) ? 0 : grid(k, 8) ? 8 : 24) + (k < soft ? 60 : 0); if (c < bc) { bc = c; best = k; } }
    if (best == null) return p;
    q.m = best; q.where = 'per stare nei tempi'; return q;
  },
  // ogni quarto di secondo: la velocità del brano in onda si corregge di un millesimo alla volta, finché l'arrivo è quello giusto
  steer(O, p) {
    const now = performance.now(), x = p.ot; if (now - (this._t || 0) < 240) return; this._t = now;
    const I = Automix.to; if (!O.playing || O.scr || O._brk || O._roll || O.loop || !I.a) return;
    const u = I.a.beatLen, want = this.target(x, I.a, p.land) - ctx.currentTime, tPrep = O.timeAtPos(O.posOfBeat(p.m - p.R)) - ctx.currentTime;
    this.err = this.eta(O, u, p, p.m, O.rate) - want; // positivo = in ritardo
    // lo scambio di voce aspetterebbe le voci separate, qui l'orario viene prima
    if (tPrep < 3.2 && STEM_STYLES.includes(p.style) && !(Stems.ready(O) && Stems.ready(I))) p.style = 'bassswap';
    if (tPrep < 2.6) return;
    const r = this.rate(O, u, p, p.m, want);
    // il DJ ha messo in pausa o saltato: si sceglie un'altra battuta
    if (Math.abs(r - 1) > this.MAXR + 0.004 && now - (this._re || 0) > 4000) { this._re = now; Automix.replan(); return; }
    const g = clamp(r, 1 - this.MAXR, 1 + this.MAXR), d = clamp(g - O.rate, -0.0012, 0.0012); if (Math.abs(d) > 2e-5) { O.setRate(O.rate + d); this._bent = O; }
  },
  // chi non c'entra più torna piano al suo tempo (TempoHome)
  loose() { const O = this._bent; this._bent = null; this.err = null; if (O && O.playing && !Automix.trans && Math.abs(O.rate - 1) > 0.0005) O._mixed = true; },

  // ---------- aggiungere e togliere ----------
  set(t, at, end) {
    this.list = this.list.filter((x) => x.key !== t.key && Math.abs(x.at - at) > 60e3); this.list.push({ key: t.key, at, end: !!end });
    if (!t.a) Analyzer.bump(t);
    const i = Automix.queue.indexOf(t); if (i >= 0) { Automix.queue.splice(i, 1); SetPath.own([t]); Automix.renderQueue(); SetPath.sync(); }
    this.save(); this.again();
  },
  drop(x) { this.list = this.list.filter((y) => y !== x); this.save(); if (Automix.plan && Automix.plan.ot === x) { this.loose(); Automix.replan(); } },
  // l'orario è cambiato a brano già in onda: il passaggio si rifà, e se è ora il brano pronto torna in testa alla coda
  again() {
    const O = Automix.lead; if (!Automix.on || Automix.oneShot || Automix.trans || !O || !O.a || Jam.on) return;
    const t = this.next(O), I = O.other; if (!t) { this.loose(); if (Automix.plan) Automix.replan(); return; }
    if (I.track !== t && I.track && Automix.plan && !Automix.queue.includes(I.track)) { Automix.queue.unshift(I.track); Automix.renderQueue(); }
    Automix.prepareNext();
  },
  // chiamata a ogni giro dell'Automix e una volta al secondo
  check() {
    const L = Automix.on && !Automix.trans && Automix.lead, now = Date.now(); let ch = false;
    for (const x of this.list.slice()) {
      const t = this.track(x), air = L && t && L.track === t;
      if (air && x.end) { x.air = true; continue; }
      if (air || x.air || (now > x.at + 5000 && !(Automix.trans && Automix.trans.I.track === t))) { this.list = this.list.filter((y) => y !== x); ch = true; }
    }
    if (ch) { this.loose(); this.save(); }
  },
  // ultimo brano della serata: dopo non si carica niente
  closing(O) { const x = O && O.track && this.list.find((y) => y.key === O.track.key); return x && x.end && !this.list.some((y) => y !== x && y.at > x.at) ? x : null; },

  // ---------- riquadro nella scheda Automix ----------
  CLOCK: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  hm(ms) { return SetHistory.hm(ms); },
  init() {
    this.load(); const b = this.el = document.createElement('div'); b.id = 'amTimes'; $('#amState').after(b);
    b.onclick = (e) => { const c = e.target.closest('[data-ot]'); if (!c) return; if (c.dataset.ot === 'new') return this.open(); const x = this.list[+c.closest('[data-i]').dataset.i]; if (c.dataset.ot === 'rm') this.drop(x); else this.open(x); };
    this.render(); setInterval(() => { try { if (this.list.length) { this.check(); this.live(); } } catch (e) { } }, 1000);
  },
  render() {
    if (!this.el) return; const shown = this.list.map((x, i) => [x, i, this.track(x)]).filter((r) => r[2]);
    const h = shown.map(([x, i, t]) => `<div class="ot" data-i="${i}" data-cov="${t.id}"><button class="ot-b" data-ot="ed" title="Cambia"><b class="ot-h">${this.hm(x.at)}</b><span class="ot-t"><b>${escapeHtml(t.title)}</b><span></span></span></button><button class="qb" data-ot="rm" title="Togli l'orario" aria-label="Togli l'orario">${AutomixUI.svg('M7 7l10 10M17 7L7 17')}</button></div>`).join('')
      + `<button class="ot-new" data-ot="new" title="Un brano che droppa, o finisce, a un'ora precisa"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${this.CLOCK}</svg>Brano all'ora esatta</button>`;
    if (this._h !== h) { this._h = h; this.el.innerHTML = h; } this._n = shown.length; this.live();
  },
  // riga grigia: cosa succede e quanto manca
  live() {
    if (!this.el || !this.el.offsetParent) return;
    if (this._n !== this.list.filter((x) => this.track(x)).length) return this.render(); // libreria caricata dopo
    for (const d of this.el.querySelectorAll('.ot')) { const s = d.querySelector('.ot-t span'), t = this.say(this.list[+d.dataset.i]); if (s.textContent !== t) s.textContent = t; }
  },
  say(x) {
    if (!x) return ''; const w = (x.at - Date.now()) / 1000, what = x.end ? 'Finisce' : 'Drop', tr = Automix.trans, p = Automix.plan, t = this.track(x);
    if (x.air) return `Ultimo brano, finisce tra ${fmtDur(w)}`;
    if (tr && tr.I.track === t) return 'Sta entrando';
    const far = w >= 3600 ? `${Math.floor(w / 3600)} h ${Math.floor(w / 60) % 60} min` : w >= 600 ? `${Math.round(w / 60)} min` : fmtDur(Math.max(0, w));
    if (!t.a) return 'In analisi';
    if (Jam.on) return 'In back to back l\'orario aspetta';
    if (!Automix.on || Automix.oneShot) return `${what} tra ${far} · accendi l'Automix`;
    if (p && p.ot === x && this.err != null && Math.abs(this.err) > 1.5 && Math.abs(this.rate(Automix.lead, Automix.to.a.beatLen, p, p.m, this.target(x, t.a, p.land) - ctx.currentTime) - 1) > this.MAXR) return `Arriva ${this.err > 0 ? 'dopo' : 'prima'} di ${Math.round(Math.abs(this.err))} s`;
    return `${what} tra ${far}` + (p && p.ot === x ? ' · in orario' : '');
  },

  // ---------- finestra ----------
  // ora scritta nel campo: se oggi è già passata vale domani
  when(v) { const m = /^(\d\d):(\d\d)$/.exec(v); if (!m) return null; const d = new Date(); d.setHours(+m[1], +m[2], 0, 0); if (d.getTime() < Date.now()) d.setDate(d.getDate() + 1); return d.getTime(); },
  open(x) {
    if (!requirePro('automix')) return; if (Jam.on) { toast('In back to back gli orari non ci sono: decidete in due'); return; }
    if ($('#otWin')) return;
    const p2 = (n) => String(n).padStart(2, '0'), hm = (d) => p2(d.getHours()) + ':' + p2(d.getMinutes()), inn = (m) => hm(new Date(Date.now() + m * 60e3 + 59e3)), back = document.activeElement;
    let t = this.track(x) || (lib.sel && !lib.sel.peer ? lib.sel : null), end = !!(x && x.end);
    const ov = document.createElement('div'); ov.className = 'overlay sm-ov'; ov.id = 'otWin';
    ov.innerHTML = `<form class="sm ot-w" role="dialog" aria-modal="true" aria-label="Brano all'ora esatta">
      <header><h3 class="nw-t">All'ora esatta</h3><button type="button" class="xclose" title="Chiudi" aria-label="Chiudi"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 3.5l5 5M8.5 3.5l-5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button></header>
      <div class="sm-body">
        <section class="ot-pick"><input type="search" placeholder="Cerca il brano" aria-label="Cerca il brano" autocomplete="off" spellcheck="false"><div class="ot-res"></div></section>
        <section class="ot-when"><input type="time" aria-label="Ora" value="${hm(new Date(x ? x.at : new Date().getHours() >= 18 ? new Date().setHours(24, 0, 0, 0) : Date.now() + 30 * 60e3 + 59e3))}"><div class="sm-gen">${[['Mezzanotte', '00:00'], ['Tra 15 min', 15], ['Tra 30 min', 30], ['Tra un\'ora', 60]].map(([l, v]) => `<button type="button" class="sm-g" data-w="${v}">${l}</button>`).join('')}</div></section>
        <div class="sm-row"><span class="sm-k">A quell'ora</span><div class="seg am-seg" role="group" aria-label="A quell'ora"><button type="button" data-e="0">Arriva il drop</button><button type="button" data-e="1">Il brano finisce</button></div></div>
      </div><footer><div class="sm-n"><small role="status"></small></div><button class="primary">${x ? 'Salva' : 'Imposta'}</button></footer></form>`;
    document.body.append(ov);
    const $o = (s) => ov.querySelector(s), q = $o('input[type=search]'), res = $o('.ot-res'), ti = $o('input[type=time]'), go = $o('.primary'), msg = $o('.sm-n small');
    const row = (y, on) => `<button type="button" class="ot-r${on ? ' on' : ''}" data-id="${y.id}" data-cov="${y.id}">${covHtml(y)}<span><b>${escapeHtml(y.title)}</b><small>${escapeHtml(y.artist || y.name)}</small></span>${y.a ? `<em>${trackBpm(y).toFixed(0)}</em>` : ''}</button>`;
    const find = () => {
      const s = q.value.trim().toLowerCase(), L = s ? Usb.pool().filter((y) => (y.title + ' ' + y.artist + ' ' + y.name).toLowerCase().includes(s)).slice(0, 5) : t ? [t] : [];
      res.innerHTML = L.map((y) => row(y, y === t)).join('') || `<p class="hint">${s ? 'Nessun brano trovato' : 'Scrivi il titolo o l\'artista'}</p>`; AutomixUI.covers(res);
    };
    const paint = () => {
      for (const b of ov.querySelectorAll('[data-e]')) { const on = !!+b.dataset.e === end; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
      const at = this.when(ti.value), late = at && at - Date.now() < this.SOON; go.disabled = !t || !at || late;
      const day = at && new Date(at).getDate() !== new Date().getDate() && at - Date.now() > 12 * 3600e3 ? ' di domani' : '';
      msg.textContent = !t ? 'Scegli il brano' : !at ? 'Scrivi l\'ora' : late ? 'Troppo vicino: lascia almeno un minuto e mezzo' : `${end ? 'L\'ultima nota' : 'Il drop'} alle ${ti.value}${day}. Ci arriva l'Automix`;
    };
    const close = () => { ov.classList.add('bye'); ov.removeAttribute('id'); setTimeout(() => ov.remove(), 200); if (back && back.isConnected) back.focus({ preventScroll: true }); };
    q.oninput = find; ti.oninput = paint; $o('.xclose').onclick = close;
    ov.addEventListener('pointerdown', (e) => { if (e.target === ov) close(); });
    ov.addEventListener('click', (e) => {
      const r = e.target.closest('[data-id]'), w = e.target.closest('[data-w]'), m = e.target.closest('[data-e]');
      if (r) { t = byId(r.dataset.id); if (t.lazy) prepTrack(t); q.value = ''; find(); paint(); }
      if (w) { ti.value = w.dataset.w.includes(':') ? w.dataset.w : inn(+w.dataset.w); paint(); }
      if (m) { end = !!+m.dataset.e; paint(); }
    });
    ov.addEventListener('keydown', (e) => { // i tasti non devono arrivare ai deck
      e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key === 'Enter' && e.target === q) { e.preventDefault(); const b = res.querySelector('[data-id]'); if (b) b.click(); }
      if (e.key !== 'Tab') return; const f = [...ov.querySelectorAll('button,input')].filter((y) => !y.disabled), i = f.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    });
    $o('form').onsubmit = (e) => { e.preventDefault(); paint(); if (go.disabled) return; if (x) this.list = this.list.filter((y) => y !== x); this.set(t, this.when(ti.value), end); close(); };
    find(); paint(); if (matchMedia('(hover:hover)').matches) (t ? ti : q).focus();
  }
};
// ---------- agganci: le funzioni dell'Automix restano intere, qui passano dall'orario ----------
{
  const o = { makePlan: Automix.makePlan, prepareNext: Automix.prepareNext, tick: Automix.tick, pickNext: Automix.pickNext, free: SetPath.free };
  Automix.makePlan = function (O, I, ...r) { return OnTime.fit(O, I, o.makePlan.call(this, O, I, ...r)); };
  Automix.prepareNext = function (t) {
    const O = this.lead; if (t || !OnTime.list.length || !O || this.oneShot || Jam.on) return o.prepareNext.call(this, t);
    if (OnTime.closing(O)) { this._gen = (this._gen || 0) + 1; this.plan = null; this._wait = this._loading = false; SetPath.next = null; this.status(); return; }
    return o.prepareNext.call(this, OnTime.next(O) || undefined);
  };
  Automix.tick = function () { if (OnTime.list.length && ctx) { OnTime.check(); const p = this.plan; if (this.on && !this.trans && p && p.ot && this.lead) OnTime.steer(this.lead, p); } return o.tick.call(this); };
  // il brano dell'orario non esce prima per conto suo
  Automix.pickNext = function (cur, no, pool) { return o.pickNext.call(this, cur, OnTime.list.length ? new Set([...no, ...OnTime.ids()]) : no, pool); };
  SetPath.free = function (busy, songs) { for (const id of OnTime.ids()) busy.add(id); return o.free.call(this, busy, songs); };
}
