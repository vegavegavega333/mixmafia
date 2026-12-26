// ======================= I tuoi mix =======================
// Un mix fatto a mano che riesce bene si può ricordare: quali due brani, in che punto del primo parte il secondo e quando si apre il suo volume.
// La volta dopo l'app lo segnala appena il primo è in onda, prepara il secondo nel punto giusto e, se vuoi, lo fa partire da sola sulla battuta.
// I volumi, gli EQ e gli effetti restano al DJ: qui non si muove nessun comando.
//
// Con Automix, "Mixa ora" e back to back sta fermo: lì il passaggio lo decide qualcun altro.
// Un mix: { a, b: chiavi dei brani, ta, tb: titoli, pa, pb: secondi di A e di B alla partenza di B, ia: secondi di A quando B si comincia a sentire,
//           beats: quanti beat di A hanno suonato insieme, sync: a tempo, k: secondi di A per ogni secondo di B, n: quante volte, at }
const Pairs = {
  ALONE: 10000, HEARD: 8000, GONE: 1500, LEAD: 32, SHOW: 20000, SKIPS: 3,
  list: [], last: null, skip: 0, all: false, arm: null, run: null, no: null, on: { A: 0, B: 0 }, c: null,

  // ---------- memoria ----------
  load() { return (this.ready = this.read()); },
  async read() { try { this.list = this.merge(this.valid(await DB.get('meta', '__pairs')), this.list); } catch (e) { } this.rev(); },
  async save() { this.rev(); await this.ready; DB.put('meta', '__pairs', this.list); },
  // dati letti dal disco o da un backup: solo mix interi, con numeri veri
  valid(L) {
    const s = (x) => typeof x === 'string' && x.length > 0, n = (x) => typeof x === 'number' && isFinite(x) && x >= 0;
    return (Array.isArray(L) ? L : []).filter((m) => m && s(m.a) && s(m.b) && n(m.pa) && n(m.pb)).map((m) => ({ a: m.a, b: m.b, ta: String(m.ta || parseName(m.a.split('|')[0]).title), tb: String(m.tb || parseName(m.b.split('|')[0]).title), pa: m.pa, pb: m.pb, ia: n(m.ia) ? Math.max(m.ia, m.pa) : m.pa, beats: n(m.beats) ? m.beats : 0, sync: m.sync === true, k: n(m.k) && m.k > 0 ? m.k : 1, n: n(m.n) && m.n >= 1 ? Math.round(m.n) : 1, at: n(m.at) ? m.at : 0 }));
  },
  // una coppia una volta sola, in quel verso: vale il mix fatto per ultimo
  merge(x, y) { const M = new Map(); for (const m of [...x, ...y]) { const k = Votes.id(m.a) + '\n' + Votes.id(m.b), o = M.get(k); if (!o || o.at <= m.at) M.set(k, m); } return [...M.values()]; },
  // qualcosa è cambiato: elenco, libreria e segni sulle onde si rifanno
  rev() { this._r = (this._r || 0) + 1; this.set = new Map(); for (const m of this.list) { const k = Votes.id(m.a); if (!this.set.has(k)) this.set.set(k, new Map()); this.set.get(k).set(Votes.id(m.b), m); } this.box(); this.lit(true); },
  vid(t) { return t._vid || (t._vid = Votes.id(t.key)); },
  has(a, b) { const s = a && b && this.set && this.set.get(this.vid(a)); return !!s && s.has(this.vid(b)); },
  get(a, b) { return this.has(a, b) ? this.set.get(this.vid(a)).get(this.vid(b)) : null; },
  of(t) { const k = this.vid(t); return this.list.filter((m) => Votes.id(m.a) === k).sort((x, y) => y.n - x.n || y.at - x.at); },
  // stesso mix: i due brani scorrono allineati nello stesso modo, anche se il secondo è partito qualche battuta prima o dopo
  same(x, y) { return x.sync === y.sync && Math.abs(x.pb - y.pb) < 40 && Math.abs(x.pa - y.pa - (x.pb - y.pb) * (y.k || 1)) < 0.4; },
  keep(m) {
    this.list = this.list.filter((x) => Votes.id(x.a) !== Votes.id(m.a) || Votes.id(x.b) !== Votes.id(m.b)); this.list.push(m);
    if (this.last === m) this.last = null; this.save(); if (lib.view === 'A' || lib.view === 'B') renderLibrary(true);
  },
  drop(m) { this.list = this.list.filter((x) => x !== m); if (this.arm && this.arm.m === m) this.arm = null; if (this.run && this.run.m === m) this.run = null; this.save(); if (lib.view === 'A' || lib.view === 'B') renderLibrary(true); },

  // ---------- ascolto: riconosce un mix fatto a mano ----------
  get off() { return !ctx || Hold.on || Automix.on || !!Automix.trans || Jam.on || !PLAN.has('mashup'); },
  listen(now) {
    const { A, B } = decks, hear = { A: SetHistory.audible(A) && !!A.a, B: SetHistory.audible(B) && !!B.a };
    for (const d of [A, B]) {
      if (d._pT !== d.track) { d._pT = d.track; this.on[d.id] = 0; if (this.c && !(this.c.gone && this.c.O === d)) this.c = null; }
      this.follow(d);
    }
    const c = this.c;
    if (!c) {
      for (const I of [B, A]) {
        const O = I.other; if (!hear[I.id] || this.on[I.id] || !this.on[O.id] || now - this.on[O.id] < this.ALONE || !O.track || O.track === I.track) continue;
        this.c = { O, I, t0: now, th: now, tO: O.track, tI: I.track, pf: I._pF, ia: O.pos, ib: I.pos, line: null, gone: 0 }; this.measure(this.c); break;
      }
    } else {
      const { O, I } = c, back = O.track === c.tO && hear[O.id];
      // il secondo è stato rimesso da un altro punto mentre già si sentiva: vale l'ultima partenza
      if (!c.gone) { if (I._pF && I._pF !== c.pf) { c.pf = I._pF; c.ib = I._pF.from; c.ia = O.pos; c.th = now; c.sy = 0; } this.measure(c); }
      if (!back && !c.gone) { c.gone = now; c.m = this.make(c, now); } else if (back && c.gone) c.gone = 0;
      // il secondo è uscito prima di restare solo: era una prova
      if (!hear[I.id]) { c.out = c.out || now; if (now - c.out > this.GONE) this.c = null; } else c.out = 0;
      if (this.c && c.gone && now - c.gone > this.GONE && now - c.t0 > this.HEARD) { this.c = null; if (c.m) this.offer(c.m, O, I); }
    }
    for (const d of [A, B]) if (!hear[d.id]) { if (this.on[d.id] && now - (d._pQ || (d._pQ = now)) > this.GONE) this.on[d.id] = 0; } else { d._pQ = 0; if (!this.on[d.id]) this.on[d.id] = now; }
  },
  // da dove è partito un deck: cambia con play e con i salti, non con SYNC o con una spinta
  follow(d) {
    const f = d._pF, s = d.segs[0], now = ctx.currentTime; // orologio audio: se il suono s'inceppa non sembra un salto
    if (!d.playing) { d._pF = null; return; }
    const p = d.pos, bl = d.a ? d.a.beatLen : 0.5;
    if (!f || Math.abs(p - (f.p + (now - f.t) * d.rate)) > bl * 0.6) d._pF = { from: !d.loop && s.pos <= p && p - s.pos < 2 ? s.pos : p, t: now, p }; else { f.t = now; f.p = p; }
  },
  // mano sul disco, stop vinile, roll e simili: la posizione non dice dove va il brano
  odd(d) { return !!(d.loop || d.scr || d._brk || d._roll || d._slice || d._cen); },
  // i due brani nello stesso istante, in beat. In loop o con un effetto che sposta il brano non si misura: resta l'ultima volta buona
  measure(c) {
    const { O, I } = c; if (!O.playing || !I.playing || this.odd(O) || this.odd(I) || !O.a || !I.a) return;
    const t = ctx.currentTime, pO = O.posAt(t), pI = I.posAt(t), q = bestTempoRatio(O.a.bpm, I.a.bpm).mult;
    const sync = Math.abs(O.effBpm() / (I.effBpm() * q) - 1) < 0.006;
    // a tempo per almeno 4 secondi, poi il DJ lascia andare uno dei due mentre l'altro sfuma: resta un mix a tempo
    if (sync) c.sy = (c.sy || 0) + 1; else if (c.sy >= 40) return;
    c.line = { a: O.beatOf(pO), b: I.beatOf(pI), q, k: O.rate / I.rate, sync, from: I._pF ? I._pF.from : pI, ib: c.ib, th: c.th };
  },
  make(c, now) {
    const { O, I, line: l } = c; if (!O.a || !I.a || O.track !== c.tO || I.track !== c.tI) return null;
    let pa = c.ia, pb = c.ib, ia = pa; const sync = !!(l && l.sync);
    if (l) {
      const heard = I.beatOf(l.ib), A = (b) => O.posOfBeat(l.a + (b - l.b) * l.q); ia = A(heard);
      if (sync) {
        // partenza sul beat; se girava muto da tanto si accorcia l'attesa a pezzi di frase, così l'allineamento non cambia
        let n = Math.ceil(I.beatOf(l.from) - 0.25); while (heard - n > this.LEAD) n += 16; while (I.posOfBeat(n) < 0) n++;
        const st = l.q < 1 ? 2 : 1, at = () => O.posOfBeat(Math.round((l.a + (n - l.b) * l.q) * st) / st); while (at() < 0 && n < l.b) n += 4; // dopo un loop la linea può cominciare prima del brano
        pb = I.posOfBeat(n); pa = at();
      }
      // taglio o tempi diversi: se è partito in quel momento conta da dove è partito, e il primo si aggancia al beat più vicino
      else if (l.from <= l.ib && l.ib - l.from < I.a.beatLen) { pb = l.from; pa = ia = O.posOfBeat(Math.round(O.beatOf(ia - (l.ib - l.from) * O.rate / I.rate))); }
      else pa = ia;
    }
    if (!(pb >= 0) || !(pa >= 0) || pa > O.a.duration - 1) return null;
    const r = (x) => +x.toFixed(3), beats = (now - (l ? l.th : c.th)) / 1000 * O.effBpm() / 60;
    return { a: O.track.key, b: I.track.key, ta: O.track.title, tb: I.track.title, pa: r(pa), pb: r(pb), ia: r(Math.max(pa, ia)), beats: Math.max(0, Math.round(beats)), sync, k: +(l ? l.k : O.rate / I.rate).toFixed(5), n: 1, at: Date.now() };
  },
  // rifatto uguale: si conta e basta. Nuovo, o fatto in un altro punto: si chiede
  offer(m, O, I) {
    const o = this.list.find((x) => Votes.id(x.a) === Votes.id(m.a) && Votes.id(x.b) === Votes.id(m.b)); if (this.run) this.run = null;
    if (o && this.same(o, m)) { o.n++; o.at = m.at; this.save(); return; }
    if (o) { m.n = o.n + 1; m.old = 1; }
    // lasciata cadere tre volte di fila: per questa serata non chiede più, l'ultimo mix resta nella scheda Brano
    if (this.last) this.skip++;
    const quiet = this.skip >= this.SKIPS; if (quiet && !this.told) { this.told = true; toast('Non te lo chiedo più: se un mix ti piace lo ricordi dalla scheda Brano', 4000); }
    this.last = m; this.dir = [O, I]; this.until = quiet ? 0 : performance.now() + this.SHOW; this.box();
  },
  yes(m) { const again = m.old; delete m.old; this.keep(m); this.until = this.skip = 0; this.told = false; toast(again ? 'Aggiornato: vale il punto di adesso' : `Ricordato: quando suoni "${m.ta}" te lo ripropongo`, 3200); },

  // ---------- rifarlo ----------
  // il mix ricordato tra i due brani che ci sono adesso sui deck: chi suona e chi aspetta
  now() {
    for (const O of [decks.A, decks.B]) { const I = O.other; if (O.playing && O.a && I.track && I.a && I.buffer && !I.playing && !I.loading && SetHistory.audible(O)) { const m = this.get(O.track, I.track); if (m) return { m, O, I }; } }
    return null;
  },
  air() { const { A, B } = decks, h = (d) => d.playing && d.track && SetHistory.audible(d); return h(A) && h(B) ? null : h(A) ? A : h(B) ? B : null; },
  bpmSync(O, I) { const r = bestTempoRatio(O.effBpm(), I.a.bpm).r; if (Math.abs(r - 1) > I.range) { I.range = Math.abs(r - 1) > 0.16 ? 0.5 : 0.16; I.el.querySelector('.range').value = String(I.range); } I.rateNow = r; I.setRate(r); I.syncOn = true; },
  // dove si chiude il primo: con un loop in uscita può aver suonato più beat di quanti ne restano nel brano
  end(m, O) { return Math.min(m.ia + m.beats * O.a.beatLen, O.a.duration); },
  // il prossimo momento buono: il punto ricordato oppure, se è già passato, una battuta più avanti sulla stessa linea
  at(m, O, I) {
    const p = O.pos, bl = O.a.beatLen; if (p < m.pa - 0.02) return { a: m.pa, b: m.pb };
    if (!m.sync) return null;
    const n = Math.ceil((p - m.pa + bl * 0.5) / (bl * 4)) * 4, end = Math.min(m.ia + Math.max(16, m.beats - 16) * bl, O.a.duration - 16 * bl); if (m.pa + n * bl > end) return null;
    return { a: m.pa + n * bl, b: m.pb + n / bestTempoRatio(O.a.bpm, I.a.bpm).mult * I.a.beatLen, late: true };
  },
  go(m, O, I) {
    if (!this.at(m, O, I)) { toast('Il punto di questo mix è già passato'); return; }
    I.loop = null; if (m.sync) this.bpmSync(O, I); else { I.syncOn = false; I.rateNow = 1; I.setRate(1); }
    I.pausedPos = I.cue = m.pb; this.arm = { m, O, I, tO: O.track, tI: I.track }; this.run = null; updateDeckUI(I); this.hud(); if (Phone.on) Phone.go('mix'); // sul telefono il riquadro sta sulle onde dei deck
  },
  // ogni decimo di secondo. La partenza si prenota sull'orologio audio poco prima, così cade sul beat anche se la pagina è occupata
  fire() {
    const r = this.arm; if (!r) return; const { m, O, I } = r;
    if (O.track !== r.tO || I.track !== r.tI || I.playing || !O.a || !I.a) { this.arm = null; return; }
    if (I.scr || Math.abs(I.pausedPos - m.pb) > 0.1) { this.arm = null; this.no = O.loadToken + ':' + I.loadToken; toast(`Hai spostato ${I.id}: parte quando vuoi tu`); return; }
    if (!O.playing || O.scr || O._brk || O._roll || O._slice || O._cen) return;
    const x = this.at(m, O, I); if (!x) { this.arm = null; toast('Il punto di questo mix è già passato'); return; }
    if (O.loop && x.a > O.loop.end) return; // resta nel loop finché il DJ non esce
    const w = (x.a - O.pos) / O.rate; if (w > (document.hidden ? 1.4 : 0.3)) return;
    if (w < 0.03) return; // troppo tardi per prenotare: al giro dopo si prende la battuta seguente
    if (m.sync) this.bpmSync(O, I); I.play(ctx.currentTime + w, x.b); this.arm = null; this.run = { m, O, I, tO: r.tO, tI: r.tI };
  },
  // dal pannello: con la musica in onda prepara il secondo sull'altro deck, a musica ferma prova il passaggio da poco prima
  async redo(m) {
    const f = finder(), a = f(m.a), b = f(m.b); if (!a || !b) { toast('Uno dei due brani non è in libreria: collega la chiavetta o aggiungilo'); return; }
    resumeAudio(); if (Jam.on) { toast('In back to back i tuoi mix non partono da soli'); return; }
    const air = this.air();
    if (air && air.track === a) {
      if (Automix.trans) { toast('Aspetta la fine dello switch'); return; }
      const I = air.other, auto = Automix.on; this.no = null;
      if (I.track !== b || !I.buffer || I.playing) { if (await I.load(b) !== true) return; }
      if (auto) { toast('È il prossimo. Con l\'Automix acceso il passaggio lo sceglie lui'); return; }
      if (I.a && air.playing && air.track === a) this.go(m, air, I); return;
    }
    if ((Guard.onAir(decks.A) || Guard.onAir(decks.B)) && !Guard.ask('mix' + m.a + m.b, 'C\'è musica in onda: clicca di nuovo per fermarla e provare questo mix')) return;
    if (Automix.on) Automix.stop(); const { A, B } = decks; A.stop(); B.stop();
    if (await A.load(a, { force: true }) !== true || await B.load(b, { force: true }) !== true || !A.a || !B.a) return;
    A.rateNow = 1; A.setRate(1); A.syncOn = false; this.no = null; A.play(undefined, Math.max(0, m.pa - 16 * A.a.beatLen)); this.go(m, A, B);
  },

  // ---------- riquadro sulle onde ----------
  hud() {
    const el = this.el; if (!el) return; let s = null;
    const now = performance.now(), beats = (O, p) => (p - O.pos) / O.a.beatLen;
    const left = (O, p) => { const b = beats(O, p); return b <= 64 ? `tra ${Math.max(1, Math.ceil(b))} beat` : `tra ${fmtDur((p - O.pos) / O.rate)}`; };
    if (!this.off) {
      const r = this.run; if (r && (O_(r) || r.O.pos > r.m.ia + (r.m.beats + 2) * r.O.a.beatLen)) this.run = null;
      if (this.arm) { const { m, O, I } = this.arm, x = this.at(m, O, I); if (x) s = { k: 'arm', O, I, name: `Parte ${I.id}`, ph: O.loop && x.a > O.loop.end ? 'quando esci dal loop' : O.playing ? left(O, x.a) : 'quando riparte ' + O.id, go: '', bar: clamp(1 - beats(O, x.a) / 64, 0, 1) }; }
      else if (this.run) { const { m, O, I } = this.run, e = this.end(m, O), inn = O.pos < m.ia - 0.1; s = { k: 'run', O, I, name: inn ? `Apri ${I.id}` : `Chiudi ${O.id}`, ph: inn || O.pos < e ? left(O, inn ? m.ia : e) : 'adesso', go: '', bar: inn ? clamp(1 - beats(O, m.ia) / 32, 0, 1) : clamp((O.pos - m.ia) / Math.max(1, e - m.ia), 0, 1) }; }
      else {
        const q = this.now(), x = q && this.at(q.m, q.O, q.I), key = q && q.O.loadToken + ':' + q.I.loadToken;
        if (x && this.no !== key) s = { k: 'ready', key, m: q.m, O: q.O, I: q.I, name: 'Il tuo mix', ph: x.late ? 'dalla prossima battuta' : left(q.O, x.a), go: 'Rifallo' };
        else if (this.last && now < this.until) { const m = this.last; s = { k: 'ask', m, O: this.dir[0], I: this.dir[1], name: m.old ? 'Stesso mix, altro punto' : 'Ti è riuscito?', ph: '', go: m.old ? 'Aggiorna' : 'Ricorda' }; }
      }
    }
    this.s = s; if (!s) { if (!el.hidden) el.hidden = true; return; }
    const q = this.q, T = (e, v) => { if (e._v !== v) { e._v = v; e.textContent = v; } }, kind = s.k + (s.O ? s.O.id : '') + (s.key || '');
    if (el._k !== kind || el.hidden) {
      const { O, I } = s; el._k = kind; el.hidden = true; void el.offsetWidth; el.hidden = false; el.className = 'mixhud pairhud ' + s.k;
      el.style.setProperty('--from', deckVar(O.id)); el.style.setProperty('--to', deckVar(I.id)); T(q.dir, `${O.id} → ${I.id}`); q.go.hidden = !s.go; q.bar.parentNode.hidden = !(s.k === 'arm' || s.k === 'run');
      const no = { ask: 'Non ricordarlo', ready: 'Non adesso', arm: 'Annulla la partenza', run: 'Nascondi' }[s.k]; q.no.title = no; q.no.setAttribute('aria-label', no);
    }
    T(q.name, s.name); T(q.ph, s.ph); if (s.go) T(q.go, s.go); const tt = s.k === 'ask' ? `Da "${s.m.ta}" a "${s.m.tb}"` : ''; if (el.title !== tt) el.title = tt;
    if (s.bar != null) q.bar.style.transform = `scaleX(${s.bar.toFixed(3)})`;
    function O_(r) { return r.O.track !== r.tO || r.I.track !== r.tI || !r.O.playing || !r.I.playing; }
  },
  click(e) {
    const s = this.s, b = e.target.closest('button'); if (!s || !b) return;
    if (b === this.q.go) { if (s.k === 'ask') this.yes(s.m); else if (s.k === 'ready') this.go(s.m, s.O, s.I); }
    else if (s.k === 'ask') this.until = 0; else if (s.k === 'ready') this.no = s.key; else if (s.k === 'arm') { this.no = s.O.loadToken + ':' + s.I.loadToken; this.arm = null; } else this.run = null;
    this.hud();
  },
  // segni sulle onde del brano che esce: dove parte l'altro e dove si apre
  marks(d) {
    if (!this.list.length || this.off) return null; const r = this.arm || this.run || this.now(); if (!r || r.O !== d || (!this.arm && !this.run && this.no === r.O.loadToken + ':' + r.I.loadToken)) return null;
    const m = r.m, L = [[m.pa, `Parte ${r.I.id}`]]; if (m.ia - m.pa > d.a.beatLen * 3) L.push([m.ia, `Apri ${r.I.id}`]); return { L, end: this.end(m, d), from: m.ia, id: r.I.id };
  },
  key(d) { const k = this.marks(d); return k ? k.L.join() + k.end : ''; },
  draw(d, g, W, H, t0, pps) {
    const k = this.marks(d); if (!k) return; const u = devicePixelRatio, col = WAVE_PAL[k.id][1], x0 = (k.from - t0) * pps, x1 = (k.end - t0) * pps;
    if (x1 > 0 && x0 < W) { g.globalAlpha = 0.9; g.fillStyle = col; g.fillRect(x0, H - 3 * u, x1 - x0, 3 * u); g.globalAlpha = 1; }
    g.font = `700 ${12.5 * u}px ${WAVE_FONT}`;
    for (const [p, s] of k.L) { const x = (p - t0) * pps; if (x < -200 || x > W + 10) continue; const w = g.measureText(s).width + 10 * u; g.fillStyle = col; g.fillRect(x - u, 0, 2 * u, H); g.fillRect(x, H - 21 * u, w, 18 * u); g.fillStyle = '#0b0b0f'; g.fillText(s, x + 5 * u, H - 7.5 * u); }
  },
  over(d, g, W, H, dur) { const k = this.marks(d); if (!k) return; g.fillStyle = WAVE_PAL[k.id][1]; g.fillRect(k.L[0][0] / dur * W - devicePixelRatio, 0, 2 * devicePixelRatio, H); },

  // ---------- elenco nella scheda Brano ----------
  say(m) { const b = Math.round(m.beats / 4); return `da ${fmtDur(m.pa)}` + (b < 1 ? ' · taglio' : b === 1 ? ' · 1 battuta' : ` · ${b} battute`) + (m.n > 1 ? ` · ${m.n} volte` : ''); },
  box() {
    const el = this.bx; if (!el || $('#tab-mashup').hidden) return;
    const t = Mashup.shown, show = PLAN.has('mashup'); if (this._t !== t) { this._t = t; this.all = false; }
    const f = finder(), mine = t ? this.of(t) : [], rows = this.all ? this.list.slice().sort((x, y) => y.at - x.at) : mine, l = this.last, X = 'M7 7l10 10M17 7L7 17';
    this.rows = rows;
    const h = !show || (!this.list.length && !l) ? '' : `<div class="pr-h"><b>I tuoi mix</b>${this.list.length > mine.length || this.all ? `<button data-pr="all" aria-pressed="${this.all}">${this.all ? (t ? 'Solo questo brano' : '') : `Tutti <small>${this.list.length}</small>`}</button>` : ''}</div>`
      + (l ? `<div class="pr-last"><span title="Da ${escapeHtml(l.ta)} a ${escapeHtml(l.tb)}">L'ultimo: <b>${escapeHtml(l.ta)}</b> → <b>${escapeHtml(l.tb)}</b></span><button data-pr="yes">${l.old ? 'Aggiorna' : 'Ricorda'}</button></div>` : '')
      + rows.map((m, i) => { const b = f(m.b), a = f(m.a), miss = !b || !a; return `<div class="sug pr-r${miss ? ' miss' : ''}" data-i="${i}"${b ? ` data-cov="${b.id}" draggable="true"` : ''} title="Da ${escapeHtml(m.ta)} a ${escapeHtml(m.tb)}">${b ? covHtml(b) : covHtml({})}<div class="t"><b>${escapeHtml(m.tb)}</b><span class="mdata">${miss ? 'Manca in libreria' : (this.all ? 'dopo ' + escapeHtml(m.ta) : this.say(m))}</span></div>${b && b.a ? keyChip(b.a.key.camelotNum, b.a.key.camelotLetter) : ''}<span class="qbs"><button class="qb" data-pr="go"${miss ? ' disabled' : ''} title="Rifallo: prepara il brano e lo fa partire nel punto giusto" aria-label="Rifallo">${AutomixUI.svg('M8 5.5v13l10-6.5z')}</button><button class="qb" data-pr="rm" title="Dimentica questo mix" aria-label="Dimentica questo mix">${AutomixUI.svg(X)}</button></span></div>`; }).join('')
      + (!rows.length && this.list.length && t ? '<p class="hint">Nessuno da questo brano.</p>' : '');
    if (this._h !== h) { this._h = h; el.innerHTML = h; AutomixUI.covers(el); }
  },
  pick(e) {
    const b = e.target.closest('[data-pr]'); if (!b) return; const k = b.dataset.pr, d = b.closest('[data-i]'), m = d && this.rows[+d.dataset.i];
    if (k === 'all') { this.all = !this.all; this.box(); } else if (k === 'yes') { if (this.last) this.yes(this.last); } else if (k === 'go') this.redo(m);
    else if (k === 'rm') { if (b.dataset.sure) return this.drop(m); b.dataset.sure = 1; b.textContent = 'Dimentica'; setTimeout(() => { if (b.isConnected) this._h = null, this.box(); }, 2600); }
  },
  // in libreria e sulla scheda si accende un segno quando il brano in onda ha mix ricordati
  lit(force) {
    const d = decks.A && this.air(), t = d ? d.track : this._lit && ctx && (decks.A.playing || decks.B.playing) ? this._lit : null; if (t === this._lit && !force) return; this._lit = t;
    const s = t && this.set && this.set.get(this.vid(t)); this.mates = s || null; const b = $('.tabs [data-tab="mashup"]'); if (b) b.classList.toggle('dot', !!s); renderLibraryMarks();
  },
  mate(t) { return !!this.mates && !!t && this.mates.has(this.vid(t)); },

  tick() {
    const now = performance.now();
    if (this.off) { this.c = this.arm = this.run = null; this.on.A = this.on.B = 0; } else { this.listen(now); this.fire(); }
    if (this.last && !this.off && this.el && this.el.matches(':hover') && this.s && this.s.k === 'ask') this.until = Math.max(this.until, now + 1500);
    if (!document.hidden) { this.hud(); this.lit(); }
  },
  init() {
    const el = this.el = document.createElement('div'); el.className = 'mixhud pairhud'; el.hidden = true; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'I tuoi mix');
    el.innerHTML = `<span class="mh-dir"></span><span class="mh-name"></span><span class="mh-phase"></span><i class="mh-bar"><b></b></i><button class="pr-go" hidden></button><button class="pr-no">${AutomixUI.svg('M7 7l10 10M17 7L7 17')}</button>`;
    $('#mixHud').after(el); const q = (s) => el.querySelector(s); this.q = { dir: q('.mh-dir'), name: q('.mh-name'), ph: q('.mh-phase'), bar: q('.mh-bar b'), go: q('.pr-go'), no: q('.pr-no') }; el.onclick = (e) => this.click(e);
    const bx = this.bx = document.createElement('div'); bx.id = 'pairBox'; $('#mashHead').after(bx); bx.onclick = (e) => this.pick(e);
    const render = Mashup.render; Mashup.render = function () { render.call(this); Pairs.box(); };
    this.load(); setInterval(() => { try { this.tick(); } catch (e) { if (this._e !== e.message) { this._e = e.message; console.error('I tuoi mix:', e); } } }, 100);
  }
};
