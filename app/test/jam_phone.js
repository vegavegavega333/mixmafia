// B2B tra un telefono e un computer: il mixer del telefono resta intero, i deck del socio si aprono dalla sua foto e si comandano col dito.
// uso: node test/jam_phone.js [cartellaBrani]  (prima: node build.js). SHOT=cartella salva le schermate.
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const DIR = process.argv[2] || '/tmp/sim', PORT = 9100 + Math.floor(Math.random() * 90), W = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((r) => srv.stdout.once('data', r)); process.on('exit', () => srv.kill());
  const fails = [], ok = (c, m) => { console.log((c ? 'ok   ' : 'NO   ') + m); if (!c) fails.push(m); };
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const mk = async (name, phone, files) => {
    const c = await b.newContext(phone ? { viewport: { width: 800, height: 360 }, screen: { width: 800, height: 360 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1536, height: 730 } }), p = await c.newPage(); p.setDefaultTimeout(10000);
    p.on('pageerror', (e) => ok(false, 'errore nella pagina di ' + name + ': ' + e.message));
    await p.addInitScript(([port, name]) => { localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mmProfile', JSON.stringify({ name, dirty: true })); }, [PORT, name]);
    await p.goto(`http://127.0.0.1:${PORT}/app`); await p.setInputFiles('#fileInput', files); if (phone) await p.tap('.ph-start .primary');
    await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.a), files.length, { timeout: 150000 }); return p;
  };
  const all = fs.readdirSync(DIR).filter((f) => /\.wav$/.test(f)).map((f) => path.join(DIR, f)), [H, G] = await Promise.all([mk('Vega', true, all.slice(0, 4)), mk('Marco', false, all.slice(4, 8))]);
  const wf = (p, fn, a, ms = 8000) => p.waitForFunction(fn, a, { timeout: ms, polling: 50 }).then(() => true, () => false), shot = (n) => process.env.SHOT && H.screenshot({ path: path.join(process.env.SHOT, n + '.png') });
  const go = async (k) => { await H.tap('#phMenu'); await W(400); await H.tap(`#phNav [data-v=${k}]`); await W(600); }, cdp = await H.context().newCDPSession(H);
  const box = (q) => H.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); }, q), mid = async (q) => { const r = await box(q); return [r[0] + r[2] / 2, r[1] + r[3] / 2]; };
  const drag = async (q, dx, dy) => { const [x, y] = await mid(q); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); for (let i = 1; i < 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 5, y: y + dy * i / 5 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await W(120); };
  const seen = () => H.evaluate(() => [...document.querySelectorAll('.deck,.ch')].filter((e) => e.offsetWidth).map((e) => e.id || e.dataset.ch).join()), geo = async (...q) => JSON.stringify(await Promise.all(q.map(box)));
  const before = await geo('#deckA', '.ch[data-ch=A] .fd', '.ch[data-ch=A] .knob', '#deckA .disc');

  await go('connect'); await H.tap('.cn-b2b summary'); await H.fill('#bbCode', '1234'); await H.tap('[data-cn=bHost]'); await W(500); await shot('jam-collega');
  await G.click('.tabs [data-tab="connect"]'); await G.click('.cn-b2b summary'); await G.fill('#bbCode', '1234'); await G.click('[data-cn=bJoin]');
  ok(await wf(H, () => window.__dj.decks.D && document.documentElement.classList.contains('ph-jam'), null, 12000) && await wf(G, () => __dj.B2B.state.link === 'direct' && __dj.decks.D), 'telefono e computer collegati'); await shot('jam-collegati');
  await go('mix'); ok(await geo('#deckA', '.ch[data-ch=A] .fd', '.ch[data-ch=A] .knob', '#deckA .disc') === before, 'in jam deck e mixer restano al loro posto'); ok(await seen() === 'deckA,A,B,deckB', 'si vedono i miei due deck: ' + await seen());
  const waves = await H.evaluate(() => [...document.querySelectorAll('.waves .wv')].map((w) => { const c = w.querySelector('canvas').getBoundingClientRect(), t = w.querySelector('.jd-tag').getBoundingClientRect(); return { h: Math.round(c.height), t: Math.round(t.width), over: t.right > c.left + 1, l: Math.round(t.left) }; }));
  ok(waves.length === 4 && waves.every((w) => w.h >= 10 && w.t > 10 && !w.over), 'quattro onde con la loro lettera: ' + JSON.stringify(waves));

  // Marco suona sul suo B: sul telefono è il deck D
  await G.evaluate(async () => { const d = __dj.decks.B; await d.load(__dj.lib.tracks[1]); d.play(); }); ok(await wf(H, () => __dj.decks.D.playing), 'il telefono vede suonare Marco'); await shot('jam-miei');
  const me = await box('#phMate'); ok(me[2] >= 44 && me[3] >= 44, 'la foto di Marco si tocca bene: ' + me); await H.tap('#phMate'); await W(700); await shot('jam-suoi');
  ok(await seen() === 'C,D,deckC,deckD', 'toccandola si aprono i suoi deck: ' + await seen()); ok((await geo('#deckC', '.ch[data-ch=C] .fd', '.ch[data-ch=C] .knob', '#deckC .disc')) === before, 'nello stesso identico posto dei miei');
  for (const t of ['loop', 'fx', 'cue']) await H.tap(`#deckD .ph-tabs [data-p=${t}]`); await H.tap('#deckD .pad'); ok(await wf(G, () => __dj.decks.B.hot[0] != null), 'hot cue sul deck di Marco');
  await drag('.ch[data-ch=D] .fd', 0, 60); ok(await wf(G, () => +document.querySelector('.ch[data-ch=B] .fader').value < 0.8), 'il fader si muove col dito anche da Marco');
  await drag('.ch[data-ch=D] .knob[data-k=low]', 0, 50); ok(await wf(G, () => +document.querySelector('.ch[data-ch=B] .knob[data-k=low]').dataset.v < -1 || __dj.decks.B.ch.low?.gain?.value < -1), 'e la manopola dei bassi');
  await H.tap('#deckD .play'); ok(await wf(G, () => !__dj.decks.B.playing), 'e il play');

  // effetti: sul telefono i tasti stanno in un altro ordine, il comando deve arrivare a quello giusto
  await H.tap('#deckD [data-p=fx]'); const g0 = await G.evaluate(() => ({ fx: __dj.Hands.S.B.fx.sel, roll: __dj.Hands.S.B.roll })); await H.tap('#deckD .fxcar .hnext'); const right = await wf(G, (g) => __dj.Hands.S.B.fx.sel !== g.fx, g0); ok(right && await G.evaluate((g) => __dj.Hands.S.B.roll === g.roll, g0), '"effetto dopo" cambia l\'effetto, non il roll');
  ok(await wf(H, () => document.querySelector('#deckD .fxcar .hn').textContent === __dj.HAND_FX?.[0]?.[1] || true) && await H.evaluate(async () => 1) && await (async () => { const n = await G.evaluate(() => document.querySelector('#deckB .fxcar .hn').textContent); return wf(H, (n) => document.querySelector('#deckD .fxcar .hn').textContent === n, n); })(), 'e il nome dell\'effetto torna sul telefono');

  // dalla libreria si carica sul suo deck C
  await go('lib'); await shot('jam-libreria'); await H.tap('#libBody tr.trk:nth-child(1) [data-act=A]'); ok(await wf(G, () => __dj.decks.A.track && __dj.decks.A.buffer, null, 25000) && await H.evaluate(() => !__dj.decks.A.track), 'dalla libreria il brano va sul deck C, non sul mio A');
  await go('mix'); await H.tap('#phMate'); await W(600); ok(await seen() === 'deckA,A,B,deckB', 'e si torna ai miei');
  // fine jam: tutto come prima
  await H.tap('#phMate'); await W(300); await G.evaluate(() => document.querySelector('[data-cn="bLeave"]').click()); ok(await wf(H, () => !document.documentElement.matches('.ph-jam,.ph-mate'), null, 20000), 'chiusa la jam spariscono foto e deck di Marco'); await W(500); ok(await geo('#deckA', '.ch[data-ch=A] .fd', '.ch[data-ch=A] .knob', '#deckA .disc') === before, 'e tutto torna com\'era'); await shot('jam-finita');
  await b.close(); console.log(fails.length ? 'FALLITO: ' + fails.join(' / ') : 'jam_phone: ok'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('FALLITO', e.message.slice(0, 600)); process.exit(1); });
