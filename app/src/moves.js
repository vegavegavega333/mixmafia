// ======================= Mosse da DJ =======================
// Pezzi dell'Automix nati dai giudizi di Vega dal vivo (27-31/12/2026):
// - BPM vicini: si incontrano a metà strada, uno sale un po' e l'altro scende un po' (Vega, 2/1/2027), poi il nuovo torna piano al suo
// - BPM troppo distanti: il vecchio non si tira più al tempo del nuovo (si sente la nota che cambia, "sembra un bot"): chiude al SUO tempo con un gesto
// - ogni tanto il loop è sul brano che esce, dopo che i due si sono fusi, su un pezzo che sta bene col nuovo
// - la voce di chi esce se ne va piano e con un'eco, mai di colpo
// - coppie fisse: certi due brani vanno sempre insieme, col loro switch
const Moves = {
  LONG: 24, // secondi: oltre, 32 beat insieme trascinano (tolti house e techno)
  PRE: 0.07, // quanto prima del colpo sono già aperti i bassi del nuovo
  UP: 1.08, DOWN: 0.85, // fin dove i due tempi si possono unire. I pollici giù stanno a +8,2%, +9,4% e +29% col vecchio che faceva tutta la strada; ora ne fa metà
  OWN: ['bridge', 'hook', 'filter', 'silence', 'tapestop', 'echo', 'reverb', 'backspin', 'roll', 'looproll', 'scratch', 'brake', 'slam', 'spinback', 'longspin', 'baby', 'rewind', 'release', 'drag', 'transformer'],
  LOOPS: ['bassswap', 'breakdown', 'xfilter', 'eqblend', 'filter', 'slam', 'echo', 'reverb'],

  // ---------- BPM vicini ----------
  // velocità del nuovo durante il passaggio: metà della differenza la fa lui, metà il vecchio (rO = la strada intera). Il nuovo però mai oltre il 4%:
  // resta in onda lui, e deve poter tornare al suo BPM senza che si senta. In jam resta tutto al vecchio: il PC del socio non lo saprebbe
  HALF: 0.04,
  meet(O, I, rO, far) { return far || Jam.on || O.remote || I.remote || Math.abs(rO - 1) < 0.002 ? 1 : clamp(1 / Math.sqrt(rO), 1 - this.HALF, 1 + this.HALF); },

  // ---------- BPM troppo distanti ----------
  // how = lo switch col cuore di questa coppia: si rifà com'era
  owns(O, I, rO, how, sel) {
    if (Jam.on || O.remote || I.remote || !O.buffer) return false; if (sel === 'bridge') return true; // il ponte è fatto apposta, a qualsiasi distanza
    if (!(rO > this.UP || rO < this.DOWN)) return false; if (how) return !!how.own;
    return rO > this.UP || ['random', 'auto'].includes(sel) || this.OWN.includes(sel); // mai velocizzato, nemmeno con un effetto scelto a mano che qui non esiste: se ne prende uno di questi. Rallentato in loop sì: a Vega è piaciuto
  },
  // il gesto, a sorte ma pesato: quello già scelto parte avanti, lo stop del piatto è il più naturale, e contano cuori, pollici giù e Soul
  pick(style, sel, no, H, diff, genre) {
    if (H) return H.style; if (this.OWN.includes(sel)) return sel;
    const L = this.OWN.filter((k) => Settings.fxEnabled(k) && !(no && no.has(k)) && k !== Automix.lastStyle); if (!L.length) return this.OWN.includes(style) ? style : 'echo';
    return Taste.pick(L, diff, genre, (k) => Automix.fresh(k) * Sign.lean(k) ** 2 * (k === style ? 2 : 1) * (this.ODDS[k] || (Vinyl.is(k) ? k === 'transformer' ? 0.7 : 0.8 : 1)));
  },
  ODDS: { bridge: 1.7, hook: 1.6, filter: 1.5, tapestop: 1.5, echo: 1.3 }, // quelli che nascondono meglio il salto. I dischi sono tanti, insieme pesano già molto
  // quanti beat (suoi) dura l'uscita e da quale comincia il gesto. Prima del gesto il nuovo tace: due batterie a tempi diversi fanno solo confusione
  ownLen(O, p, u) { const v = O.a.beatLen / (O.rate || 1); return { v, n: 8 * v <= (p.L - 4) * u ? 8 : 4 }; },
  ownFrom(style, n, v) { if (style === 'silence') return n; if (Vinyl.is(style)) return n - Vinyl.span(style, n, v).k; return { tapestop: n - 4, brake: n - 2, backspin: n - 2, scratch: n - 4, roll: n / 2, looproll: n / 2, slam: n / 2 }[style] ?? n / 2; },
  // i bassi del nuovo si aprono sulla prima battuta dopo l'uscita: l'intro suona intera, e il drop arriva intero. Se gira il suo drop, sul drop
  ownLow(O, I, p, u) { if (p.style === 'bridge' && !p.loopIn && !p.bed) return this.span2(O, p, u).K; const { v, n } = this.ownLen(O, p, u); return p.loopIn || p.bed ? p.L : Math.min(p.L, Math.ceil((n * v) / u / 4) * 4); },
  // Loop ponte: un colpo del vecchio si ripete e cambia passo, dal suo BPM a quello del nuovo, senza cambiare nota: si muove solo la distanza tra i colpi.
  // Da quale beat (from, del vecchio) e fin dove (K, del nuovo, sempre a inizio battuta): la coppia in cui i colpi cadono giusti senza stringerli
  span2(O, p, u) {
    const { v, n } = this.ownLen(O, p, u), w = u * (p.mult || 1); let b = null;
    for (let from = n === 8 ? 2 : 1; from <= n - 2; from++) for (let K = 4; K <= p.L; K += 4) { const T = K * u - from * v, N = Math.round(2 * T / (v + w)); if (N < 5 || N > 10) continue; const k = 2 * T / (N * (v + w)), c = Math.abs(Math.log(k)) + Math.abs(N - 7) * 0.015; if (!b || c < b.c) b = { c, from, K, N, k }; }
    if (!b) { const K = p.L, from = 1, N = Math.max(2, Math.round(2 * (K * u - v) / (v + w))); b = { from, K, N, k: 2 * (K * u - v) / (N * (v + w)) }; }
    const at = [b.from * v]; for (let j = 0; j < b.N; j++) at.push(at[j] + (v + (w - v) * (j + 0.5) / b.N) * b.k);
    return { ...b, at, v, w };
  },
  bridge(A, x) {
    const { O, p, tS, tB, u, co, lin, exp, now, g } = x, s = this.span2(O, p, u), N = s.N, at = s.at.map((t) => tS + t), a = at[0], z = at[N], mid = at[N >> 1], r = O.rate, bl = O.a.beatLen;
    const c = A.loopCut(O, O.posAt(a), bl), off = Math.max(0, c.end - bl); lin(co.gate.gain, 1, a - 0.012, 0, a - 0.004);
    for (let j = 0; j < N; j++) { const d = at[j + 1] - at[j], q = j >= N - 2 ? 4 : j >= N / 2 ? 2 : 1; for (let i = 0; i < q; i++) A.piece(co, O.buffer, at[j] + i * d / q, off, r, at[j] + i * d / q + Math.min(d / q, s.v * 0.98), 1, true); }
    lin(co.autoLow.gain, 0, mid - 0.03, -40, mid); exp(co.autoHP.frequency, 10, a, 900, z); lin(g, 1, mid, 0.45, z - 0.04); g.linearRampToValueAtTime(0, z - 0.008);
    co.echoDelay.delayTime.setValueAtTime(clamp(s.w * 0.75, 0.05, 3.9), now); co.echoFb.gain.setValueAtTime(0.5, now); lin(co.echoSend.gain, 0, a, 0.45, at[N - 1]); lin(co.echoSend.gain, 0.45, z - 0.06, 0, z); // l'eco è già al passo del nuovo
    x.tail = 3; x.own = { from: s.from, n: s.from + N, v: s.v, K: s.K, at }; return [mid, z];
  },
  // Parola in loop al tempo del vecchio: torna la sua frase più forte oppure, se non canta, le prime due battute-chiave del ritornello (o del drop), sempre più corte
  phrase(A, y, n) {
    const { O, tB, tS, u, co, ci, lin, exp, out, lowOut, now } = y, B = O.buffer, r = O.rate, a = O.a, h = Stems.ready(O) ? A.pickHook(O, a.beatLen) : null, sec = (a.sec || []).find((q) => q.to === 'ritornello' && q.beat + 4 < a.lastSoundBeat);
    if (h) {
      const sr = B.sampleRate, o = Math.floor(h.t * sr), m = Math.min(Math.ceil(h.dur * sr), B.length - o), fb = O.beatOf(h.t), ph = fb - Math.round(fb), long = h.n > 1.9, seq = n === 8 ? (long ? [0, 4, 6] : [0, 2, 4, 5, 6]) : long ? [0, 2] : [0, 2, 3], buf = ctx.createBuffer(2, m, sr), ch = [0, 1].map((c) => B.getChannelData(2 + c).slice(o, o + m));
      let e = 0, pk = 1e-6; for (const d of ch) for (const q of d) { e += q * q; pk = Math.max(pk, Math.abs(q)); } const k0 = Math.min(clamp(0.8 * A.heard(O, y.p.m - 16, y.p.m) / (Math.sqrt(e / (2 * m)) || 1), 1, 2.5), 0.95 / pk); ch.forEach((d, c) => { for (let i = 0; i < m; i++) d[i] *= k0; buf.copyToChannel(d, c); });
      seq.forEach((k, i) => { const late = Math.max(0, tS - tB(k + ph)), stop = Math.min(k + ph + h.n, i + 1 < seq.length ? seq[i + 1] + ph - 0.02 : n - 0.3); A.piece(co, buf, tB(k + ph) + late, late * r, r, tB(stop), 1); });
      co.setStems(1, 1); co.setStems(0, 1, tS + 0.01); A._stemsRestore = [co, ci]; lin(co.gate.gain, 1, tB(0), 0, tB(n * 0.7)); // sotto resta la sola base, che si spegne
    } else {
      const from = O.posOfBeat(sec ? sec.beat : Math.max(0, A.dropOf(a))); let k = 0; lin(co.gate.gain, 1, tS - 0.012, 0, tS - 0.004);
      for (const [len, q] of n === 8 ? [[2, 2], [1, 2], [0.5, 4]] : [[1, 2], [0.5, 2], [0.25, 4]]) for (let i = 0; i < q; i++) { A.piece(co, B, tB(k), Math.max(0, from), r, tB(k + len), 1, true); k += len; }
    }
    lowOut(n / 2); exp(co.autoHP.frequency, 10, tB(n / 4), h ? 350 : 900, tB(n - 0.5)); co.echoDelay.delayTime.setValueAtTime(clamp(u * 0.75, 0.05, 3.9), now); co.echoFb.gain.setValueAtTime(0.55, now);
    lin(co.echoSend.gain, 0, tB(0), 0.3, tB(n / 4)); lin(co.echoSend.gain, 0.3, tB(n / 2), 0.7, tB(n - 2)); lin(co.echoSend.gain, 0.7, tB(n - 0.3), 0, tB(n - 0.05)); out(n - 2, n); y.tail = 3; y.word = !!h;
  },
  // Filtro più eco: il vecchio si assottiglia fino a un filo e quel filo resta nell'eco, mentre il nuovo si apre da sotto
  sweep(y, n) {
    const { tB, u, co, ci, lin, exp, out, lowOut, now } = y; co.autoHP.Q.setValueAtTime(3, now); exp(co.autoHP.frequency, 20, tB(0), 350, tB(n / 2)); co.autoHP.frequency.exponentialRampToValueAtTime(2800, tB(n)); lowOut(n / 2);
    co.echoDelay.delayTime.setValueAtTime(clamp(u * 0.75, 0.05, 3.9), now); co.echoFb.gain.setValueAtTime(0.58, now); lin(co.echoSend.gain, 0, tB(n / 4), 0.7, tB(n * 0.75)); lin(co.echoSend.gain, 0.7, tB(n - 0.4), 0, tB(n - 0.05)); out(n * 0.6, n); y.tail = 3;
    exp(ci.autoLP.frequency, 700, tB(n / 2), 20000, tB(n));
  },
  ownExit(A, x, style) {
    const { O, I, p, tS, tB, tD, L, u, co, ci, curve, lin, now, lift, lift0 } = x, { v, n } = this.ownLen(O, p, u), vB = (k) => tS + k * v, vD = vB(n), from = this.ownFrom(style, n, v), g = co.autoGain.gain;
    const out = (k0, k1, shape) => { const a = vB(k0), z = Math.min(vB(k1), vD - 0.008); g.setValueAtTime(1, a); g.setValueCurveAtTime(curve(1, 0, shape || 'cos').map((y) => Math.pow(Math.max(0, y), 1.5)), a + 0.001, Math.max(0.01, z - a - 0.002)); };
    const lowOut = (k, w) => lin(co.autoLow.gain, 0, vB(k) - 0.03, -40, vB(k) + (w || 0.008));
    const y = { ...x, p: { ...p, far: null, flow: false, rO: O.rate, share: false }, tB: vB, tD: vD, L: n, u: v, out, lowOut, swapK: n, half: vB(n / 2), clash: null, cut: null, hand: null };
    const gi = ci.autoGain.gain; gi.cancelScheduledValues(now); const via = style === 'bridge' ? this.bridge(A, x) : null; if (!via) { if (style === 'hook') this.phrase(A, y, n); else if (style === 'filter') this.sweep(y, n); else A.exitWith(y, style); x.tail = Math.max(3, y.tail); }
    // il nuovo nasce sotto il gesto e, uscito il vecchio, è solo lui
    const a = via ? via[0] : vB(from), z = Math.min(via ? via[1] : vB(n) + u, tB(L - 1)); gi.cancelScheduledValues(now); gi.setValueAtTime(0, now); gi.setValueAtTime(0, a);
    gi.setValueCurveAtTime(curve(0, lift0, 'sin'), a + 0.001, z - a - 0.002); lin(gi, lift0, z, lift, tB(L - 0.5)); lin(gi, lift, tD - 0.06, 1, tD - 0.02);
    if (!via) x.own = { from, n, v, word: !!y.word };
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
    const k0 = p.L - 16, per = I.a.beatLen / (p.rI || 1) * p.rO, bl = O.a.beatLen, end = O.posAt(tB(k0)), li = p.loopIn, V = (d, a, z) => Stems.voiceIn(d, a, z) || 0;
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
