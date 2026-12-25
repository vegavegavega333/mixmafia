// Telecomando: PC (app) + telefono (pagina /t) collegati al server finto (fake_rt.mjs). Controlla stato, comandi,
// coda (aggiungi, prossimo, sposta, togli), carica su deck, Automix on/off, switch ora, volume, collegamento diretto WebRTC.
// uso: node test/remote_e2e.js [cartellaBrani]   (RT_DELAY=80 simula internet; NOP2P=1 forza il passaggio dal server)
const puppeteer = require('puppeteer-core'); const path = require('path'); const fs = require('fs'); const { spawn } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIR = process.argv[2] || '/tmp/sim', PORT = 8790 + Math.floor(Math.random() * 100);
(async () => {
  const srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'], env: process.env });
  await new Promise((r) => srv.stdout.once('data', r));
  const errs = [], fails = []; const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails.push(m); };
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmrem' + Date.now(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const init = (p, extra) => p.evaluateOnNewDocument((port, nop2p) => { if (location.protocol !== 'http:') return; localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mm_site', `http://127.0.0.1:${port}`); if (nop2p) window.RTCPeerConnection = undefined; }, PORT, !!process.env.NOP2P);
  const pc = await b.newPage(); pc.on('pageerror', (e) => errs.push('pc: ' + e.message)); pc.on('console', (m) => { if (m.type() === 'error') { errs.push('pc: ' + m.text()); if (process.env.DBG) console.log('  PCERR', m.text(), JSON.stringify(m.stackTrace()[0] || {})); } });
  await init(pc); await pc.setViewport({ width: 1440, height: 900 });
  await pc.goto(`http://127.0.0.1:${PORT}/app`);
  const files = fs.readdirSync(DIR).filter((f) => /\.(wav|mp3)$/.test(f)).slice(0, 8).map((f) => path.join(DIR, f));
  await (await pc.$('#fileInput')).uploadFile(...files);
  await pc.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 120000, polling: 500 }, files.length);
  // attiva il telecomando dalla scheda Collega
  await pc.click('.tabs [data-tab="connect"]'); await sleep(100); await pc.click(".cn-remote summary");
  await pc.click('[data-cn="rOn"]'); await sleep(300);
  const url = await pc.evaluate(() => __dj.Remote.url());
  ok(/\/t#[a-z0-9]{22}$/.test(url), 'link del telecomando ' + url.replace(/#.*/, '#…'));
  ok(await pc.$('.cn-qr svg') != null, 'QR mostrato');
  await pc.screenshot({ path: '/tmp/rem_pc.png', clip: { x: 1440 - 420, y: 300, width: 420, height: 600 } });
  // telefono
  const ph = await b.newPage(); ph.on('pageerror', (e) => errs.push('phone: ' + e.message)); ph.on('console', (m) => { if (m.type() === 'error') errs.push('phone: ' + m.text()); });
  await init(ph); await ph.emulate(puppeteer.KnownDevices['iPhone 13']);
  const t0 = Date.now();
  await ph.goto(url);
  await ph.waitForFunction(() => window.__remote && __remote.S, { timeout: 15000 });
  ok(true, `telefono collegato in ${Date.now() - t0} ms`);
  const lnk = await ph.waitForFunction(() => __remote.link === 'direct' || null, { timeout: 8000 }).then(() => 'direct').catch(() => ph.evaluate(() => __remote.link));
  console.log('     collegamento:', lnk);
  if (!process.env.NOP2P) ok(lnk === 'direct', 'collegamento diretto WebRTC'); else ok(lnk === 'relay', 'ripiego dal server');
  await pc.evaluate(() => __dj.Connect.render()); await sleep(200);
  ok(await pc.evaluate(() => document.querySelectorAll('#tab-connect .cn-peer .cn-dot.ok, #tab-connect .cn-peer .cn-dot.ok2').length === 1), 'il PC vede il telefono');
  const st = () => ph.evaluate(() => __remote.S);
  const waitSt = (fn, ms = 4000) => ph.waitForFunction(fn, { timeout: ms, polling: 50 }).then(() => true).catch(() => false);
  // carica sul deck A dal telefono (foglio libreria)
  await ph.tap('[data-ld="A"]');
  await ph.waitForSelector('#res [data-act="load"]', { timeout: 4000 });
  const nres = await ph.$$eval('#res .ri', (x) => x.length); ok(nres > 0, 'consigliati/libreria nel foglio: ' + nres);
  await ph.type('#shQ', (await pc.evaluate(() => __dj.lib.tracks[2].title)).split(' ')[0]); await sleep(500);
  await ph.tap('#res [data-act="load"]');
  ok(await waitSt(() => __remote.S.decks[0].t), 'brano caricato sul deck A dal telefono');
  await sleep(500);
  await ph.screenshot({ path: '/tmp/rem_phone_sheet.png' });
  // automix acceso dal telefono
  const ta = Date.now(); await ph.tap('#amSw');
  ok(await waitSt(() => __remote.S.am.on && __remote.S.decks.some((d) => d.play)), `Automix acceso dal telefono (${Date.now() - ta} ms)`);
  ok(await pc.evaluate(() => __dj.Automix.on), 'Automix acceso sul PC');
  await waitSt(() => __remote.S.am.plan, 6000);
  // coda: aggiungi 3, prossimo, sposta, togli
  const ids = await pc.evaluate(() => __dj.lib.tracks.filter((t) => !__dj.decks.A.track || t !== __dj.decks.A.track).slice(0, 4).map((t) => t.id));
  for (const id of ids.slice(0, 3)) await ph.evaluate((id) => __remote.C.send('cmd', { c: 'qadd', id, rid: 'x' + id }, [...__remote.C.peers.keys()][0]), id);
  ok(await waitSt(() => __remote.S.q.length >= 3), 'tre brani in coda');
  await ph.screenshot({ path: '/tmp/rem_phone.png', fullPage: true });
  if (process.env.DBG) { ph.on('console', (m) => console.log('  ph>', m.text())); await ph.evaluate(() => { const C = __remote.C, o = C.send.bind(C); C.send = (ev, p, to) => { if (ev === 'cmd') console.log('send', JSON.stringify(p)); return o(ev, p, to); }; const om = C.opts.onMsg; C.opts.onMsg = (ev, p, f, v) => { if (ev === 'ack') console.log('ack', JSON.stringify(p)); om(ev, p, f, v); }; document.addEventListener('pointermove', (e) => console.log('pm', e.pointerType, e.clientY|0), { capture: true, once: true }); for (const ev of ['pointerdown','pointerup','pointercancel','lostpointercapture']) document.addEventListener(ev, (e) => console.log(ev, e.target.className && e.target.className.baseVal != null ? 'svg' : e.target.className, e.clientY|0), true); }); }
  // trascina il primo in fondo
  const qBefore = (await st()).q.map((t) => t.id);
  await ph.evaluate(() => document.querySelector('#q').scrollIntoView({ block: 'center' })); await sleep(200);
  const h = await ph.$$('#q .handle'); const bb = await h[0].boundingBox(), bb2 = await h[h.length - 1].boundingBox();
  await ph.touchscreen.touchStart(bb.x + 10, bb.y + 10);
  for (let i = 1; i <= 10; i++) await ph.touchscreen.touchMove(bb.x + 10, bb.y + 10 + (bb2.y - bb.y) * i / 10);
  await ph.touchscreen.touchEnd();
  ok(await waitSt((f) => __remote.S.q[__remote.S.q.length - 1].id === f, 3000).catch(() => false) || await ph.waitForFunction((f) => __remote.S.q[__remote.S.q.length - 1].id === f, { timeout: 3000 }, qBefore[0]).then(() => true).catch(() => false), 'coda riordinata trascinando');
  const qAfter = await pc.evaluate(() => __dj.Automix.queue.map((t) => t.id));
  ok(qAfter[qAfter.length - 1] === qBefore[0], 'ordine uguale sul PC');
  if (process.env.DBG) console.log('PCmaster?', await pc.evaluate(() => document.querySelector('#master').value), JSON.stringify(qBefore), JSON.stringify(qAfter));
  // togli
  const rm = await ph.evaluate(() => __remote.S.q[0].id); await ph.tap('#q [data-rm]'); await sleep(1500); // il percorso riempie il posto lasciato, ma non con lo stesso brano
  ok(await ph.evaluate((id) => __remote.S.q.length && !__remote.S.q.some((t) => t.id === id), rm), 'brano tolto dalla coda');
  // volume
  await ph.evaluate(() => { const v = document.querySelector('#vol'); v.value = 0.5; v.dispatchEvent(new Event('input')); });
  ok(await pc.waitForFunction(() => Math.abs(+document.querySelector('#master').value - 0.5) < 0.01, { timeout: 3000, polling: 100 }).then(() => true).catch(() => false), 'volume master dal telefono');
  if (process.env.DBG) console.log('after vol', await pc.evaluate(() => [document.querySelector('#master').value, typeof document.querySelector('#master').oninput]), await ph.evaluate(() => __remote.S.master));
  // ritmo e completo/parziale
  await ph.tap('[data-seg="pace"] [data-v="fast"]');
  ok(await pc.waitForFunction(() => document.querySelector('#amPace').value === 'fast', { timeout: 3000, polling: 100 }).then(() => true).catch(() => false), 'ritmo Veloce dal telefono');
  // switch ora: tieni premuto
  ok(await waitSt(() => __remote.S.am.plan && !__remote.S.am.tr, 8000), 'piano pronto per lo switch');
  await ph.evaluate(() => document.querySelector('#now').scrollIntoView({ block: 'center' })); await sleep(100); const nowBtn = await ph.$('#now'); const nb = await nowBtn.boundingBox();
  // registro, fotogramma per fotogramma, di quello che mostra il pulsante
  const rec = () => ph.evaluate(() => { const L = window.__log = []; const f = () => { if (window.__log !== L) return; const g = __remote.gear || {}, b = document.querySelector('#now'); L.push({ col: +b.style.getPropertyValue('--p') > .98 || /armed|mix/.test(b.className), t: document.querySelector('#nowT').textContent, s: document.querySelector('#nowSub').textContent, mix: document.querySelector('#now').classList.contains('mix'), v: g.vel || 0, a: g.ang || 0, n: g.n || 0, sp: g.sp || 0, b: g.bolts || 0, bar: g.bar || 0 }); requestAnimationFrame(f); }; f(); });
  const log = () => ph.evaluate(() => { const l = window.__log; window.__log = null; return l; });
  // il computer dice di no: il pulsante torna com'era
  await pc.evaluate(() => { window.__p = __dj.Automix.plan; __dj.Automix.plan = null; });
  await ph.touchscreen.touchStart(nb.x + nb.width / 2, nb.y + nb.height / 2); await sleep(700); await ph.touchscreen.touchEnd();
  await sleep(900); ok(await ph.evaluate(() => document.querySelector('#nowT').textContent === 'Switch ora'), 'switch rifiutato: il pulsante torna normale');
  await pc.evaluate(() => { if (!__dj.Automix.plan) __dj.Automix.plan = window.__p; }); await waitSt(() => __remote.S.am.plan, 4000);
  await ph.touchscreen.touchStart(nb.x + nb.width / 2, nb.y + nb.height / 2); await sleep(250); await ph.touchscreen.touchEnd();
  await sleep(600); ok(!(await pc.evaluate(() => !!__dj.Automix.trans)), 'tocco breve: nessuno switch');
  await rec();
  await ph.touchscreen.touchStart(nb.x + nb.width / 2, nb.y + nb.height / 2); await sleep(700); await ph.touchscreen.touchEnd();
  ok(await pc.waitForFunction(() => !!__dj.Automix.trans, { timeout: 5000, polling: 100 }).then(() => true).catch(() => false), 'tieni premuto: switch partito');
  ok(await waitSt(() => !!__remote.S.am.tr, 3000), 'il telefono vede la transizione');
  await ph.waitForFunction(() => document.querySelector('#now').classList.contains('mix') && !(__remote.S.am.tr && __remote.S.am.tr.wait > 0), { timeout: 30000 }).catch(() => {});
  await sleep(1500); await ph.screenshot({ path: '/tmp/rem_phone_trans.png' });
  {
    const l = await log(), i = l.findIndex((x) => x.col), after = l.slice(i), secs = after.map((x) => /tra (\d+) s/.exec(x.s)).filter(Boolean).map((m) => +m[1]);
    ok(i > 0 && after.every((x) => x.col) && after[after.length - 1].mix, `dal gesto al mix il pulsante resta colorato, non torna mai indietro (${after.filter((x) => !x.col).length} fotogrammi bianchi su ${after.length})`);
    ok(l.every((x, k) => !k || x.a >= l[k - 1].a - .01) && Math.max(...l.map((x) => x.v)) > 900 && Math.max(...l.slice(0, i).map((x) => x.n)) > 0, `asterisco: gira solo in avanti, accelera (max ${Math.round(Math.max(...l.map((x) => x.v)))} gradi/s) e fuma già mentre si tiene`);
    const wait = after.filter((x) => !x.mix), inMix = after.filter((x) => x.mix), arcs = (a) => a[a.length - 1].b - a[0].b;
    ok(arcs(l.slice(0, i + 1)) > 0 && arcs(wait) > 0 && arcs(inMix) > 0 && inMix.some((x) => x.sp) && inMix.every((x) => x.n), `scariche mentre si tiene (${arcs(l.slice(0, i + 1))}), in attesa (${arcs(wait)}) e nel mix (${arcs(inMix)}), dove il fumo resta`);
    const bars = inMix.map((x) => x.bar), stop = bars.filter((x, k) => k > 20 && x === bars[k - 1]).length;
    ok(bars.every((x, k) => !k || x >= bars[k - 1]) && stop < bars.length * .1, `barra del mix: scorre a ogni fotogramma, senza tornare indietro (${stop} fermi su ${bars.length})`);
    ok(secs.length && secs.every((x, k) => !k || x <= secs[k - 1]), 'conto alla rovescia: scende sempre, da ' + secs[0] + ' s');
  }
  // deck in onda non si sostituisce
  const air = await pc.evaluate(() => __dj.Automix.lead.id);
  const r = await ph.evaluate((d, id) => new Promise((res) => { const C = __remote.C, host = [...C.peers.keys()][0]; const o = C.opts.onMsg; C.opts.onMsg = (ev, p, f, v) => { if (ev === 'ack' && p.rid === 'zz') res(p); o(ev, p, f, v); }; C.send('cmd', { c: 'load', d, id, rid: 'zz' }, host); }), air, ids[3]);
  ok(r && !r.ok, 'deck in onda protetto: ' + (r && r.msg));
  // telefono ricarica la pagina: si ricollega
  await ph.reload(); ok(await ph.waitForFunction(() => window.__remote && __remote.S, { timeout: 10000 }).then(() => true).catch(() => false), 'ricollegato dopo il ricaricamento');
  // nuovo QR: il vecchio telefono perde il comando
  await pc.evaluate(() => __dj.Remote.rotate()); await sleep(1500);
  ok(await ph.evaluate(() => document.querySelector('#app').classList.contains('gone')), 'nuovo QR: il vecchio link non comanda più');
  // spegni
  await pc.evaluate(() => __dj.Remote.stop());
  const e2 = errs.filter((e) => !/favicon|ERR_FILE_NOT_FOUND|404/.test(e));
  console.log('ERRS', JSON.stringify(e2));
  console.log(fails.length ? `\n${fails.length} FALLITI` : '\nTUTTO OK');
  await b.close(); srv.kill('SIGTERM');
  process.exit(fails.length || e2.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
