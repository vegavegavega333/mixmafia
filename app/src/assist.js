// ======================= Ausilio al set =======================
// Impostazioni > Set. Una via di mezzo tra mixare tutto a mano e l'Automix: quando entrare, quanto aprire e quali effetti usare lo decide
// il DJ, l'ausilio copre gli errori che si sentono. Fermo con Automix, "Mixa ora", switch a effetto e back to back.
//  - tempo: il deck che entra segue quello in onda, per BPM e per battuta. Con BPM lontani i due si vengono incontro mentre apri il nuovo
//  - bassi: suonano da un deck solo e passano all'altro sulla battuta, quando il nuovo supera il vecchio
//  - volume: il nuovo entra forte come quello in onda
//  - salti (hot cue, ±4, clic sull'onda): si atterra a tempo
//  - effetti ed eco dimenticati accesi si spengono a fine frase; il brano che finisce con l'altro deck pronto resta in loop
// Le manopole e i volumi del DJ non si muovono mai: bassi e volume passano da nodi solo dell'ausilio. SYNC sul deck agganciato lo lascia libero.
const Assist = {
  DUCK: -18, FAR: 0.085, HANDS: 700, KEEP: 32, TAIL: 64,
  L: null, own: null, S: {}, msg: '', until: 0,
  get on() { return !!(Settings.s && Settings.s.assist); },
  get live() { return this.on && !!ctx && !!decks.A && !Hold.on && !Automix.on && !Automix.trans && !Jam.on; },
  st(d) { return this.S[d.id] || (this.S[d.id] = { touch: 0, set: null, free: null, corr: 0, fix: false, tok: d.loadToken }); },
  aud(d) { return !!d.playing && !!d.a && SetMemory.audible(d); },
  // quanto è aperto, dai comandi: il valore dei nodi audio arriva un attimo dopo
  vol(d) { if (!this.aud(d)) return 0; const x = d.id === 'A' ? xfVal : 1 - xfVal; return (mixerState[d.id].fader ?? 0.85) * Math.sqrt(x <= 0.5 ? 1 : Math.max(0, Math.cos((x - 0.5) * Math.PI))); },
  odd(d) { return !!(d.scr || d._brk || d._roll || d._slice || d._cen || d._back || (d.loop && d.loop.beats < 1)); },
  jog(d) { return !!(d._jogBase || d._jogLoop || d._nudgeBase || d.scr); },
  held(d) { return !!(this.jog(d) || d.el.querySelector('.pitchSl').matches(':active')); },
  free(d) { return !!d.track && this.st(d).free === d.track; },
  // keep: l'ha fatto da solo e il DJ deve saperlo. Se il posto è occupato ("Ti è riuscito?") aspetta che si liberi
  say(t, ms = 3500, keep = false) { if (this.keep && !keep && ms < 1000) return; this.msg = t; this.until = performance.now() + ms; this.keep = keep; },

  // ---------- nodi: bassi e volume dell'ausilio, tra il canale e il fader. A riposo sono trasparenti; la cuffia non li sente ----------
  node(d) {
    const s = this.st(d); if (s.low) return s; const c = d.ch;
    s.low = ctx.createBiquadFilter(); s.low.type = 'lowshelf'; s.low.frequency.value = 190; s.low.gain.value = 0; s.g = ctx.createGain(); s.duck = 0; s.lev = 0;
    c.autoGain.disconnect(c.fader); c.autoGain.connect(s.low); s.low.connect(s.g); s.g.connect(c.fader); return s;
  },
  duck(d, db, at, tc = 0.02) {
    const s = this.node(d); if (s.duck === db) return; s.duck = db;
    const p = s.low.gain, now = ctx.currentTime; p.cancelScheduledValues(now); p.setTargetAtTime(db, Math.max(now, at || 0), tc);
  },
  level(d, db, tc = 0.05) { const s = this.node(d); if (Math.abs(s.lev - db) < 0.1) return; s.lev = db; s.g.gain.cancelScheduledValues(ctx.currentTime); s.g.gain.setTargetAtTime(Math.pow(10, db / 20), ctx.currentTime, tc); },
  // spento, o comincia l'Automix: si lascia tutto com'era, senza scalini
  release() {
    this.L = this.own = this.F = this.far = this.key = null; this.until = 0; this.keep = false;
    for (const d of [decks.A, decks.B]) { const s = this.S[d.id]; if (!s) continue; if (s.low) { this.duck(d, 0, 0, 0.05); this.level(d, 0, 0.8); } s.set = null; s.corr = 0; s.fix = false; if (s.kl && !this.odd(d)) this.unlock(d); }
  },

  // ---------- chi è in onda ----------
  lead(now) {
    const { A, B } = decks, L = this.L;
    if (L && this.aud(L)) { this.q = 0; return; }
    const o = L ? L.other : this.aud(A) && this.aud(B) ? (A.playedAt <= B.playedAt ? A : B) : this.aud(A) ? A : B;
    if (this.aud(o)) { if (!L || !L.playing || (this.q && now - this.q > 250)) { if (L) this.st(o).cut = now; this.L = o; this.q = 0; this.own = o; this.at = null; this.far = null; } else if (!this.q) this.q = now; }
    else if (L && !L.playing) {
      this.L = this.own = this.F = this.far = null;
      // silenzio: un deck fermo torna al suo BPM, così se riparte da solo suona giusto
      for (const d of [A, B]) if (!d.playing && d._mixed && this.st(d).set != null) { this.put(d, 1); d._mixed = d.syncOn = false; this.unlock(d); updateDeckUI(d); }
    }
  },

  // ---------- tempo ----------
  put(d, r) { const s = this.st(d); s.set = r; if (Math.abs(d.rateNow - r) < 1e-6) return; d.rateNow = r; d.setRate(r, ctx.currentTime + 0.01); },
  range(d, r) { const x = Math.abs(r - 1); if (x > d.range) { d.range = x > 0.16 ? 0.5 : 0.16; d.el.querySelector('.range').value = String(d.range); } },
  // la mano sul pitch, sul piatto o sui tasti: finché tocca il DJ, e per un attimo dopo, non si corregge niente
  hands(d, now) {
    const s = this.st(d); if (this.held(d)) s.touch = now; else if (s.set != null && Math.abs(d.rateNow - s.set) > 1e-6) { s.touch = now; s.set = d.rateNow; s.mv = true; }
    return now - s.touch < this.HANDS;
  },
  // sul primo conta solo la mano sul piatto: se cambia il pitch, il secondo lo segue subito
  lean(d, now) { const s = this.st(d); if (this.jog(d)) s.touch = now; else if (s.set != null && Math.abs(d.rateNow - s.set) > 1e-6) { s.set = d.rateNow; s.mv = true; this.far = null; } return now - s.touch < this.HANDS; },
  // quanto il secondo è avanti (+) o indietro (-) rispetto al beat del primo, in beat del primo
  phase(L, F, mult) { const t = ctx.currentTime, e = F.beatOf(F.posAt(t)) * mult - L.beatOf(L.posAt(t)); return e - Math.round(e); },
  tempo(now, dt) {
    const L = this.L; if (!L || !L.a) return; const F = L.other, sL = this.st(L), hl = this.lean(L, now);
    if (!F.a || !F.buffer || F.loading || F.track === L.track && !F.playing) { this.F = null; this.home(L, now, dt); return; }
    const sF = this.st(F), hf = this.hands(F, now), pr = Pairs.arm || Pairs.run;
    if (this.free(F) || (pr && !pr.m.sync)) { this.F = null; return; }
    if (!this.aud(F)) { this.far = null; this.home(L, now, dt); }
    const key = L.loadToken + ':' + F.loadToken + ':' + L.id + ':' + L.a.bpm + ':' + F.a.bpm;
    if (this.key !== key) { this.key = key; this.far = null; this.mult = bestTempoRatio(L.a.bpm * L.rateNow, F.a.bpm).mult; }
    this.F = F; const mult = this.mult, hF = F.a.bpm * mult / L.a.bpm; // velocità del primo a cui il secondo suona al suo BPM
    if ([L, F].some((d) => d.playing && d.segs[0].t > ctx.currentTime)) return; // saltato adesso, riparte fra un attimo: misurarlo ora darebbe un errore che non c'è
    if (this.odd(L) || this.odd(F) || hl || hf) { sF.corr = 0; if (hl) this.far = null; return; }
    // BPM lontani: il tempo comune scivola dal primo al secondo seguendo i volumi, così nessuno dei due viene tirato troppo
    const vl = this.vol(L), vf = this.vol(F), both = vl > 0 && vf > 0; let far = this.far;
    if (both && !far && Math.abs(Math.log(hF / L.rateNow)) > this.FAR) far = this.far = { a: L.rateNow, x: 0 };
    if (far) {
      const to = vf / (vl + vf), span = Math.abs(Math.log(hF / far.a)) || 1, v = 0.035 * dt / span; far.x += clamp(to - far.x, -v, v);
      this.put(L, far.a * Math.pow(hF / far.a, far.x)); L._mixed = true; this.range(L, L.rateNow);
      this.lock(L);
    }
    const r = L.rateNow / hF; this.range(F, r);
    // errore di fase: grande e ancora muto si salta sul beat, altrimenti si rientra piano, come una spinta leggera sul piatto
    let c = 0; if (F.playing && L.playing) {
      const e = this.phase(L, F, mult), bps = L.a.bpm * L.rateNow / 60;
      if (Math.abs(e) > 0.06 && !this.aud(F)) { this.put(F, r); const t = ctx.currentTime + 0.03; F.seekRaw(F.posAt(t) - this.phase(L, F, mult) / mult * F.a.beatLen, t); }
      else { if (Math.abs(e) > 0.014) sF.fix = true; else if (Math.abs(e) < 0.004) sF.fix = false; if (sF.fix) c = clamp(-e / (bps * 1.2), -0.035, 0.035); if (Math.abs(e) > 0.06) this.say(`Rimetto a tempo ${F.id}`, 1500); }
    } else sF.fix = false;
    sF.corr = c; this.put(F, r * (1 + c)); if (Math.abs(r - 1) > 0.0005) F._mixed = true;
    if (!F.syncOn) { F.syncOn = true; updateDeckUI(F); } if (L.syncOn && !this.aud(F)) { L.syncOn = false; if (Math.abs(L.rateNow - 1) > 0.0005 && !sL.mv) L._mixed = true; updateDeckUI(L); }
    if (Math.abs(Math.log(r)) > this.FAR && F.playing) this.lock(F); else if (Math.abs(r - 1) < 0.02) this.unlock(F);
  },
  // rimasto solo dopo un taglio tra BPM lontani: al suo BPM in un attimo, non in otto secondi. Le differenze piccole le rende TempoHome
  home(L, now, dt) {
    const s = this.st(L); if (this.held(L) || this.odd(L) || !this.aud(L)) return; const e = 1 - L.rateNow;
    if (L._mixed && s.cut && now - s.cut < 1500 && (Math.abs(e) > 0.06 || s.snap)) { const v = 0.8 * dt; s.snap = Math.abs(e) > v; this.put(L, s.snap ? L.rateNow + clamp(e, -v, v) : 1); if (!s.snap) { L._mixed = L.syncOn = false; updateDeckUI(L); } } else s.snap = false;
    if (Math.abs(1 - L.rateNow) < 0.002) this.unlock(L);
  },
  // tonalità ferma mentre un brano è tirato di molto; il lucchetto scelto dal DJ non si tocca
  lock(d) { const s = this.st(d); if (s.kl || Keylock.on[d.id] || s.klNo === d.loadToken) return; s.kl = true; Keylock.on[d.id] = true; d._klRest = false; Keylock.ui(d); updateDeckUI(d); Keylock.attach(d); },
  unlock(d) { const s = this.st(d); if (!s.kl) return; s.kl = false; Keylock.on[d.id] = false; Keylock.detach(d); Keylock.ui(d); updateDeckUI(d); },

  // ---------- bassi: a ogni movimento di fader e crossfader, e dieci volte al secondo ----------
  cutLow(d) { const m = mixerState[d.id] || {}; return (m.low || 0) < -0.3 || (m.filter || 0) > 0.25; },
  bass() {
    const L = this.L; if (!L) { this.duck(decks.A, 0, 0, 0.004); this.duck(decks.B, 0, 0, 0.004); return; } const F = L.other, now = ctx.currentTime;
    // uno dei due non si sente (o i bassi li ha già tolti il DJ): nessuno copre l'altro
    if (!this.aud(L) || !F.a) { this.at = null; this.duck(F, 0, 0, 0.004); if (this.aud(L)) this.duck(L, 0); return; }
    const vl = this.vol(L), vf = this.vol(F), own = this.own || L;
    const next = own === L ? (vf > vl * 1.04 ? F : L) : (vl > vf * 1.25 || !vf ? L : F);
    if (next !== own) { this.own = next; this.at = !vf || L.loop || this.odd(L) ? 0 : L.timeAtPos(L.posOfBeat(L.a.barOffset + Math.ceil((L.beatOf(L.pos) - L.a.barOffset) / 4 + 0.02) * 4)); if (vf) this.say(`I bassi passano a ${next.id}`, 3000); }
    const at = this.at > now ? this.at : 0, o = this.own || L, q = o.other;
    if (this.cutLow(o) || this.cutLow(q)) { this.duck(o, 0, 0, 0.06); this.duck(q, 0, 0, 0.06); } else { this.duck(o, 0, at, 0.012); this.duck(q, this.DUCK, at, 0.012); }
  },
  move() { if (this.live) { try { this.bass(); } catch (e) { } } },
  // il nuovo si pareggia al primo solo finché non si sente: in onda il volume è del DJ
  loud() { const L = this.L, F = L && L.other; if (!L || !L.a || !F.a || this.aud(F) || !isFinite(L.a.loudDb) || !isFinite(F.a.loudDb)) return; this.level(F, clamp(L.a.loudDb + (this.node(L).lev || 0) - F.a.loudDb, -5, 3)); },

  // ---------- dimenticanze ----------
  idle(now) {
    for (const d of [decks.A, decks.B]) {
      const s = this.st(d), H = Hands.S[d.id]; if (!H) continue;
      const off = () => { H.fx.stop(); Hands.uiDeck(d); s.fx = null; }, dry = () => { d.el.querySelector('.echo').click(); s.ec = null; };
      if (s.tok !== d.loadToken) { // brano nuovo: non eredita gli effetti di quello prima
        s.tok = d.loadToken; if (s.fx && H.fx.on) off(); if (s.ec && d.ch.manualEcho) dry(); s.fx = s.ec = s.eq = s.lp = null; s.mv = s.snap = false; this.unlock(d);
      }
      const T = ctx.currentTime, k = d.a && d.playing ? d.beatOf(d.pos) : null, solo = this.L === d && !this.aud(d.other), fk = H.fx.on ? [H.fx.sel, H.fx.beat, H.fx.amt].join() : null;
      const len = (x) => (T - x.t) * d.rate / d.a.beatLen, old = (x) => solo && k != null && len(x) >= this.KEEP && ((k - d.a.phraseOffset) % 16 + 16) % 16 < 1; // a fine frase
      if (!fk) s.fx = null; else if (!s.fx || s.fx.v !== fk) s.fx = { v: fk, t: T }; else if (!H.t && old(s.fx)) { off(); this.say(`Effetto spento su ${d.id}: era rimasto acceso`, 3500, true); }
      if (!d.ch.manualEcho) s.ec = null; else if (!s.ec) s.ec = { t: T }; else if (old(s.ec)) { dry(); this.say(`Echo spento su ${d.id}: era rimasto acceso`, 3500, true); }
      // le manopole restano al DJ: se una è rimasta giù glielo si dice
      const m = mixerState[d.id] || {}, w = !solo || k == null ? '' : (m.low || 0) < -0.5 ? `I bassi di ${d.id} sono ancora giù` : Math.abs(m.filter || 0) > 0.35 ? `Il filtro di ${d.id} è ancora chiuso` : (m.mid || 0) < -0.5 || (m.hi || 0) < -0.5 ? `Medi o alti di ${d.id} ancora giù` : '';
      if (!w) s.eq = null; else if (!s.eq || s.eq.w !== w) s.eq = { w, t: T }; else if (len(s.eq) > 16 && len(s.eq) < 48) this.say(w, 400);
      this.tail(d, s, k, solo);
    }
  },
  // dove finisce la musica vera: le ultime frasi quasi vuote non contano
  endBeat(d) { const P = d.a.phrases || [], n = Math.floor(d.beatOf(d.buffer.duration)); let e = 0; for (const p of P) if (p.rel >= 0.3) e = Math.max(e, p.beat + 16); return Math.min(e || n, n); },
  tail(d, s, k, solo) {
    const I = d.other;
    if (s.lp) { // tenuto da noi: si lascia quando il nuovo comanda, o dopo un po' (a fine serata il brano deve poter finire)
      if (d.loop !== s.lp.loop) { s.lp = { done: true }; return; } if (s.lp.done) return;
      const n = (ctx.currentTime - s.lp.t) * d.rate / d.a.beatLen; if (n > this.TAIL) { d.exitLoop(); s.lp = { done: true }; } else if (!this.aud(I)) this.say(`Tengo ${d.id} in loop: apri ${I.id}`, 400); return;
    }
    if (!solo || k == null || d.loop || this.odd(d) || this.held(d) || !I.buffer || !I.a || I.track === d.track) return;
    const e = this.endBeat(d), b = d.a.barOffset, from = b + Math.floor((e - 8 - b) / 4) * 4; if (from < 32 || k < from || k > from + 1.5) return;
    d.setLoop(8); if (d.loop) s.lp = { loop: d.loop, t: ctx.currentTime };
  },

  // ---------- riquadro sulle onde: dice cosa sta facendo, così si impara ----------
  hud(now) {
    const el = this.el; if (!el) return; const L = this.L, F = this.F, both = L && F && this.aud(L) && this.aud(F);
    const busy = !Pairs.el.hidden || !$('#mixHud').hidden; if (this.keep) { if (busy) this.until = now + 3500; else if (now >= this.until) this.keep = false; }
    let t = this.live && now < this.until ? this.msg : '', n = '';
    if (this.live && both) { if (!t) t = 'A tempo'; n = this.cutLow(L) || this.cutLow(F) ? '' : `bassi su ${(this.own || L).id}`; if (this.far) n = `${(L.a.bpm * L.rateNow).toFixed(0)} BPM` + (n ? ' · ' + n : ''); }
    if (!t || busy) { if (!el.hidden) el.hidden = true; return; }
    const T = (e, v) => { if (e._v !== v) { e._v = v; e.textContent = v; } }, dir = both ? `${L.id} → ${F.id}` : '';
    if (dir) { el.style.setProperty('--from', deckVar(L.id)); el.style.setProperty('--to', deckVar(F.id)); }
    T(this.h[0], dir); T(this.h[1], t); T(this.h[2], n); if (el.hidden) el.hidden = false;
  },

  tick() {
    const now = performance.now(), dt = Math.min(0.5, (now - (this.t || now)) / 1000); this.t = now;
    if (!this.live) { if (this.was) { this.was = false; this.release(); } this.hud(now); return; }
    this.was = true; this.lead(now); this.bass(); this.loud(); this.tempo(now, dt); this.idle(now); if (!document.hidden) this.hud(now);
  },
  init() {
    const el = this.el = document.createElement('div'); el.className = 'mixhud asshud'; el.hidden = true; el.setAttribute('role', 'status'); el.setAttribute('aria-label', 'Ausilio al set');
    el.innerHTML = '<span class="mh-dir"></span><span class="mh-name"></span><span class="mh-phase"></span>'; this.h = [...el.children]; $('#mixHud').after(el);
    setInterval(() => { try { this.tick(); } catch (e) { if (this._e !== e.message) { this._e = e.message; console.error('Ausilio:', e); } } }, 100);
  }
};
{
  const P = Deck.prototype, o = { play: P.play, pause: P.pause, seek: P.seek, syncBtn: P.syncBtn }, note = CutWatch.note, tog = Keylock.toggle;
  P.seekRaw = function (p, when) { while (p < 0) p += this.a.beatLen * 4; this.killSrc(); this.playing = false; o.play.call(this, when, p); };
  // Play si sente subito: chi suona e chi ha i bassi si decide nello stesso istante
  P.play = function (...a) { const r = o.play.apply(this, a); if (Assist.live && this.playing) { Assist.lead(performance.now()); Assist.move(); } return r; };
  P.pause = function (...a) { const r = o.pause.apply(this, a); Assist.move(); return r; };
  // un salto non rompe il ritmo: si atterra sullo stesso punto del beat da cui si parte
  P.seek = function (p, ...a) {
    if (Assist.live && this.playing && this.a && !Assist.odd(this) && !Assist.free(this)) { let e = this.beatOf(this.pos) - this.beatOf(p); e -= Math.round(e); let k = this.beatOf(p) + e; while (this.posOfBeat(k) < 0) k++; p = this.posOfBeat(k); }
    return o.seek.call(this, p, ...a);
  };
  // SYNC sul deck agganciato dall'ausilio: quel brano resta libero. Premuto di nuovo, si riaggancia
  P.syncBtn = function () {
    if (!Assist.live || Assist.L === this) return o.syncBtn.call(this);
    const s = Assist.st(this); if (Assist.free(this)) { s.free = null; return o.syncBtn.call(this); }
    if (!this.syncOn || !this.track) return o.syncBtn.call(this);
    s.free = this.track; s.corr = 0; if (Math.abs(s.set || 0) > 0 && this.other.a && Assist.F === this) { const r = this.other.rateNow * this.other.a.bpm / (this.a.bpm * Assist.mult); this.rateNow = r; this.setRate(r); }
    this.syncOn = this._mixed = false; updateDeckUI(this); toast(`Il tempo di ${this.id} è libero. SYNC per riagganciarlo`);
  };
  CutWatch.note = function (id) { note.call(this, id); Assist.move(); };
  // il DJ tocca il lucchetto mentre lo teniamo chiuso noi: decide lui
  Keylock.toggle = function (d, v) { const s = Assist.S[d.id]; if (s && s.kl) { s.kl = false; s.klNo = d.loadToken; } return tog.call(this, d, v); };
}
