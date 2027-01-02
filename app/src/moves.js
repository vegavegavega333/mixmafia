// ======================= Mosse da DJ =======================
// Pezzi dell'Automix nati dai giudizi di Vega dal vivo (27-31/12/2026):
// - BPM troppo distanti: il vecchio non si tira più al tempo del nuovo (si sente la nota che cambia, "sembra un bot"): chiude al SUO tempo con un gesto
// - ogni tanto il loop è sul brano che esce, dopo che i due si sono fusi, su un pezzo che sta bene col nuovo
// - la voce di chi esce se ne va piano e con un'eco, mai di colpo
// - coppie fisse: certi due brani vanno sempre insieme, col loro switch
const Moves = {
  LONG: 24, // secondi: oltre, 32 beat insieme trascinano (tolti house e techno)
  PRE: 0.07, // quanto prima del colpo sono già aperti i bassi del nuovo
  UP: 1.07, DOWN: 0.85, // fin dove il vecchio può accelerare o rallentare. I pollici giù stanno a +8,2%, +9,4% e +29%, i cuori fino a +6,7%
  OWN: ['tapestop', 'echo', 'reverb', 'backspin', 'roll', 'looproll', 'scratch', 'brake', 'slam', 'spinback', 'longspin', 'baby', 'rewind', 'release', 'drag', 'transformer'],
  LOOPS: ['bassswap', 'breakdown', 'xfilter', 'eqblend', 'filter', 'slam', 'echo', 'reverb'],

  // ---------- BPM troppo distanti ----------
  // how = lo switch col cuore di questa coppia: si rifà com'era
  owns(O, I, rO, how, sel) {
    if (Jam.on || O.remote || I.remote || !O.buffer || O.a.beatTimes) return false;
    if (!(rO > this.UP || rO < this.DOWN)) return false; if (how) return !!how.own;
    return ['random', 'auto'].includes(sel) || this.OWN.includes(sel); // un effetto scelto a mano che qui non esiste resta com'era
  },
  // il gesto, a sorte ma pesato: quello già scelto parte avanti, lo stop del piatto è il più naturale, e contano cuori, pollici giù e Soul
  pick(style, sel, no, H, diff, genre) {
    if (H || !['random', 'auto'].includes(sel)) return style;
    const L = this.OWN.filter((k) => Settings.fxEnabled(k) && !(no && no.has(k)) && k !== Automix.lastStyle); if (!L.length) return this.OWN.includes(style) ? style : 'echo';
    return Taste.pick(L, diff, genre, (k) => Automix.fresh(k) * Sign.lean(k) ** 2 * (k === style ? 2.5 : 1) * (k === 'tapestop' ? 2 : 1));
  },
  // quanti beat (suoi) dura l'uscita e da quale comincia il gesto. Prima del gesto il nuovo tace: due batterie a tempi diversi fanno solo confusione
  ownLen(O, p, u) { const v = O.a.beatLen / (O.rate || 1); return { v, n: 8 * v <= (p.L - 4) * u ? 8 : 4 }; },
  ownFrom(style, n, v) { if (Vinyl.is(style)) return n - Vinyl.span(style, n, v).k; return { tapestop: n - 4, brake: n - 2, backspin: n - 2, scratch: n - 4, roll: n / 2, looproll: n / 2, slam: n / 2 }[style] ?? n / 2; },
  // i bassi del nuovo si aprono sulla prima battuta dopo l'uscita: l'intro suona intera, e il drop arriva intero. Se gira il suo drop, sul drop
  ownLow(O, I, p, u) { const { v, n } = this.ownLen(O, p, u); return p.loopIn || p.bed ? p.L : Math.min(p.L, Math.ceil((n * v) / u / 4) * 4); },
  ownExit(A, x, style) {
    const { O, I, p, tS, tB, tD, L, u, co, ci, curve, lin, now, lift, lift0 } = x, { v, n } = this.ownLen(O, p, u), vB = (k) => tS + k * v, vD = vB(n), from = this.ownFrom(style, n, v), g = co.autoGain.gain;
    const out = (k0, k1, shape) => { const a = vB(k0), z = Math.min(vB(k1), vD - 0.008); g.setValueAtTime(1, a); g.setValueCurveAtTime(curve(1, 0, shape || 'cos').map((y) => Math.pow(Math.max(0, y), 1.5)), a + 0.001, Math.max(0.01, z - a - 0.002)); };
    const lowOut = (k, w) => lin(co.autoLow.gain, 0, vB(k) - 0.03, -40, vB(k) + (w || 0.008));
    const y = { ...x, p: { ...p, far: null, flow: false, rO: O.rate, share: false }, tB: vB, tD: vD, L: n, u: v, out, lowOut, swapK: n, half: vB(n / 2), clash: null, cut: null, hand: null };
    A.exitWith(y, style); x.tail = Math.max(3, y.tail);
    // il nuovo nasce sotto il gesto e, uscito il vecchio, è solo lui
    const gi = ci.autoGain.gain, a = vB(from), z = Math.min(vB(n) + u, tB(L - 1)); gi.cancelScheduledValues(now); gi.setValueAtTime(0, now); gi.setValueAtTime(0, a);
    gi.setValueCurveAtTime(curve(0, lift0, 'sin'), a + 0.001, z - a - 0.002); lin(gi, lift0, z, lift, tB(L - 0.5)); lin(gi, lift, tD - 0.06, 1, tD - 0.02);
    x.own = { from, n, v };
  },

  // ---------- il primo basso del drop ----------
  // di quanti beat il primo colpo di basso anticipa il drop (basso in levare, o una battuta prima). 0 = cade sul drop, o il basso c'era già
  pickup(b, p) {
    const lb = b.lowBeats, d = Math.round(p.land), li = p.loopIn; if (!lb || lb.length < 32 || li && li.from + li.len !== d || p.bed) return 0;
    const hi = Array.from(lb).sort((x, y) => x - y)[Math.floor(lb.length * 0.75)] || 1, n = Math.min(7, p.L / 2 - 1);
    for (let j = n; j >= 1; j--) { const k = d - j; if (k < 4 || lb[k] < hi * 0.6) continue; let m = 0; for (let i = k - 4; i < k; i++) m += lb[i] / 4; return m <= hi * 0.35 ? j : 0; }
    return 0;
  },

  // ---------- loop sul brano che esce ----------
  wants(O, I, q) {
    if (Jam.on || q.pact || q.far || q.L < 24 || !this.LOOPS.includes(q.style) || !['random', 'auto'].includes(q.sel) || !O.buffer || O.a.beatTimes) return false;
    return Math.random() < (q.loopIn ? 0.3 : 0.55);
  },
  // le ultime 4 battute del passaggio girano su 8 beat: dove il giro non spezza parole, con la base piena, e cantato solo se lì il nuovo non canta
  cut(A, O, I, p, tB) {
    const k0 = p.L - 16, per = I.a.beatLen * p.rO, bl = O.a.beatLen, end = O.posAt(tB(k0)), li = p.loopIn, V = (d, a, z) => Stems.voiceIn(d, a, z) || 0;
    const nI = V(I, I.posOfBeat(li ? li.from : p.inBeat + k0), I.posOfBeat(li ? li.from + li.len : p.inBeat + p.L)), edge = (t) => Math.min(V(O, t - bl * 0.9, t - bl * 0.1), V(O, t + bl * 0.1, t + bl * 0.9));
    const full = A.heard(O, p.m - 32, p.m) || 1; let best = null, bc = Infinity;
    for (let j = 0; j <= 8; j++) {
      const e = end - j * 4 * bl, a = e - 8 * per; if (a < 0.05) break;
      const s = V(O, a, e), h = A.heard(O, O.beatOf(a), O.beatOf(e)) / full, c = edge(e) + edge(a) * 0.7 + (nI > 0.25 ? s * 0.8 : -s * 0.3) + clamp(0.8 - h, 0, 0.8) + j * 0.03;
      if (c < bc - 1e-6) { bc = c; best = { end: e, c, sung: edge(e) > 0.4, k0, from: a, per }; }
    }
    return best;
  },
  // cosa si sente davvero del vecchio: dal beat k0 in poi il pezzo in loop
  span(f, c) { return !c ? f : (a, b) => { if (a < c.k0) return f(a, b); const k = b - a >= 8 ? 0 : (a - c.k0) % 8; return [c.from + k * c.per, c.from + Math.min(8, k + b - a) * c.per]; }; },

  // ---------- la voce di chi esce ----------
  // prima spariva in tre beat a metà passaggio. Ora scende a metà mentre entra l'altra, poi si scioglie, e un'eco leggera ne porta via la fine
  voiceOut(x, w) {
    const { p, tB, L, co, lin, half, u, now } = x, z = Math.min(half + Math.max(3, L / 4), L - 2), m = half + w / 2;
    co.fadeVoice(1, 0.45, tB(half - w), tB(m)); co.fadeVoice(0.45, 0.08, tB(m), tB(z));
    if (!p.flow || L < 24 || ['echo', 'hook'].includes(p.style) || m + 2.5 > L - 6) return;
    co.echoDelay.delayTime.setValueAtTime(clamp(u * 0.75, 0.05, 3.9), now); lin(co.echoSend.gain, 0, tB(half - w), 0.3, tB(half)); lin(co.echoSend.gain, 0.3, tB(m + 0.5), 0, tB(m + 2.5));
  },

  // ---------- coppie fisse ----------
  // chiesta da Vega con un video: Skyline va sempre con Say What. Ognuno si riconosce dal titolo e da almeno uno degli artisti
  PAIRS: [{ a: [/\bskyline\b/i, /3robi|\bmensa\b|\bfrsh\b|\bsrno\b/i], b: [/\bsay what\b/i, /\brampa\b|adam port|&me\b|keinemusik|chuala/i], L: 64, loop: 16 }],
  is(t, q) { const s = [t.title, t.artist, t.name].filter(Boolean).join(' · '); return q[0].test(s) && q[1].test(s); },
  duo(a, b) { return this.PAIRS.find((x) => this.is(a, x.a) && this.is(b, x.b)) || null; },
  after(a) { const x = a && this.PAIRS.find((q) => this.is(a, q.a)); return x ? lib.tracks.find((t) => t !== a && !Automix.broken.has(t.id) && this.is(t, x.b)) || null : null; },
  // come nel video: 16 battute insieme. Il vecchio gira sulle sue 4 battute senza bassi e da metà si assottiglia; il nuovo entra dal suo pezzo forte, coi bassi dal primo colpo
  duoPlan(O, I, q) {
    const x = this.duo(O.track, I.track); if (Math.abs(q.rO - 1) > 0.06 || q.b.nBeats < q.drop + x.L) return null;
    const need = x.loop * q.b.beatLen * q.rO / q.a.beatLen, lo = Math.max(q.minStart, q.curBeat + q.R + 1.5); let m = q.m; while (m + need > q.endBeat && m - 4 >= lo) m -= 4;
    if (m + need > q.endBeat) return null; // al vecchio non resta nemmeno un giro intero: passaggio normale
    return { m, L: x.L, inBeat: q.drop, land: q.drop, loopIn: null, far: null, own: false, oLoop: false, hook: null, style: 'looproll', kind: 'fx', duo: x.loop, where: `coppia fissa · ${x.L} beat insieme` };
  },
  duoGo(A, O, I, p, tPrep, q) {
    const { now, tS, tB, tD, u, curve, lin, exp } = q, L = p.L, h = L / 2, co = O.ch, ci = I.ch, g = co.autoGain.gain; p.swapK = 0; I.loop = null;
    { const pos = I.posOfBeat(p.inBeat); I.play(tS + Math.max(0, -pos), Math.max(0, pos)); }
    lin(ci.autoGain.gain, 0, tS - 0.03, 1, tS - 0.005); ci.autoLow.gain.setValueAtTime(0, Math.max(now + 0.001, tS - this.PRE));
    lin(co.autoLow.gain, 0, tS - 0.045, -40, tS - 0.015);
    const x = { O, I, p, tPrep, tS, tB, tD, L, u, now, curve, lin, exp, g, co, ci, clash: null, span: null, hand: null, lift: 1, lift0: 1, swapK: 0, tail: 3 };
    A.loops(x, 0, [[p.duo, Math.floor(L / p.duo)]], O.posOfBeat(p.m) + p.duo * u * p.rO);
    lin(g, 1, tS, 0.85, tB(1)); exp(co.autoHP.frequency, 40, tB(h), 1400, tB(L - 1)); g.setValueAtTime(0.85, tB(L - 12)); g.setValueCurveAtTime(curve(0.85, 0, 'cos'), tB(L - 12) + 0.001, 11 * u);
    co.echoDelay.delayTime.setValueAtTime(clamp(u * 0.75, 0.05, 3.9), now); lin(co.echoSend.gain, 0, tB(L - 6), 0.35, tB(L - 3)); lin(co.echoSend.gain, 0.35, tB(L - 1.5), 0, tB(L - 1));
    A.lastStyle = p.style; A.recent = A.recent.slice(-5).concat(p.style); I._amFrom = p.land;
    A.trans = { O, I, x, bits: A.bits, rO: p.rO, far: false, tPrep, tStart: tS, tEnd: tD + 0.03, L, ib: false, bd: u, style: p.style, kind: p.kind, oBpm: p.oBpm, iBpm: p.iBpm, tail: 3, mult: p.mult, loopExit: 0, lockEnd: tD, lock: false };
    A.trans.sw = I._sw = { a: { key: O.track.key, title: O.track.title, id: O.track.id, deck: O.id }, b: { key: I.track.key, title: I.track.title, id: I.track.id, deck: I.id }, how: Votes.how(O, I, p) }; A.plan = null;
  }
};
