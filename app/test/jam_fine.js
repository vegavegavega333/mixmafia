// B2B: la jam finisce male, a metà di uno switch tra i due PC. Mai silenzio, mai il brano uscito che torna a tutto volume.
//  chiude: Marco preme "Chiudi la jam". Lo switch arriva in fondo su tutti e due, poi continua chi è in onda e l'altro si ferma
//  ricarica: a Marco si ricarica la pagina mentre sta entrando. La sua musica non c'è più: Vega continua con la sua
// uso: node build.js && node test/jam_fine.js [cartella con i brani di prova]
const puppeteer = require('puppeteer-core'), path = require('path'), { spawn } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), DIR = process.argv[2] || '/tmp/sim', PORT = 9400 + Math.floor(Math.random() * 90);
(async () => {
  const srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((r) => srv.stdout.once('data', r));
  process.on('exit', () => srv.kill()); const errs = [], fails = [], ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails.push(m); };
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const pc = async (name, files) => {
    const p = await (await b.createBrowserContext()).newPage(); p.on('dialog', (d) => d.accept()); p.on('pageerror', (e) => errs.push(name + ': ' + e.message));
    await p.evaluateOnNewDocument((port, name) => { if (location.protocol !== 'http:') return; localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mmProfile', JSON.stringify({ name, dirty: true })); }, PORT, name);
    await p.setViewport({ width: 1536, height: 960 }); await p.goto(`http://127.0.0.1:${PORT}/app`); await (await p.$('#fileInput')).uploadFile(...files.map((f) => path.join(DIR, f)));
    await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 60000, polling: 200 }, files.length);
    await p.evaluate(() => { document.querySelector('#amLen').value = '16'; }); return p;
  };
  const wf = (p, fn, ms, ...a) => p.waitForFunction(fn, { timeout: ms, polling: 50 }, ...a).then(() => true, () => false);
  async function round(code, end) {
    const [H, G] = await Promise.all([pc('Vega', ['house1.wav', 'trap1.wav']), pc('Marco', ['house2.wav', 'trap2.wav'])]);
    for (const [p, k] of [[H, 'bHost'], [G, 'bJoin']]) { await p.click('.tabs [data-tab="connect"]'); await p.click('.cn-b2b summary'); await p.type('#bbCode', code); await p.click(`[data-cn="${k}"]`); await sleep(300); }
    await G.waitForFunction(() => __dj.B2B.state.link === 'direct' && __dj.decks.D, { timeout: 10000 });
    await G.evaluate(() => __dj.Automix.add(__dj.lib.tracks.find((t) => /house/.test(t.name)))); await sleep(300);
    await H.evaluate(async () => { await __dj.decks.A.load(__dj.lib.tracks.find((t) => /house1/.test(t.name))); __dj.decks.A.play(); }); await sleep(600);
    await H.evaluate(() => __dj.Automix.start()); await sleep(800); await G.evaluate(() => __dj.Automix.start());
    // appena si può Vega mixa; volumi veri dei deck, dieci volte al secondo
    await H.evaluate(() => { window.__go = setInterval(() => { const A = __dj.Automix; if (A.trans && A.trans.I.remote) clearInterval(__go); else if (!A.trans && A.plan && A.lead && !A.lead.remote && A.lead.pos > 4 && A.plan.mode !== 'now') A.mixNow(); }, 200); window.__v = []; setInterval(() => { const f = (d) => (d.playing ? +d.ch.autoGain.gain.value.toFixed(2) : 0); __v.push(Math.max(f(__dj.decks.A), f(__dj.decks.B))); }, 100); });
    const mid = await wf(H, () => { const t = __dj.Automix.trans; return t && t.I.remote && __dj.decks.A.ch.fader.context.currentTime > t.tStart + 3; }, 60000); ok(mid, code + ': a metà dello switch da Vega a Marco'); await H.evaluate(() => { __v = []; });
    await end(H, G);
  }
  await Promise.all([
    round('1111', async (H, G) => {
      await G.evaluate(() => document.querySelector('[data-cn="bLeave"]').click());
      ok(await H.evaluate(() => !!__dj.Automix.trans) && await G.evaluate(() => !!__dj.Automix.trans), 'jam chiusa: lo switch continua su tutti e due');
      ok(await wf(H, () => !__dj.Automix.on && !document.body.classList.contains('b2b-on'), 25000), 'finito lo switch, da Vega l\'Automix si ferma e tornano due deck'); await sleep(2500);
      const v = await H.evaluate(() => __v), low = v.findIndex((x) => x < 0.1); ok(low > 0 && Math.max(...v.slice(low)) < 0.3, 'il brano uscito non torna fuori: ' + v.slice(low).filter((x, i) => i % 5 === 0).join(' '));
      ok(await G.evaluate(() => { const A = __dj.Automix; return A.on && A.lead && !A.lead.remote && A.lead.playing && A.lead.ch.autoGain.gain.value > 0.9 && !document.body.classList.contains('b2b-on'); }), 'Marco continua da solo con il suo Automix');
    }),
    round('2222', async (H, G) => {
      await G.reload(); ok(await wf(H, () => __dj.B2B.state.link === 'direct' && __dj.Automix.on && __dj.Automix.lead && !__dj.Automix.lead.remote && !__dj.Automix.trans && __dj.Automix.lead.playing && __dj.Automix.lead.ch.autoGain.gain.value > 0.9, 25000), 'pagina ricaricata: Vega continua con un suo brano');
      const q = await H.evaluate(() => { let n = 0, m = 0; for (const x of __v) { n = x < 0.1 ? n + 1 : 0; m = Math.max(m, n); } return m / 10; }); ok(q < 6, `silenzio da Vega al massimo ${q} s`);
    }),
  ]);
  if (errs.length) { console.log(errs); fails.push('errori'); }
  console.log(fails.length ? 'FALLITI ' + fails.length : 'TUTTO OK'); await b.close(); srv.kill(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
