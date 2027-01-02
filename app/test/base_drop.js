// Scambio voce (giudizio di Vega su Limousine e STUPIDA, 2/1/2027): un'intro senza bassi non si butta via per far girare cinque volte le stesse due
// battute. Suona l'intro, arriva da sola sulla base del drop, e sul drop vero si torna sull'1 una volta sola, con la voce.
// uso: node build.js && node test/base_drop.js [cartella wav di gen_set.py]
const puppeteer = require('puppeteer-core'), path = require('path');
const DIR = process.argv[2] || '/tmp/sim'; let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x === undefined ? '' : ' · ' + JSON.stringify(x))); };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('file://' + path.resolve(process.env.DIST || path.join(__dirname, '../dist/index.html')));
  await (await p.$('#fileInput')).uploadFile(...['house1', 'house2'].map((f) => path.join(DIR, f + '.wav')));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 60000 });
  const r = await p.evaluate(async () => {
    const { A, B } = __dj.decks, am = __dj.Automix, c = __dj.ctx, by = (n) => __dj.lib.tracks.find((t) => t.name.startsWith(n)); am.prepareNext = async () => {};
    // accordo e voce sempre, cassa solo dal beat "da"; intro = quanto è forte l'accordo prima della cassa
    const fake = async (d, name, da, intro = 1) => {
      await d.load(by(name), { force: true }); const sr = d.buffer.sampleRate, n = d.buffer.length, m = new Float32Array(n), v = new Float32Array(n), bl = d.a.beatLen, z = d.posOfBeat(da);
      for (let i = 0; i < n; i++) { const t = i / sr, q = (((t - d.a.firstBeat) % bl) + bl) % bl; m[i] = 0.06 * (t < z ? intro : 1) * Math.sin(2 * Math.PI * 1500 * t) + (t < z ? 0 : 0.4 * Math.cos(2 * Math.PI * 60 * q) * Math.exp(-q * 5)); v[i] = 0.12 * Math.sin(2 * Math.PI * 700 * t); }
      const nb = c.createBuffer(2, n, sr), x = m.map((y, i) => y + v[i]); nb.copyToChannel(x, 0); nb.copyToChannel(x, 1);
      const w = __dj.Stems.withVoice(nb, v); w._vb = new Float32Array(d.a.nBeats).fill(1); w._vg = { firstBeat: d.a.firstBeat, beatLen: bl }; d.buffer = w; d.track._hooks = [];
    };
    const giro = async (L, drop, more = {}) => {
      if (am.on) am.stop(); A.pause(); B.pause(); await fake(A, 'house1', 0); await fake(B, 'house2', drop, more.intro);
      am.on = true; am.lead = A; A.ch.resetAuto(); A.play(null, A.posOfBeat(64));
      const P = Object.assign(am.makePlan(A, B, 'now', 'vocalswap'), { m: 96, L, land: drop, drop, inBeat: drop - L, loopIn: null, style: 'vocalswap', kind: 'blend', far: null }, more.p); if (P.inBeat < 0) { P.inBeat = drop; P.loopIn = { from: drop, len: 8, wraps: L / 8 }; }
      am.plan = P; am.commit(A, B, P, A.timeAtPos(A.posOfBeat(am.prepBeat(P)))); const t = am.trans, at = (k) => +(B.beatOf(B.posAt(t.tStart + k * t.bd))).toFixed(1);
      const o = { style: t.style, rise: P.rise, loopIn: P.loopIn, swapK: P.swapK, k: [0.5, (P.rise || L / 2) + 0.5, L - 0.5, L + 0.5].map(at), fuori: +((t.loopExit - t.tStart) / t.bd).toFixed(1) };
      am.trans = null; clearInterval(am.timer); am.timer = null; am.on = false; A.stop(); B.stop(); B.loop = null; return o;
    };
    return { lungo: await giro(32, 48), medio: await giro(24, 32), corto: await giro(16, 16), vuota: await giro(32, 48, { intro: 0.05 }), senza: await giro(32, 4), cuore: await giro(32, 48, { p: { liked: true } }), cuoreNuovo: await giro(32, 48, { p: { liked: true, rise: 16 } }) };
  });
  const si = (o, L, d, k) => o.style === 'vocalswap' && !o.loopIn && o.rise === k && o.swapK === k && o.k.join() === [d - k + 0.5, d + 0.5, d + L - k - 0.5, d + 0.5].join() && Math.abs(o.fuori - L) < 0.2;
  ok('32 beat: intro vera, da metà la base del drop, poi il drop con la voce', si(r.lungo, 32, 48, 16), r.lungo); ok('24 beat: la base del drop dura quattro battute intere', si(r.medio, 24, 32, 8), r.medio); ok('16 beat: due battute e due battute', si(r.corto, 16, 16, 8), r.corto);
  ok('intro davvero vuota o che non c\'è: gira la base del drop, ma quattro battute e non due', [r.vuota, r.senza].every((o) => !o.rise && o.loopIn && o.loopIn.len === 16 && o.loopIn.wraps === 2), [r.vuota, r.senza]);
  ok('uno switch col cuore resta com\'era, e un cuore dato a quello nuovo lo rifà uguale', r.cuore.rise == null && r.cuore.loopIn.len === 8 && r.cuore.loopIn.wraps === 4 && si(r.cuoreNuovo, 32, 48, 16), [r.cuore, r.cuoreNuovo]);
  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad ? bad + ' FAIL' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
