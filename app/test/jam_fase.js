// B2B: due brani a BPM vicini, uno per PC, sovrapposti in uno switch. Le casse devono restare insieme anche se l'audio di un PC si inceppa
// (carico alto: da lì in poi resta indietro) e la spinta che lo rimette a posto non si deve sentire.
// uso: node build.js && node test/jam_fase.js [cartella con house1..3.wav]
const puppeteer = require('puppeteer-core'), path = require('path'), { spawn } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), DIR = process.argv[2] || '/tmp/sim', PORT = 9300 + Math.floor(Math.random() * 90), SLIP = 30;
(async () => {
  const srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((r) => srv.stdout.once('data', r));
  process.on('exit', () => srv.kill()); const errs = [], fails = [], ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails.push(m); };
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const pc = async (name, files) => {
    const p = await (await b.createBrowserContext()).newPage(); p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    await p.evaluateOnNewDocument((port, name) => { if (location.protocol !== 'http:') return; localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mmProfile', JSON.stringify({ name, dirty: true })); }, PORT, name);
    await p.setViewport({ width: 1536, height: 960 }); await p.goto(`http://127.0.0.1:${PORT}/app`); await (await p.$('#fileInput')).uploadFile(...files.map((f) => path.join(DIR, f)));
    await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 60000, polling: 200 }, files.length);
    await p.evaluate(() => { document.querySelector('#amLen').value = '32'; }); return p;
  };
  const [H, G] = await Promise.all([pc('Vega', ['house1.wav', 'trap1.wav']), pc('Marco', ['house2.wav', 'trap2.wav'])]);
  for (const [p, k] of [[H, 'bHost'], [G, 'bJoin']]) { await p.click('.tabs [data-tab="connect"]'); await p.click('.cn-b2b summary'); await p.type('#bbCode', '5678'); await p.click(`[data-cn="${k}"]`); await sleep(300); }
  await G.waitForFunction(() => __dj.B2B.state.link === 'direct' && __dj.decks.D, { timeout: 10000 });
  await G.evaluate(() => __dj.Automix.add(__dj.lib.tracks.find((t) => /house/.test(t.name)))); await sleep(300);
  await H.evaluate(async () => { await __dj.decks.A.load(__dj.lib.tracks.find((t) => /house/.test(t.name))); __dj.decks.A.play(); }); await sleep(600);
  await H.evaluate(() => __dj.Automix.start()); await sleep(800); await G.evaluate(() => __dj.Automix.start());
  // il deck che ognuno suona davvero dentro lo switch: a che punto del beat è, in quale istante, quanto dura un beat
  const s = (p) => p.evaluate(() => {
    const A = __dj.Automix, tr = A.trans, c = __dj.B2B.core, O = A.lead; if (A.on && A.plan && !tr && O && !O.remote && O.a && A.plan.mode !== 'now' && O.beatOf(O.pos) > 6) A.mixNow();
    if (!tr || tr.O.remote === tr.I.remote) return null; const d = tr.O.remote ? tr.I : tr.O, ct = d.ch.fader.context.currentTime, k = d === tr.O ? tr.mult || 1 : 1;
    return { far: tr.far, style: tr.style, flow: tr.flow && JSON.stringify([tr.flow.k, tr.flow.O, tr.flow.I]), t: ct - tr.tStart, left: tr.lockEnd - ct, b: d.beatOf(d.posAt(ct)) * k, e: c.epochOf(ct), ms: 60000 / d.effBpm() / k, loc: c.local(0), rate: d.rate };
  });
  const L = []; let at = 0, style = '', base = 0, same = '';
  for (const t0 = Date.now(); Date.now() - t0 < 45000;) {
    const [a, z] = await Promise.all([s(H), s(G)]);
    if (a && z && a.t > 0.3 && a.left > 0.3 && z.left > 0.3) {
      style = a.style + (a.far ? ' (BPM lontani)' : ''); let x = a.b + (z.e + a.loc - a.e) / a.ms - z.b; x -= Math.round(x); base = base || z.rate; same = a.flow === z.flow ? a.flow || same : ''; L.push({ t: a.t, ms: x * a.ms, push: Math.abs(z.rate / base - 1) });
      // l'audio di Marco si inceppa: da qui in poi esce più tardi
      if (!at && a.t > 3) { at = a.t; await G.evaluate((ms) => { const c = __dj.decks.A.ch.fader.context, f = c.getOutputTimestamp.bind(c); c.getOutputTimestamp = () => { const t = f(); return { contextTime: t.contextTime, performanceTime: t.performanceTime + ms }; }; }, SLIP); }
    } else if (L.length && !a && !z) break;
    await sleep(100);
  }
  if (!L.length) for (const p of [H, G]) console.log(JSON.stringify(await p.evaluate(() => { const A = __dj.Automix; return [A.on, A.lead && A.lead.id, !!A.plan, A.plan && A.plan.mode, document.querySelector('#amState').textContent.slice(0, 200), __dj.Jam.dbg]; })));
  ok(!!same, 'le fasce passano di mano negli stessi momenti sui due PC, scelti ascoltando i due brani ' + same);
  console.log('     ' + style + ', distanza tra le casse (ms):', L.filter((x, i) => i % 3 === 0).map((x) => x.t.toFixed(1) + 's ' + x.ms.toFixed(0)).join('  '));
  const med = (l) => { const v = l.map((x) => Math.abs(x.ms)).sort((x, y) => x - y); return v.length ? v[v.length >> 1] : 999; }, pre = L.filter((x) => x.t < at), hit = L.filter((x) => x.t > at && x.t < at + 0.5), post = L.filter((x) => x.t > at + 4);
  ok(!/lontani/.test(style) && post.length > 5, 'i due brani si sovrappongono a tempo'); ok(med(pre) < 8, `prima: casse insieme (${med(pre).toFixed(1)} ms)`);
  ok(Math.max(...hit.map((x) => Math.abs(x.ms))) > 18, 'audio inceppato: le casse si allontanano davvero'); ok(med(post) < 8, `quattro secondi dopo sono di nuovo insieme (${med(post).toFixed(1)} ms)`);
  ok(Math.max(...L.filter((x) => Math.abs(x.ms) < 50).map((x) => x.push)) < 0.0205, 'la spinta non passa il 2% (4% solo se le casse sono lontane più di 60 ms)');
  ok(await G.waitForFunction(() => { const A = __dj.Automix; return !A.trans && !A.lead.remote && Math.abs(A.lead.rate - 1) < 1e-4; }, { timeout: 8000 }).then(() => true, () => false), 'finito lo switch il brano è al suo tempo');
  if (errs.length) { console.log(errs); fails.push('errori'); }
  console.log(fails.length ? 'FALLITI ' + fails.length : 'TUTTO OK'); await b.close(); srv.kill(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
