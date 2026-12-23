// Telecomando: il telefono va alla home e torna, la rete cade, il minuto del brano non deve mai lampeggiare a 0:00.
// uso: node test/remote_resume.js [cartellaBrani]   (NOP2P=1 = tutto dal server)
const puppeteer = require('puppeteer-core'); const path = require('path'); const fs = require('fs'); const { spawn } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIR = process.argv[2] || '/tmp/sim', PORT = 9000 + Math.floor(Math.random() * 400);
(async () => {
  const srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'], env: Object.assign({ RT_DELAY: '60' }, process.env) });
  await new Promise((r) => srv.stdout.once('data', r));
  const errs = [], fails = []; const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails.push(m); };
  const ctl = (q) => fetch(`http://127.0.0.1:${PORT}/ctl?${q}`);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmres' + PORT, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const init = (p) => p.evaluateOnNewDocument((port, nop2p) => { if (location.protocol !== 'http:') return; localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mm_site', `http://127.0.0.1:${port}`); if (nop2p) window.RTCPeerConnection = undefined; }, PORT, !!process.env.NOP2P);
  const pc = await b.newPage(); pc.on('pageerror', (e) => errs.push('pc: ' + e.message)); await init(pc);
  await pc.goto(`http://127.0.0.1:${PORT}/app`);
  const files = fs.readdirSync(DIR).filter((f) => /\.(wav|mp3)$/.test(f)).slice(0, 4).map((f) => path.join(DIR, f));
  await (await pc.$('#fileInput')).uploadFile(...files);
  await pc.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 120000, polling: 200 }, files.length);
  await pc.evaluate(async () => { __dj.Remote.start(); await __dj.decks.A.load(__dj.lib.tracks[0]); __dj.decks.A.toggle(); window.__toasts = []; new MutationObserver(() => { const t = document.querySelector('#toast'); if (t.classList.contains('show') && /Telefono collegato/.test(t.textContent)) __toasts.push(1); }).observe(document.querySelector('#toast'), { attributes: true, childList: true }); });
  const ph = await b.newPage(); ph.on('pageerror', (e) => errs.push('phone: ' + e.message)); await init(ph); await ph.emulate(puppeteer.KnownDevices['iPhone 13']);
  await ph.goto(await pc.evaluate(() => __dj.Remote.url()));
  await ph.waitForFunction(() => window.__remote && __remote.S && __remote.S.decks[0].play && /[1-9]/.test(document.querySelector('#rem').textContent), { timeout: 10000 });
  await sleep(1200);

  // 1. il minuto non lampeggia mai a 0, nemmeno quando lo stato arriva fitto
  await ph.evaluate(() => { window.__z = []; const see = () => { const r = document.querySelector('#rem'); if (r && /^-?0:00$/.test(r.textContent.trim())) __z.push(1); }; new MutationObserver(see).observe(document.querySelector('#app'), { subtree: true, childList: true, characterData: true }); });
  for (let i = 0; i < 12; i++) { await pc.evaluate((i) => { const m = document.querySelector('#master'); m.value = .5 + i / 50; }, i); await sleep(260); }
  ok(await ph.evaluate(() => __z.length) === 0, 'il minuto del brano non torna mai a 0:00');

  // il telefono va alla home: la pagina sa di essere nascosta e poi di nuovo visibile
  const vis = (h) => ph.evaluate((h) => { Object.defineProperty(document, 'hidden', { value: h, configurable: true }); Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); }, h);
  // quanto ci mette un comando dal telefono ad arrivare al computer, e se lo schermo si è spento nel frattempo
  let vol = .3;
  const back = async (name, max, during) => {
    await vis(true); await during(); await sleep(1500);
    vol = vol > .8 ? .31 : +(vol + .07).toFixed(2);
    await ph.evaluate(() => { window.__gone = 0; clearInterval(window.__gi); window.__gi = setInterval(() => { if (document.querySelector('#app').classList.contains('gone')) __gone++; }, 30); });
    const t0 = Date.now(); await vis(false);
    await ph.evaluate((v) => { const e = document.querySelector('#vol'); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, vol);
    const got = await pc.waitForFunction((v) => Math.abs(+document.querySelector('#master').value - v) < .005, { timeout: 9000, polling: 30 }, vol).then(() => Date.now() - t0).catch(() => null);
    ok(got != null && got < max, `${name}: il primo comando arriva in ${got == null ? 'MAI' : got + ' ms'}`);
    ok(await ph.evaluate(() => __gone) === 0, `${name}: lo schermo resta acceso`);
  };
  await pc.evaluate(() => { __toasts.length = 0; });
  await back('home, rete ancora buona', 700, async () => { });
  await back('home, collegamento chiuso dal sistema', 1500, async () => { await ctl('cut=phone'); await ph.evaluate(() => { for (const x of __remote.C.pcs.values()) x.pc.close(); }); });
  await back('home, collegamento morto senza avviso', 2600, async () => { await ctl('zombie=phone'); await pc.evaluate(() => { for (const x of __dj.Remote.C.pcs.values()) if (x.dc) { x.dc.send = () => { }; x.dc.onmessage = null; } }); });
  await sleep(4500);   // qui il server si accorge del vecchio collegamento e lo fa uscire
  ok(await pc.evaluate(() => __dj.Remote.phones.length) === 1, 'il computer vede ancora il telefono dopo l\'uscita del vecchio collegamento');
  ok(await pc.evaluate(() => __toasts.length) === 0, 'nessun nuovo avviso "Telefono collegato" a ogni ritorno');
  const live = await ph.evaluate(async () => { const a = __remote.S; await new Promise((r) => setTimeout(r, 3600)); return __remote.S !== a; });
  ok(live, 'lo stato continua ad arrivare');
  if (!process.env.NOP2P) {
    ok(await ph.waitForFunction(() => __remote.link === 'direct', { timeout: 6000 }).then(() => true).catch(() => false), 'collegamento diretto ripreso');
    // 2. il server cade ma telefono e computer sono sulla stessa rete: si continua
    await ph.evaluate(() => { window.__gone = 0; }); await ctl('down=1'); await sleep(1500);
    await ph.evaluate(() => { const e = document.querySelector('#vol'); e.value = .9; e.dispatchEvent(new Event('input', { bubbles: true })); });
    ok(await pc.waitForFunction(() => Math.abs(+document.querySelector('#master').value - .9) < .005, { timeout: 1500, polling: 30 }).then(() => true).catch(() => false), 'senza internet il collegamento diretto continua');
    ok(await ph.evaluate(() => __gone) === 0, 'senza internet lo schermo resta acceso');
    await ctl('down=0');
  }
  // 2b. il computer perde la rete senza accorgersene proprio mentre parte lo switch: si riaggancia da solo e l'animazione non si ferma
  await ph.waitForFunction(() => __remote.phase === 'ok', { timeout: 9000 }); await sleep(3500);
  await ph.evaluate(() => {
    const C = __remote.C, o = C.opts.onMsg; window.__drop = false; window.__lost = 0; window.__bar = [];
    const st = { o: 'A', i: 'B', style: 'Bass swap', prog: 0, wait: 1, dur: 20 };
    C.opts.onMsg = (ev, p, f, v) => { if (window.__drop) window.__back = window.__back || Date.now(); if (ev === 'state' && !window.__drop) p.am = Object.assign({}, p.am, { on: true, tr: st }); o(ev, p, f, v); };
    window.__bi = setInterval(() => { if (__remote.phase === 'lost') __lost++; __bar.push([document.querySelector('#nowSub').textContent, __remote.S.am.tr ? __remote.S.am.tr.prog : -1]); }, 200);
  });
  await pc.evaluate(() => __dj.Remote.push(true)); await sleep(150);
  await ph.evaluate(() => { window.__drop = true; window.__t = Date.now(); window.__bar.length = 0; });
  await ctl('zombie=host'); await pc.evaluate(() => { for (const x of __dj.Remote.C.pcs.values()) if (x.dc) { x.dc.send = () => { }; x.dc.onmessage = null; } });
  const bk = await ph.waitForFunction(() => window.__back && __back - __t, { timeout: 60000, polling: 50 }).then((h) => h.jsonValue()).catch(() => null);
  ok(bk && bk < 11000, `il computer perde la rete durante lo switch: ricollegato in ${bk == null ? 'MAI' : bk + ' ms'}`);
  const dr = await ph.evaluate(() => { clearInterval(__bi); return { lost: __lost, bar: __bar }; }), pr = dr.bar.map((x) => x[1]).filter((x) => x > 0);
  ok(dr.lost === 0, 'intanto non compare "Non collegato"');
  ok(pr.length > 10 && new Set(pr).size > 10 && dr.bar.slice(10).every((x) => !/tra 0 s/.test(x[0])), `intanto l'animazione va avanti (barra fino a ${Math.max(0, ...pr).toFixed(2)})`);
  await sleep(1500); ok(await ph.evaluate(() => __remote.phase === 'ok'), 'dopo la caduta il telecomando comanda di nuovo');
  // 3. il sistema ha scaricato la pagina: riaprendola l'ultima schermata c'è subito, col tempo giusto
  await ph.evaluateOnNewDocument(() => addEventListener('DOMContentLoaded', () => { const r = document.querySelector('#rem'); window.__first = r && r.textContent; }));
  await ph.reload(); const f = await ph.evaluate(() => window.__first); ok(/^[0-9]+:[0-9]{2}$/.test(f || '') && f !== '0:00', 'pagina riaperta: schermata subito presente (' + f + ')');
  ok(await ph.waitForFunction(() => __remote.phase === 'ok', { timeout: 5000 }).then(() => true).catch(() => false), 'pagina riaperta: ricollegata');
  // 4. il computer sparisce davvero: il telefono lo dice
  await pc.close(); ok(await ph.waitForFunction(() => !document.querySelector('#lost').hidden && document.querySelector('#app').classList.contains('gone'), { timeout: 14000 }).then(() => true).catch(() => false), 'computer chiuso: il telefono avvisa');
  console.log('ERRS', JSON.stringify(errs)); console.log(fails.length ? `\n${fails.length} FALLITI` : '\nTUTTO OK');
  await b.close(); srv.kill('SIGTERM'); process.exit(fails.length || errs.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
