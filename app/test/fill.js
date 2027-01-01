// Niente vuoti a metà passaggio: il cambio cade dove il vecchio è ancora pieno, Scambio voce e Incastro dove canta davvero, e l'ultima parola va nell'eco.
// Si guarda solo il piano, senza aspettare la musica. uso: node build.js && node test/fill.js [cartella wav di gen_set.py]
const puppeteer = require('puppeteer-core'), path = require('path');
const DIR = process.argv[2] || '/tmp/sim'; let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x === undefined ? '' : ' · ' + JSON.stringify(x))); };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('file://' + path.resolve(process.env.DIST || path.join(__dirname, '../dist/index.html')));
  await (await p.$('#fileInput')).uploadFile(...['house1', 'house2'].map((f) => path.join(DIR, f + '.wav')));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 60000 });
  const r = await p.evaluate(async () => {
    const { A, B } = __dj.decks, am = __dj.Automix, c = __dj.ctx, out = {};
    // brano finto sulla griglia di quello vero: accordo a 1500 Hz alto "lev(k)" e voce a 700 Hz dove canta "sung(k)", battuta per battuta
    const fake = async (d, name, lev, sung) => {
      await d.load(__dj.lib.tracks.find((t) => t.name.startsWith(name)), { force: true }); const f = d.buffer, sr = f.sampleRate, n = f.length, m = new Float32Array(n), v = new Float32Array(n), vb = new Float32Array(d.a.nBeats);
      for (let k = 0; k < d.a.nBeats; k++) { const g = lev(k), s = sung(k), i0 = Math.max(0, Math.round(d.posOfBeat(k) * sr)), i1 = Math.min(n, Math.round(d.posOfBeat(k + 1) * sr)); vb[k] = s ? 1 : 0; for (let i = i0; i < i1; i++) { m[i] = g * Math.sin(2 * Math.PI * 1500 * i / sr); v[i] = s ? 0.15 * Math.sin(2 * Math.PI * 700 * i / sr) : 0; } }
      const nb = c.createBuffer(2, n, sr), x = m.map((q, i) => q + v[i]); nb.copyToChannel(x, 0); nb.copyToChannel(x, 1); const w = __dj.Stems.withVoice(nb, v); w._vb = vb; w._vg = { firstBeat: d.a.firstBeat, beatLen: d.a.beatLen }; d.buffer = w; d.track._hooks = []; d.a.lowBeats = d.a.lowBeats && d.a.lowBeats.map(() => 255);
    };
    const no = () => false, plan = (style) => am.makePlan(A, B, 'smart', style), q = (P) => ({ L: P.L, rO: P.rO, inBeat: P.inBeat, loopIn: P.loopIn, far: P.far, hook: P.hook });
    document.querySelector('#amLen').value = '32'; am.L = 32; A.pausedPos = 0;
    await fake(B, 'house2', () => 0.02, no); await fake(A, 'house1', () => 0.2, no);
    const P0 = plan('bassswap'), m0 = P0.m, L = P0.L, Z = Math.round(L / 2); out.base = { m0, L, vuoto: am.hollow(A, B, q(P0))(m0) };
    // stesso brano, ma proprio lì si svuota per metà passaggio
    await fake(A, 'house1', (k) => (k >= m0 && k < m0 + Z ? 0.004 : 0.2), no); const P1 = plan('bassswap'), H = am.hollow(A, B, q(P1));
    out.buco = { m: P1.m, prima: H(m0), dopo: H(P1.m), where: P1.where };
    // il nuovo ha un'intro già forte: non c'è nessun vuoto e il punto non si sposta
    await fake(B, 'house2', () => 0.2, no); const P2 = plan('bassswap'); out.pieno = { m: P2.m, vuoto: am.hollow(A, B, q(P2))(m0) };
    // il socio ha il nuovo sul suo PC: si decide lo stesso, guardando solo il vecchio
    const h = am.hollow(A, { remote: true, a: B.a }, q(P1)); out.socio = [h(m0), h(P1.m)];
    // Scambio voce: il vecchio canta solo in un pezzo. Lo switch parte da dove la sua voce riempie la seconda metà
    const s0 = m0 + 24, s1 = s0 + Z; await fake(A, 'house1', () => 0.2, (k) => k >= s0 && k < s1);
    for (const st of ['vocalswap', 'weave', 'bassswap']) { const P = plan(st); out[st] = { m: P.m, canta: __dj.Stems.voiceIn(A, A.posOfBeat(P.m + L / 2), A.posOfBeat(P.m + L - 2)), where: P.where }; }
    // l'eco si apre sull'ultima parola: finisce al beat 26 di 32, poi solo base
    const ev = [], x = (flow, end) => { ev.length = 0; A.buffer._vb.fill(0); for (let k = 100; k < 100 + end; k++) A.buffer._vb[k] = 1; const X = { O: A, p: { flow }, L: 32, tB: (k) => k, co: { echoSend: { gain: 0 } }, lin: (pr, a, k0, v, k1) => ev.push([k0, k1]) }; const at = A.posAt; A.posAt = (k) => A.posOfBeat(100 + Math.floor(k)) + (k % 1) * A.a.beatLen; am.lastWord(X, 16); A.posAt = at; return [X.word, ev[0][0]]; };
    // a BPM lontani si sentono le ultime due battute in loop, non il punto dove sarebbe arrivato il deck: è lì che si guarda chi canta
    const far = { far: 'loop', rO: 1.25, flow: true }, u = A.a.beatLen, pos0 = A.posAt; A.posAt = (t) => t; A.buffer._vb.fill(0);
    const a0 = am.span(A, far, 50, u, 24), cont = am.span(A, { ...far, cont: true }, 50, u, 24), near = am.span(A, { rO: 1.25 }, 50, u, 24)(8, 10)[0], heart = am.span(A, { ...far, flow: false }, 50, u, 24)(8, 10)[0]; A.posAt = pos0;
    out.span = { giro: a0(2, 4)[0] === a0(10, 12)[0], fine: Math.abs(a0(6, 8)[1] - 50) < 1e-6, tutto: Math.abs(a0(0, 24)[1] - a0(0, 24)[0] - 10 * u) < 1e-6, avanti: Math.abs(cont(8, 10)[0] - 50 - 10 * u) < 1e-6, vicino: Math.abs(near - 50 - 8 * u) < 1e-6, cuore: Math.abs(heart - 50 - 8 * u) < 1e-6 };
    // B2B: il riassunto che parte per l'altro PC dice la stessa cosa che si sente qui, tratto per tratto, ed è piccolo
    const PP = { L: 32, m: 64, iBpm: A.a.bpm, rO: 1, flow: true }, pr = am.profile(A, PP), qui = am.fine(A, A.posOfBeat(64 + 8), A.posOfBeat(64 + 12), undefined, 3).map((e) => 20 * Math.log10(e + 1e-6));
    out.b2b = { uguale: pr.e[2].every((e, i) => Math.abs(e - qui[i]) < 0.2), tratti: pr.e.length === 8 && pr.w.length === 8 && pr.v.length === 32, piccolo: JSON.stringify(pr).length < 1200, cuore: am.profile(A, { ...PP, flow: false }) === null };
    // il nuovo canta dal primo beat e non ha intro: gira la sola base e sul drop entra tutto, mai il suo primo ritornello senza bassi. Se non canta, o se quel passaggio ha un cuore, tutto come prima
    const drop = am.dropOf(B.a), giro = async (sung, more) => { await fake(B, 'house2', () => 0.2, sung); const P = am.noRepeat(B, { L: 24, inBeat: drop, land: drop, loopIn: { from: drop, len: 8, wraps: 3 }, style: 'bassswap', ...more }); return [P.loopIn && P.loopIn.wraps, P.land - P.inBeat, !!P.bed]; };
    const si = () => true; out.giro = { canta: await giro(si), base: await giro(no), cuore: await giro(si, { liked: true }), scambio: await giro(si, { style: 'vocalswap' }), intro: await giro(si, { land: drop + 8 }) };
    B.track.entry = 'drop'; await fake(B, 'house2', () => 0.2, si); const PD = plan('bassswap'); out.giro.piano = [PD.bed, PD.land - PD.inBeat]; B.track.entry = null;
    // il brano in onda sta per finire: il passaggio si accorcia quanto basta, e il vecchio arriva in fondo. Con tempo davanti resta lungo com'era
    await fake(B, 'house2', () => 0.2, no); await fake(A, 'house1', () => 0.2, no); const end = A.a.lastSoundBeat, br = B.a.beatLen;
    out.coda = [200, 40, 30, 22, 14].map((n) => { A.pausedPos = A.posOfBeat(end - n); const P = plan('bassswap'); return { n, L: P.L, R: P.R, m: end - P.m, manca: P.m + (P.L - 1) * br * P.rO / A.a.beatLen - end }; }); A.pausedPos = 0;
    out.eco = { presto: x(true, 26), fine: x(true, 32), zitto: x(true, 0), cuore: x(false, 26) }; return out;
  });
  ok('dove il vecchio è pieno non c\'è nessun vuoto', r.base.vuoto === 0, r.base);
  ok('il vecchio si svuota proprio lì: lo switch si sposta', r.buco.m !== r.base.m0 && r.buco.prima > 0.3 && r.buco.dopo < r.buco.prima * 0.6, r.buco);
  ok('se il nuovo riempie da solo resta tutto dov\'era', r.pieno.m === r.base.m0 && r.pieno.vuoto < 0.05, r.pieno);
  ok('B2B: si decide anche senza sentire il brano del socio', r.socio[0] > 0.3 && r.socio[1] < r.socio[0] * 0.8, r.socio);
  ok('Scambio voce e Incastro: parte dove il vecchio canta nella seconda metà', r.vocalswap.canta > 0.8 && r.weave.canta > 0.8, [r.vocalswap, r.weave]);
  ok('l\'eco si apre sull\'ultima parola', r.eco.presto[0] === 26 && r.eco.presto[1] === 22 && r.eco.fine[0] === 32, r.eco);
  ok('voce mai sentita o switch già col cuore: come prima', r.eco.zitto[0] === 32 && r.eco.cuore[0] === 32);
  ok('BPM lontani: si guarda il pezzo che suona davvero', Object.values(r.span).every(Boolean), r.span);
  ok('B2B: il riassunto per il PC del socio è fedele e piccolo', Object.values(r.b2b).every(Boolean), r.b2b);
  ok('il nuovo che canta subito: prima la sola base, poi il drop intero', r.giro.canta.join() === '3,0,true' && r.giro.piano.join() === 'true,0', r.giro);
  ok('non canta, cuore, Scambio voce o giro di intro: come prima', [r.giro.base, r.giro.cuore, r.giro.scambio, r.giro.intro].every((x) => x[0] === 3 && !x[2]), r.giro);
  ok('brano quasi finito: switch più corto e vecchio fino in fondo', r.coda[0].L === 32 && r.coda.every((x, i) => (i > 3 || x.manca <= 1) && (!i || x.L <= r.coda[i - 1].L)) && r.coda[4].L === 8, r.coda);
  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad ? bad + ' ERRORI' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
