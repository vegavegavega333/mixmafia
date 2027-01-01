// Firma e rischio nei mix: i gesti della Soul fatti dall'Automix nei posti giusti, a tempo e senza lasciare tracce; niente senza Soul o da spenta;
// quello che fa la Soul non si impara; il DJ che tocca vince; i cuori si rifanno uguali.
// uso: node build.js && node test/firma.js [cartella wav di gen_set.py]
const { chromium } = require('playwright'), path = require('path'), DIR = process.argv[2] || '/tmp/sim';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await (await b.newContext({ viewport: { width: 1270, height: 760 } })).newPage(), errs = [];
  let bad = 0; const ok = (v, n, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); }, E = (f, a) => p.evaluate(f, a); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (/firma|soul/.test(m.text()) && m.type() === 'warning') errs.push(m.text()); }); p.setDefaultTimeout(15000);
  const F = ['house1', 'house2', 'reg1', 'trap1'].map((f) => path.join(DIR, f + '.wav')); await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.setInputFiles('#fileInput', F);
  await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), F.length, { timeout: 90000 });
  await E(async () => {
    Object.assign(window, { G: __dj.Sign, L: __dj.Learn, S: __dj.Styles, AM: __dj.Automix, D: __dj.decks, H: __dj.Hands }); window.by = (x) => __dj.lib.tracks.find((t) => t.name.startsWith(x)); window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
    // scheda di un DJ inventato: g = [gesto, volte l'ora, quante, durante, prima, altrove]
    window.mk = (id, g, s = {}) => S.valid({ v: 1, id: id.repeat(12), by: 'Dj ' + id, at: 1, w: {}, n: [0, 0], soul: { n: 60, ev: 4, s, g: g.map((x) => [...x, -1, -1, -1, 9, 9, 9, 9]) } });
    const T = L.TR, sh = (j, o = 0.35) => ({ n: 60, y: T.map((k) => (['jump', 'clash', 'other'].includes(k) ? Math.round(60 * j) : 5)), o: T.map((k) => (['jump', 'clash', 'other'].includes(k) ? 60 * o : 5)) }); window.risk = (j) => ({ all: sh(j) });
    window.uno = mk('a', [['scratch', 14, 60, 40, 15, 5], ['fx:wah', 12, 50, 30, 15, 5], ['roll', 12, 50, 20, 25, 5]], risk(0.7)); window.due = mk('b', [['fx:dub', 14, 60, 40, 15, 5], ['fx:hall', 12, 50, 30, 15, 5], ['fx:flanger', 12, 50, 25, 10, 15]], risk(0.08));
    window.seed = (f) => { const R = Math.random; let sd = 5; Math.random = () => (sd = (sd * 16807) % 2147483647) / 2147483647; try { return f(); } finally { Math.random = R; } };
    window.plans = (n = 40) => { const L = []; for (let i = 0; i < n; i++) { AM.lastStyle = null; AM.recent = []; L.push(AM.makePlan(D.A, D.B, 'smart', 'random')); } return L; };
    await D.A.load(by('trap1')); await D.B.load(by('reg1')); await H.loadWorklet();
  });

  // --- quando non deve cambiare niente ---
  const z = await E(() => { const o = {}, was = [G.solo, G.pass, G.lean], n = () => JSON.stringify(seed(() => plans(20))); const a = n(); G.pass = () => null; G.lean = () => 1; const b0 = n(); [G.solo, G.pass, G.lean] = was; o.none = a === b0 && !/"sg"/.test(a); S.cur = uno; const c = n(); o.on = c !== a; S.power(false); o.off = G.list.length + '' + G.dare + G.lean('scratch') + (n() === a); S.power(true); S.cur = null; return o; });
  ok(z.none, 'senza Soul: piani identici, nemmeno un numero a caso in più'); ok(z.on && z.off === '001true', 'accesa entra nei piani, da spenta no', z);
  const gr = await E(() => { const f = (h, n) => { L.data = Object.assign(L.fresh(), { g: { scratch: { n, w: [n, 0, 0], f: [0, n, 0, 0], p: [n, 0, 0] } }, min: [h * 60, 0, 0] }); L.data.P = Array.from({ length: 3 }, (_, i) => ({ t: i + 1, e: 1, m: 1, by: 'h', k: 'm', s: [], a: [100, 1, 1, 1, 0.5, 0, 0, 0, 0], C: [[100, 1, 1, 1, 0.5, 0, 0, 0, 0]], mo: null, ha: { beats: 8 } })); L._rev++; L._s = null; return +G.lean('scratch').toFixed(2); }; const o = [f(0.5, 9), f(2, 3), f(1.5, 18), f(5, 60)]; L.data = L.fresh(); L._rev++; L._s = null; return o; });
  ok(gr[0] === 1 && gr[1] === 1 && gr[2] > 1 && gr[3] > gr[2], 'la propria firma entra piano: niente sotto un\'ora o con pochi gesti', gr);

  // --- due Soul diverse, a BPM lontani: contano solo le differenze che si sentono (senza gesti, scratch o eco lì suonano uguali) ---
  const tv = await E(() => {
    const cls = (q) => (q.own || q.sg && q.sg.hand ? q.style : ['looproll', 'roll'].includes(q.style) ? 'rullo' : q.style === 'silence' ? 'pausa' : ['echo', 'scratch'].includes(q.style) ? 'eco' : 'riverbero') + (q.sg && q.sg.fx ? '+' + q.sg.fx : ''), h = (c) => { S.cur = c; const o = {}, L = plans(80); for (const q of L) o[cls(q)] = (o[cls(q)] || 0) + 1 / L.length; S.cur = null; return o; };
    const d = (a, z) => +([...new Set([...Object.keys(a), ...Object.keys(z)])].reduce((s, k) => s + Math.abs((a[k] || 0) - (z[k] || 0)), 0) / 2).toFixed(2), was = [G.pass, G.lean], con = d(h(uno), h(due)); G.pass = () => null; G.lean = () => 1; const senza = d(h(uno), h(due)); [G.pass, G.lean] = was; return { con, senza };
  });
  ok(tv.con > 0.45 && tv.con > tv.senza + 0.25, 'a BPM lontani due Soul diverse danno passaggi diversi', tv);

  // --- dove e quanto spesso, su molte serate finte ---
  const wh = await E(() => {
    const O = D.A, a = O.a, was = G.play, R = {}, fake = { track: O.track, a: { ...a, sec: [{ beat: 64, to: 'ritornello' }, { beat: 160, to: 'ritornello' }] }, ch: O.ch, id: 'A', _amFrom: 0, posOfBeat: (k) => O.posOfBeat(k) }, nx = L.next, ds = AM.dropOf; AM.dropOf = () => 16;
    for (const [n, c] of [['uno', uno], ['due', due], ['mai', mk('c', [['jump', 20, 90, 0, 45, 45]])]]) { S.cur = c; const X = []; G.play = (d, id, k0, k1, w) => { X.push([id, k0, k1, w]); G.last = -1e9; }; for (let i = 0; i < 400; i++) { G.last = -1e9; G.tk = null; for (let b = 0; b < 200; b += 0.5) { fake.pos = b; fake.beatOf = (x) => x; G.solo(fake, { m: 190, R: 4 }); } } R[n] = X; }
    G.play = was; AM.dropOf = ds; S.cur = null; const f = (X) => ({ n: X.length, w1: X.filter((x) => x[3] === 1).length, ok: X.every((x) => (x[3] === 1 ? [64, 160].includes(x[2]) : ((x[2] - a.phraseOffset) % 16 + 16) % 16 === 0) && x[1] >= 24 && x[2] <= 178), ids: [...new Set(X.map((x) => x[0]))].sort() }); return { uno: f(R.uno), due: f(R.due), mai: f(R.mai) };
  });
  ok(wh.uno.ok && wh.due.ok && wh.uno.w1 > 40 && wh.due.w1 > 40, 'i gesti finiscono sul ritornello o a fine frase, mai appena entrato né vicino allo switch', wh); ok(!wh.uno.ids.some((x) => wh.due.ids.includes(x)) && wh.mai.n === 0, 'ognuno fa solo i suoi, e quelli che non si possono rifare restano fuori');

  // --- gesti veri: a tempo, il brano riprende dov'era, il volume torna, niente si impara ---
  await E(async () => { const c = __dj.ctx; await c.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent("registerProcessor('rf',class extends AudioWorkletProcessor{process(i){let e=0,j=0,n=1;const x=i[0][0];if(x){n=x.length;for(let k=0;k<n;k++){e+=x[k]*x[k];if(k)j=Math.max(j,Math.abs(x[k]-x[k-1]))}}this.port.postMessage([currentTime,Math.sqrt(e/n),j]);return true}})")); window.tap = (n) => { const w = new AudioWorkletNode(c, 'rf'); n.connect(w); w.connect(c.destination); const L = []; w.port.onmessage = (e) => L.push(e.data); return L; }; window.RA = tap(D.A.ch.xf); AM.on = true; S.cur = uno; });
  for (const id of ['roll', 'loop', 'censor', 'scratch', 'fx:wah', 'fx:dub', 'fx:gate', 'fx:revroll', 'fx:echoout', 'fx:rise']) {
    const r = await E(async (id) => {
      const d = D.A, c = __dj.ctx; if (!d.playing) { d.play(null, d.posOfBeat(40)); await wait(200); } d.seek(d.posOfBeat(40)); await wait(250); const q0 = d.posAt(c.currentTime + 1) - (c.currentTime + 1) * d.rate, g0 = JSON.stringify(L.data.g), n = Math.max(2, Math.min(4, G.LEN[id][0])), k = Math.ceil(d.beatOf(d.pos) + 1.2); RA.length = 0;
      G.play(d, id, k, k + n, 1); const t0 = d.timeAtPos(d.posOfBeat(k)), t1 = d.timeAtPos(d.posOfBeat(k + n)); let on = null, say = ''; while (c.currentTime < t1 + 0.12) { if (on == null && G.run && G.run.on) { on = c.currentTime; say = G.say; } await wait(8); } await wait(120); const end = !G.run; await wait(800);
      const q1 = d.posAt(c.currentTime + 1) - (c.currentTime + 1) * d.rate, h = H.S.A.fx; return { on: +(on - t0).toFixed(3), end, slip: +Math.abs(q1 - q0).toFixed(4), free: G.free(d), learn: g0 === JSON.stringify(L.data.g), say, dry: +h.dry.gain.value.toFixed(2), gate: +d.ch.gate.gain.value.toFixed(2), back: RA.filter((x) => x[0] > t1 + 0.1).some((x) => x[1] > 0.02) };
    }, id);
    ok(Math.abs(r.on) < 0.14 && r.end && r.slip < 0.004 && r.free && r.learn && r.say && r.dry === 1 && r.gate === 1 && r.back, id + ': a tempo, poi tutto com\'era', r);
  }
  const hand = await E(async () => { const d = D.A; d.seek(d.posOfBeat(40)); await wait(200); const k = Math.ceil(d.beatOf(d.pos) + 1); G.play(d, 'fx:wah', k, k + 8, 1); while (!(G.run && G.run.on)) await wait(20); H.fxDown(d); H.fxUp(d); const o = [!G.run, H.S.A.fx.on]; await wait(100); H.S.A.fx.stop(); const x = G.play(d, 'scratch', Math.ceil(d.beatOf(d.pos) + 1), Math.ceil(d.beatOf(d.pos) + 3), 1); await wait(60); d.pause(); await wait(80); o.push(!G.run); return o; });
  ok(hand.every(Boolean), 'se tocco io, o metto pausa, la Soul lascia subito', hand);

  // --- passaggi veri: effetto sopra, e gesto vero a BPM lontani. Al drop del vecchio non resta niente ---
  const sw = (x, y, style, sg) => E(async ([x, y, style, sg]) => {
    const c = __dj.ctx; AM.trans = null; for (const d of [D.A, D.B]) d.stop(); await D.A.load(by(x), { force: true }); await D.B.load(by(y), { force: true }); D.A.ch.resetAuto(); D.A.play(null, D.A.posOfBeat(48)); await wait(500); AM.on = true; AM.lead = D.A; const q = AM.makePlan(D.A, D.B, 'now', style); q.sg = sg; q.cont = q.own = false; AM.plan = q; RA.length = 0; let say = '';
    AM.commit(D.A, D.B, q, D.A.timeAtPos(D.A.posOfBeat(AM.prepBeat(q)))); const tr = AM.trans, B = (k) => tr.tStart + k * tr.bd; while (c.currentTime < tr.tEnd) { say = say || G.say; await wait(20); } await wait(150); const e = (a, z) => { const X = RA.filter((v) => v[0] >= B(a) && v[0] < B(z)); return +Math.sqrt(X.reduce((s, v) => s + v[1] ** 2, 0) / (X.length || 1)).toFixed(4); };
    const how = tr.sw.how; AM.finish(); clearInterval(AM.timer); return { far: tr.far, L: tr.L, say, mid: e(1, tr.L / 2), late: e(tr.L - 3.5, tr.L - 0.5), drop: e(tr.L + 0.05, tr.L + 0.4), beats: Array.from({ length: tr.L }, (_, k) => e(k, k + 1)), run: !G.run, sg: how.sg };
  }, [x, y, style, sg]);
  const w1 = await sw('house1', 'house2', 'bassswap', { fx: 'wah' }), w0 = await sw('trap1', 'reg1', 'scratch', null), w2 = await sw('trap1', 'reg1', 'scratch', { hand: 1 }), w3 = await sw('trap1', 'reg1', 'brake', { hand: 1 }), w4 = await sw('trap1', 'reg1', 'backspin', { hand: 1 });
  ok(!w1.far && w1.say === 'LFO Filter' && w1.run && w1.drop < 0.01 && w1.mid > 0.02 && w1.sg.fx === 'wah', 'BPM vicini: l\'effetto entra nel passaggio e sul drop è già finito', w1); ok(w2.far && [w2, w3, w4].every((w) => w.late > w0.late * 1.3 && w.drop < 0.01), 'BPM lontani: scratch, stop e disco indietro si sentono davvero, e al drop il vecchio è fuori', [w0, w2, w3, w4]);
  const hr = await E(() => { S.cur = uno; const V = __dj.Votes, was = V.plan, p0 = AM.makePlan(D.A, D.B, 'smart', 'scratch'), how = { ...V.how(D.A, D.B, p0) }, get = (h) => { V.plan = () => ({ no: null, how: h }); const L = plans(12); V.plan = was; return L; }; const a = get(how), z = get({ ...how, sg: { hand: 1 } }); S.cur = null; return [a.every((q) => !q.liked || !q.sg), z.every((q) => !q.liked || (q.sg && q.sg.hand)), a.some((q) => q.liked)]; }); ok(hr.every(Boolean), 'uno switch col cuore si rifà com\'era, con o senza gesto', hr);

  console.log('ERRS', JSON.stringify(errs)); console.log('bad', bad + errs.length); await b.close(); process.exit(bad + errs.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
