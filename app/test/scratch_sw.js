// Gli scratch da disco (vinyl.js) dentro l'Automix, dall'uscita vera: il disco si sente da solo dal primo colpo di mano, finisce prima del drop, il vecchio è chiuso,
// il volume sta vicino a quello dei brani, annullando si zittisce, col socio diventa backspin, a BPM lontani e per mano del DJ funziona lo stesso.
// uso: node build.js && node test/scratch_sw.js [cartella wav di gen_set.py]
const { chromium } = require('playwright'), path = require('path'), DIR = process.argv[2] || '/tmp/sim';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let bad = 0; const ok = (v, n, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); };
  const F = ['trap1', 'trap2', 'house1'].map((f) => path.join(DIR, f + '.wav')); await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.setInputFiles('#fileInput', F);
  await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), F.length, { timeout: 90000 });
  await p.evaluate(async () => {
    const c = __dj.ctx; await c.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent("registerProcessor('sv',class extends AudioWorkletProcessor{process(i){let e=0,pk=0,n=128;const x=i[0][0];if(x)for(let k=0;k<n;k++){e+=x[k]*x[k];pk=Math.max(pk,Math.abs(x[k]))}this.port.postMessage([currentTime,Math.sqrt(e/n),pk]);return true}})"));
    const tap = (n) => { const w = new AudioWorkletNode(c, 'sv'), L = []; n.connect(w); w.connect(c.destination); w.port.onmessage = (e) => L.push(e.data); return L; };
    Object.assign(window, { AM: __dj.Automix, D: __dj.decks, V: __dj.Vinyl, by: (x) => __dj.lib.tracks.find((t) => t.name.startsWith(x)), wait: (ms) => new Promise((r) => setTimeout(r, ms)), DISC: tap(__dj.decks.A.ch.fxHP), OLD: tap(__dj.decks.A.ch.autoGain), ALL: tap(__dj.outBus) });
  });
  const run = (x, y, style, how) => p.evaluate(async ([x, y, style, how]) => {
    const c = __dj.ctx; AM.trans = null; for (const d of [D.A, D.B]) d.stop(); await D.A.load(by(x), { force: true }); await D.B.load(by(y), { force: true }); D.A.ch.resetAuto(); D.B.ch.resetAuto(); D.A.play(null, D.A.posOfBeat(48)); await wait(600); AM.on = true; AM.lead = D.A;
    const q = AM.makePlan(D.A, D.B, 'now', style); if (how === 'far') q.own = false; if (how === 'own') q.own = true; const L = style === 'longspin' ? 12 : style === 'transformer' ? 16 : 8; if (!q.own && q.L > L) { q.L = L; q.loopIn = null; q.inBeat = Math.max(0, q.land - L); } const ref = AM.heard(D.A, q.m - 16, q.m, false, true); AM.plan = q; AM.commit(D.A, D.B, q, D.A.timeAtPos(D.A.posOfBeat(AM.prepBeat(q)))); const tr = AM.trans; for (const L of [DISC, OLD, ALL]) L.length = 0;
    const o = tr.x.own, v = o ? o.v : tr.bd, n = o ? o.n : tr.L, S = V.is(style) ? V.span(style, n, v) : { k: Math.min(8, n / 2) - 1 }, B = (k) => tr.tStart + k * v, a = n - S.k;
    if (how === 'stop') { while (c.currentTime < B(a + S.k / 2)) await wait(10); AM.undoSwitch(); const t = c.currentTime; await wait(500); clearInterval(AM.timer); AM.trans = null; const X = DISC.filter((z) => z[0] > t + 0.12); return { n: X.length, late: Math.max(0, ...X.map((z) => z[1])) }; }
    while (c.currentTime < tr.tEnd + 0.3) await wait(20); const e = (L, s, z) => { const X = L.filter((w) => w[0] >= s && w[0] < z); return +Math.sqrt(X.reduce((h, w) => h + w[1] ** 2, 0) / (X.length || 1)).toFixed(4); };
    const on = DISC.find((w) => w[1] > 0.01), off = [...DISC].reverse().find((w) => w[1] > 0.004), r = { far: !!tr.far, own: !!o, L: tr.L, k: +S.k.toFixed(2), start: +(on ? on[0] - B(a) : 9).toFixed(3), end: +(off ? off[0] - B(n) : 9).toFixed(3), old: e(OLD, B(a) + 0.02, B(n)), before: e(OLD, B(a) - 4 * v, B(a) - 0.02), disc: e(DISC, B(a), B(n) - 0.05), ref: +ref.toFixed(4), drop: e(ALL, tr.tEnd - 0.04, tr.tEnd + 0.25), pk: Math.max(...DISC.map((w) => w[2])), last: V.last };
    if (AM.trans) AM.finish(); clearInterval(AM.timer); AM.on = false; return r;
  }, [x, y, style, how]);
  for (const id of (process.env.SOLO || 'spinback longspin baby rewind release drag transformer').split(' ')) {
    const r = await run('trap1', 'trap2', id);
    if (id === 'baby' || id === 'transformer') ok(r.last && r.last.id === id && r.last.song, id + ': la mano scratcha il brano vero, non un disco nostro', r.last);
    ok(Math.abs(r.start) < 0.07 && r.end < 0.005 && r.end > -0.3, id + ': parte sul beat e finisce sul drop', r); ok(r.old < 0.004 && r.before > 0.02, id + ': il vecchio suona fino al gesto, poi è chiuso'); ok(r.disc > 0.2 * r.ref && r.disc < 1.5 * r.ref && r.pk < 1.06 && r.drop > 0.02, id + ': volume vicino ai brani');
  }
  const h = await run('trap1', 'trap2', 'scratch'); ok(h.last && h.last.id === 'strokes' && h.last.song && Math.abs(h.start) < 0.07 && h.end < 0.005 && h.disc > 0.2 * h.ref && h.disc < 1.5 * h.ref, 'Scratch: la mano sul brano vero, a tempo, fino al drop', h);
  const o = await run('trap1', 'house1', 'rewind', 'own'), f = await run('trap1', 'house1', 'spinback', 'far'), s = await run('trap1', 'trap2', 'longspin', 'stop');
  ok(o.own && Math.abs(o.start) < 0.07 && o.end < 0.005, 'BPM lontani, il vecchio chiude al suo tempo', o); ok(f.far && !f.own && Math.abs(f.start) < 0.07 && f.end < 0.005 && f.old < 0.004, 'BPM lontani col loop: il loop lascia il posto al disco', f); ok(s.n > 20 && s.late < 0.002, 'annullando lo switch il disco tace', s);
  const u = await p.evaluate(() => { const r = D.B.remote; D.B.remote = true; let t; try { t = ['baby', 'rewind', 'echo'].map((x) => V.twin(x)); } finally { D.B.remote = r; } const sp = [0.3, 0.36, 0.43, 0.6, 0.8, 1].map((u) => V.ALL.map(([i]) => V.span(i, 8, u))).flat(); return { t, half: sp.every((q) => q.k <= 4.001 && q.k > 0.9 && q.hand > 0.1) }; });
  ok(u.t.join() === 'backspin,backspin,echo' && u.half, 'col socio diventano backspin, e non durano mai più di metà passaggio', u.t); ok(!errs.length, 'nessun errore', errs);
  await b.close(); console.log(bad ? bad + ' PROBLEMI' : 'tutto a posto'); process.exit(bad ? 1 : 0);
})();
