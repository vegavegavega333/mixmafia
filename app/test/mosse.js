// I giudizi di Vega dal vivo del 27-31/12/2026, misurati sul suono: bassi del nuovo pieni dal primo colpo del drop, voce di chi esce mai tagliata,
// niente brani tirati a un altro tempo quando il salto è grande, loop anche su chi esce, switch non troppo lunghi, Skyline con Say What.
// uso: node build.js && node test/mosse.js [cartella wav di gen_set.py]
const puppeteer = require('puppeteer-core'), path = require('path');
const DIR = process.argv[2] || '/tmp/sim'; let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x === undefined ? '' : ' · ' + JSON.stringify(x))); };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const open = async () => {
  const p = await (await b.createBrowserContext()).newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(process.env.DIST || path.join(__dirname, '../dist/index.html')));
  await (await p.$('#fileInput')).uploadFile(...['house1', 'house2'].map(f => path.join(DIR, f + '.wav')));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 60000 });
  // brani finti sulla griglia di quelli veri: cassa su ogni beat (attacco immediato, sostegno a 60 Hz), accordo a 1500 Hz, voce a 700 Hz dove si vuole
  await p.evaluate(async () => {
    const { A, B } = __dj.decks, c = __dj.ctx;
    window.fake = async (d, name, sung) => {
      await d.load(__dj.lib.tracks.find(t => t.name.startsWith(name)), { force: true }); const f = d.buffer, sr = f.sampleRate, n = f.length, m = new Float32Array(n), v = new Float32Array(n), bl = d.a.beatLen, vb = new Float32Array(d.a.nBeats);
      for (let k = 0; k < d.a.nBeats; k++) { const s = sung(k), t0 = d.posOfBeat(k); vb[k] = s ? 1 : 0; const i0 = Math.round(t0 * sr); for (let i = 0; i < bl * sr && i0 + i < n; i++) { if (i0 + i < 0) continue; const t = i / sr; m[i0 + i] = 0.4 * Math.cos(2 * Math.PI * 60 * t) * Math.exp(-t * 5) + 0.05 * Math.sin(2 * Math.PI * 1500 * (t0 + t)); if (s) v[i0 + i] = 0.15 * Math.sin(2 * Math.PI * 700 * (t0 + t)); } }
      const x = m.map((q, i) => q + v[i]), nb = c.createBuffer(2, n, sr); nb.copyToChannel(x, 0); nb.copyToChannel(x, 1);
      const w = __dj.Stems.withVoice(nb, v); w._vb = vb; w._vg = { firstBeat: d.a.firstBeat, beatLen: bl }; d.buffer = w; d.track._hooks = []; d.a.lowBeats = d.a.lowBeats && d.a.lowBeats.map(() => 255);
    };
    // registratore esatto al campione, uno per deck
    await c.audioWorklet.addModule('data:text/javascript;base64,' + btoa(`registerProcessor('rec', class extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(4096); this.n = 0; this.f = 0; }
      process(I) { const x = I[0][0]; if (!this.n) this.f = currentFrame; if (x) this.b.set(x, this.n); else this.b.fill(0, this.n, this.n + 128); this.n += 128; if (this.n === 4096) { this.port.postMessage([this.f, this.b.slice()]); this.n = 0; } return true; } })`));
    window.REC = {}; for (const d of [A, B]) { const s = new AudioWorkletNode(c, 'rec', { numberOfInputs: 1, numberOfOutputs: 1 }); s.connect(c.destination); d.ch.fader.connect(s); REC[d.id] = []; s.port.onmessage = e => REC[d.id].push([e.data[0] / c.sampleRate, e.data[1]]); }
    window.cut = (id, a, z) => { const sr = c.sampleRate, o = new Float32Array(Math.round((z - a) * sr)); for (const [t, x] of REC[id]) { const k = Math.round((t - a) * sr); if (k + x.length < 0 || k > o.length) continue; for (let i = 0; i < x.length; i++) if (k + i >= 0 && k + i < o.length) o[k + i] = x[i]; } return o; };
    window.band = (x, f) => { const sr = c.sampleRate; let a = 0, b = 0, w = 0; for (let i = 0; i < x.length; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / x.length); a += h * x[i] * Math.cos(2 * Math.PI * f * i / sr); b += h * x[i] * Math.sin(2 * Math.PI * f * i / sr); w += h; } return 2 * Math.hypot(a, b) / w; };
  });
  return p; };

  const go = (p, style, sa, sb, more = {}) => p.evaluate(async (style, sa, sb, more) => {
    const { A, B } = __dj.decks, am = __dj.Automix, c = __dj.ctx, M = __dj.Moves; am.prepareNext = async () => {}; /* il brano dopo non deve caricarsi nella prova seguente */ if (am.on) am.stop(); A.pause(); B.pause(); REC.A.length = REC.B.length = 0;
    const wants = M.wants; M.wants = () => !!more.loop; await fake(A, 'house1', () => !!sa); await fake(B, 'house2', () => !!sb); M.wants = wants;
    if (more.hooks) A.track._hooks = [{ t: A.posOfBeat(40), dur: A.a.beatLen * 1.2, score: 0.9 }]; if (more.entry) B.track.entry = more.entry;
    if (more.low) { B.a.lowBeats = B.a.lowBeats.map(() => 255); for (let k = 0; k < more.low; k++) B.a.lowBeats[k] = 0; B.a._drop = more.drop; } if (more.names) { [A.track.title, A.track.artist] = more.names[0]; [B.track.title, B.track.artist] = more.names[1]; }
    M.wants = () => !!more.loop; am.on = true; am.lead = A; A.ch.resetAuto(); A.play(null, A.posOfBeat(100)); await new Promise((r) => setTimeout(r, 300));
    if (more.fast) B.a = Object.assign({}, B.a, { bpm: A.a.bpm * more.fast, beatLen: A.a.beatLen / more.fast }); // qui e non prima: l'analisi in sottofondo può rimettere la griglia vera mentre si aspetta
    const P = am.makePlan(A, B, 'now', more.sel || style); if (!more.sel) P.style = P.duo ? P.style : style; M.wants = wants; am.plan = P; const vo = M.voiceOut; if (more.dry) M.voiceOut = (x, w) => vo.call(M, { ...x, p: { ...x.p, flow: false } }, w); am.commit(A, B, P, A.timeAtPos(A.posOfBeat(am.prepBeat(P)))); M.voiceOut = vo; const t = am.trans, o = { s: t.tStart, u: t.bd, L: t.L, r: t.rO, ri: P.rI || 1, mult: P.mult, x: P.own ? t.x.own : null, style: t.style, far: t.far, own: P.own ? t.x.own : null, swapK: P.swapK, bed: !!P.bed, duo: P.duo || 0, inBeat: P.inBeat, land: P.land, drop: P.drop, cut: t.x.cut && t.x.cut.k0, loopIn: P.loopIn };
    while (c.currentTime < t.tEnd + 5 * t.bd) { await new Promise((r) => setTimeout(r, 50)); if (am.trans && c.currentTime > t.tEnd) { am.finish(); clearInterval(am.timer); am.timer = null; am._gen++; } } B.track.entry = null; am.on = false; return o; }, style, sa, sb, more);
  const lev = (p, id, a, z, f) => p.evaluate((id, a, z, f) => band(cut(id, a, z), f), id, a, z, f), db = (x) => 20 * Math.log10(x + 1e-6);
  // il colpo di cassa sul beat k del passaggio: i primi 100 ms, dove sta l'attacco
  const kick = (p, t, k, id = 'B') => lev(p, id, t.s + k * t.u, t.s + k * t.u + 0.1, 60);
  const casi = async (L) => { const p = await open(); for (const f of L) await f(p); await p.close(); };

  const bassi = async (p) => { for (const st of ['looproll', 'bassswap', 'silence']) { const t = await go(p, st, 0, 0), k = []; for (const j of [0, 1, 2]) k.push(await kick(p, t, t.L + j)); const piena = await kick(p, t, t.L + 3), va = [await kick(p, t, 0, 'A'), await kick(p, t, 7, 'A')]; ok(st + ': le casse dei due brani restano insieme', t.ri !== 1 && Math.abs(db(va[0]) - db(va[1])) < 1 && va[0] > 0.1, [t.ri, va]);
    ok(st + ': il primo colpo del drop ha tutti i bassi', k.every((x) => Math.abs(db(x) - db(piena)) < 1), k.map((x) => +(db(x) - db(piena)).toFixed(1))); } };
  const levare = async (p) => { const t = await go(p, 'looproll', 0, 0, { low: 62, drop: 64 }), a = await kick(p, t, t.L - 2), z = await kick(p, t, t.L + 3), prima = await kick(p, t, t.L - 3);
    ok('basso due beat prima del drop: è già pieno anche lui', t.swapK === t.L - 2 && Math.abs(db(a) - db(z)) < 1.5 && prima < z * 0.2, [t.swapK, t.L, a, z, prima]); };
  const canta = async (p) => { const t = await go(p, 'looproll', 0, 1, { entry: 'drop' }), v = (k) => lev(p, 'B', t.s + k * t.u, t.s + (k + 1) * t.u, 700), x = await v(t.L / 2), y = await v(t.L), a = await kick(p, t, t.L), z = await kick(p, t, t.L + 3);
    ok('senza intro e canta subito: prima la sola base, sul drop voce e bassi insieme', t.bed && x < y * 0.1 && Math.abs(db(a) - db(z)) < 1, [t.bed, x, y, a, z]); };
  // la discesa si misura senza l'eco (sulla nota fissa della prova le due onde si sommano o si cancellano a caso); poi si guarda che l'eco ci sia
  const voce = async (p) => { const giro = async (dry) => { const t = await go(p, 'looproll', 1, 1, { dry }), e = []; for (let k = 0; k < t.L; k++) e.push(await lev(p, 'A', t.s + k * t.u, t.s + (k + 1) * t.u, 700 * t.r)); return e.map((x) => +(x / e[0]).toFixed(3)); };
    const e = await giro(true), w = await giro(false), d = []; for (let k = 1; k < e.length; k++) if (e[k - 1] > 0.1) d.push(db(e[k - 1]) - db(e[k]));
    ok('la voce di chi esce scende piano, mai di colpo', Math.max(...d) < 8 && e[e.length - 1] < 0.3, e); ok('e dove sfuma c\'è la sua eco', w.some((x, k) => k >= 14 && k < 20 && Math.abs(x - e[k]) > 0.02), w); };
  const tempo = async (p) => { for (const st of ['tapestop', 'echo', 'looproll']) { const t = await go(p, st, 0, 0, { fast: 1.2 }), a = t.s + 0.1, z = t.s + 2 * t.u, sua = await lev(p, 'A', a, z, 1500), tirata = await lev(p, 'A', a, z, 1500 * 1.2), fine = await lev(p, 'A', t.s + (t.L + 0.1) * t.u, t.s + (t.L + 1) * t.u, 60);
    ok('+20% con ' + st + ': chi esce resta al suo tempo e con la sua nota, e al drop è fuori', t.far && !!t.own && sua > tirata * 5 && fine < 0.01, [t.own, sua, tirata, fine]); } };
  // BPM vicini: metà strada a testa. Le note dicono a che velocità gira ognuno, le casse se vanno insieme; poi il nuovo torna da solo al suo BPM
  const incontro = async (p) => { for (const f of [1.06, 0.94]) { const t = await go(p, 'bassswap', 0, 0, { fast: f }), a = t.s + t.u, z = t.s + 5 * t.u, A = [await lev(p, 'A', a, z, 1500 * t.r), await lev(p, 'A', a, z, 1500)], B = [await lev(p, 'B', a + 8 * t.u, z + 8 * t.u, 1500 * t.ri), await lev(p, 'B', a + 8 * t.u, z + 8 * t.u, 1500)];
    ok('differenza ' + f + ': uno sale e l\'altro scende della stessa misura', Math.abs(t.r - Math.sqrt(f)) < 1e-3 && Math.abs(t.r * t.ri - 1) < 1e-3 && A[0] > A[1] * 4 && B[0] > B[1] * 4, [t.r, t.ri, A, B]);
    const q = await p.evaluate(async () => { const d = __dj.decks.B, T = __dj.TempoHome, r0 = d.rate, m = d._mixed; let top = 0, was = d.rate; const t0 = performance.now(); __dj.Automix.on = false; while (d.rate !== 1 && performance.now() - t0 < 20000) { await new Promise((r) => setTimeout(r, 100)); top = Math.max(top, Math.abs(d.rate - was)); was = d.rate; } return [r0, m, d.rate, +top.toFixed(4), Math.round(performance.now() - t0)]; });
    ok('e dopo torna piano al suo BPM', q[2] === 1 && q[3] < 0.004, q); } };
  // BPM lontani: gli switch nuovi, e mai il vecchio velocizzato, nemmeno con un effetto scelto a mano che tira
  const lontani = async (p) => { for (const st of ['bridge', 'hook', 'filter', 'silence']) { const t = await go(p, st, 0, 0, { fast: 1.25, sel: st }), sua = await lev(p, 'A', t.s + 0.1, t.s + 1.1 * t.u, 1500), tirata = await lev(p, 'A', t.s + 0.1, t.s + 1.1 * t.u, 1500 * 1.25), fine = await lev(p, 'A', t.s + (t.L + 0.1) * t.u, t.s + (t.L + 1) * t.u, 60), k = [await kick(p, t, t.L)];
      ok('+25% con ' + st + ': la sua nota, fuori al drop, bassi pieni al nuovo', t.style === st && !!t.own && t.ri === 1 && sua > tirata * 3 && fine < 0.01 && k[0] > 0.2, [t.style, t.own, sua, tirata, fine, k]);
      if (st === 'bridge') { const g = t.x.at.slice(1).map((x, i) => x - t.x.at[i]), m = g.every((x, i) => !i || x < g[i - 1]); ok('il ponte parte al passo del vecchio e arriva a quello del nuovo', m && Math.abs(g[0] / t.x.v - 1) < 0.1 && Math.abs(g[g.length - 1] / (t.u * t.mult) - 1) < 0.1, g); } }
    { const t = await go(p, 'hook', 1, 0, { fast: 1.25, sel: 'hook', hooks: true }), v = (a, z) => lev(p, 'A', t.s + a * t.own.v, t.s + z * t.own.v, 700), x = [await v(0.1, 1), await v(4.1, 4.8), await v(8.2, 9)]; ok('parola in loop a BPM lontani: la frase torna, con la sua nota, e poi si spegne', t.own.word && x[0] > 0.02 && x[1] > 0.02 && x[2] < x[1] * 0.6, [t.own, x]); }
    const r = await p.evaluate(() => { const am = __dj.Automix, { A, B } = __dj.decks, o = []; for (const s of ['random', 'auto', 'bassswap', 'xfilter', 'vocalswap', 'weave', 'breakdown', 'eqblend', 'slam']) for (const f of [1.085, 1.3]) { B.a = Object.assign({}, B.a, { bpm: A.a.bpm * f, beatLen: A.a.beatLen / f }); const P = am.makePlan(A, B, 'now', s); if (!P.own || P.rI) o.push([s, f, P.style]); } return o; });
    ok('oltre l\'8% in su non si velocizza mai', !r.length, r);
    const u = await p.evaluate(() => { const M = __dj.Moves, { A, B } = __dj.decks, o = []; for (const bo of [75, 90, 100, 128, 150]) for (const bn of [70, 84, 95, 110, 128, 145, 174]) { const t = [1, 2, 0.5].map((m) => [m, bn / (bo * m)]).sort((x, y) => Math.abs(Math.log(x[1])) - Math.abs(Math.log(y[1])))[0]; for (const L of [16, 24]) { const s = M.span2({ a: { beatLen: 60 / bo }, rate: 1 }, { L, mult: t[0] }, 60 / bn), end = s.at[s.N]; if (Math.abs(Math.log(s.k)) > 0.1 || Math.abs(end - s.K * 60 / bn) > 1e-6 || s.K > L) o.push([bo, bn, L, +s.k.toFixed(3), s.N, s.K]); } } return o; });
    ok('il ponte arriva sempre sull\'1 di una battuta, senza scatti', !u.length, u); };
  const loop = async (p) => { const t = await go(p, 'bassswap', 0, 0, { loop: true }); const q = await p.evaluate((t) => { const x = cut('A', t.s + (t.cut + 1) * t.u, t.s + (t.cut + 4) * t.u), y = cut('A', t.s + (t.cut + 9) * t.u, t.s + (t.cut + 12) * t.u); return [band(x, 1500 * t.r), band(y, 1500 * t.r)]; }, t);
    ok('il loop sul brano che esce c\'è, e sfuma mentre gira', t.cut === t.L - 16 && q[0] > 0.005 && q[1] < q[0], [t.cut, t.L, q]); };
  const coppia = async (p) => { const N = [['Skyline', '3robi, Mensa, Frsh, SRNO'], ['Say What', 'Rampa, Adam Port, &ME, chuala, Keinemusik']], t = await go(p, 'looproll', 0, 0, { names: N, sel: 'random' }), b = [], a = []; for (const k of [0, 1, 20]) { b.push(await kick(p, t, k)); a.push(await kick(p, t, k, 'A')); } const pieno = await kick(p, t, t.L + 3), m = (k) => lev(p, 'A', t.s + k * t.u, t.s + (k + 2) * t.u, 1500 * t.r), mm = [await m(8), await m(30), await m(59), await m(t.L)];
    ok('Skyline e Say What: 64 beat, bassi del nuovo dal primo colpo, quelli del vecchio via', t.duo === 16 && t.L === 64 && b.every((x) => Math.abs(db(x) - db(pieno)) < 1.5) && a.every((x) => x < pieno * 0.1), [t.duo, t.L, b, a, pieno]); ok('il vecchio gira intero fino a metà, poi si assottiglia', Math.abs(db(mm[0]) - db(mm[1])) < 1.5 && mm[2] < mm[0] * 0.8 && mm[3] < mm[0] * 0.15, mm);
    const q = await p.evaluate((N) => { const M = __dj.Moves, T = __dj.lib.tracks, [a, b] = T, n = (x, y) => { [a.title, a.artist] = x; [b.title, b.artist] = y; const r = M.after(a); return r === b; }, o = [n(N[0], N[1]), n(['Skyline (Extended)', 'SRNO'], ['Say What - Extended Mix', 'Keinemusik']), n(['Skyline', 'Altro artista'], N[1]), n(N[0], ['Say What You Want', 'Texas'])]; return o; }, N);
    ok('si riconoscono da titolo e artista, e solo loro', q.join() === 'true,true,false,false', q);
    const f = await p.evaluate((N) => { const M = __dj.Moves, d = ([title, artist]) => ({ track: { title, artist } }), g = (endBeat) => { const r = M.duoPlan(d(N[0]), d(N[1]), { a: { beatLen: 0.5 }, b: { beatLen: 0.5, nBeats: 400 }, m: 120, R: 8, rO: 1, drop: 32, endBeat, curBeat: 90, minStart: 100 }); return r && r.m; }; return [g(300), g(130), g(112)]; }, N);
    ok('verso la fine del brano anticipa; se non ci sta un giro intero, passaggio normale', f[0] === 120 && f[1] === 112 && f[2] === null, f); };
  const conti = async (p) => { const r = await p.evaluate(async () => {
      const am = __dj.Automix, M = __dj.Moves, { A, B } = __dj.decks, mk = (f) => ({ nBeats: 300, introEnd: 32, mixIn: 0, barOffset: 0, phraseOffset: 0, firstSoundBeat: 0, beatLen: 0.5, lowBeats: Uint8Array.from({ length: 300 }, (_, k) => f(k)) }), o = {};
      o.drop = [am.dropOf(mk((k) => (k < 32 ? 5 : k < 36 ? (k === 32 ? 240 : 60) : 230))), am.dropOf(mk((k) => (k < 32 ? 5 : k < 36 ? (k === 32 ? 20 : 120) : 230)))];
      const len = (bl, pace) => am.autoLen({ diff: 0, keyS: 1, pace, genre: 'reggaeton', intro: 32, bl }); o.len = [len(60 / 74, 'fast'), len(60 / 90, 'fast'), len(60 / 148, 'fast')];
      await fake(A, 'house1', () => false); await fake(B, 'house2', () => false); A.pausedPos = 0; B.track.entry = 'intro'; B.a._drop = 96; const P = am.makePlan(A, B, 'smart', 'bassswap'); o.intro = [P.L, P.land - P.inBeat, P.drop]; B.track.entry = null;
      const how = { how: { style: 'echo' } }; o.own = [1.05, 1.082, 1.094, 1.29, 0.92, 0.87, 0.78].map((x) => M.owns(A, B, x, null, 'random')); o.cuore = M.owns(A, B, 1.2, { style: 'roll' }, 'random'); return o; });
    ok('il primo colpo del drop non si salta: solo una rullata vera viene prima', r.drop.join() === '32,36', r.drop); ok('sui brani lenti 24 beat, sugli altri 32', r.len.join() === '24,32,32', r.len); ok('intro lunghissima: lo switch non dura quanto lei', r.intro[0] <= 64 && r.intro[1] === r.intro[0] && r.intro[2] === 96, r.intro);
    ok('si cambia modo dove Vega ha detto no, non dove ha messo il cuore', r.own.join() === 'false,true,true,true,false,false,true' && r.cuore === false, r.own); };
  await Promise.all([[conti, levare, canta], [bassi], [voce, loop], [tempo, coppia], [incontro, lontani]].map(casi));
  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad ? bad + ' FAIL' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
