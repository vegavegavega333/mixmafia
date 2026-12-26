// B2B: in che ordine suona l'Automix in due, e la luce che lo segue sui quattro deck.
// uso: node test/jam_ordine.js [cartellaBrani]
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), DIR = process.argv[2] || '/tmp/sim', PORT = 9200 + Math.floor(Math.random() * 90);
(async () => {
  const srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => srv.stdout.once('data', r));
  process.on('exit', () => srv.kill()); const errs = [], fails = [], ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails.push(m); };
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const all = fs.readdirSync(DIR).filter((f) => /\.(wav|mp3)$/.test(f)).map((f) => path.join(DIR, f));
  const AV = fs.readFileSync(path.join(__dirname, '../src/avatars.js'), 'utf8').match(/data:image\/[^"]+/g); // una foto per uno: quelle a caso ogni tanto sono uguali
  const pc = async (name, files) => {
    const p = await (await b.createBrowserContext()).newPage(); p.on('pageerror', (e) => errs.push(name + ': ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(name + ': ' + m.text()); });
    await p.evaluateOnNewDocument((port, name, photo) => { if (location.protocol !== 'http:') return; localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mmProfile', JSON.stringify({ name, photo, dirty: true })); }, PORT, name, AV[name === 'Vega' ? 0 : 1]);
    await p.evaluateOnNewDocument(() => { const R = window.RTCPeerConnection; window.__pc = []; window.RTCPeerConnection = function (...a) { const c = new R(...a); __pc.push(c); return c; }; window.RTCPeerConnection.prototype = R.prototype; }); // per far cadere il collegamento
    await p.setViewport({ width: 1536, height: 730 }); await p.goto(`http://127.0.0.1:${PORT}/app`); await (await p.$('#fileInput')).uploadFile(...files);
    await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 150000, polling: 300 }, files.length); return p;
  };
  const [H, G] = await Promise.all([pc('Vega', all.slice(0, 4)), pc('Marco', all.slice(4, 8))]);
  const wf = (p, fn, ms = 6000, ...a) => p.waitForFunction(fn, { timeout: ms, polling: 50 }, ...a).then(() => true, () => false), css = (p, q, k) => p.evaluate((q, k) => getComputedStyle(document.querySelector(q))[k], q, k);
  for (const [p, k] of [[H, 'bHost'], [G, 'bJoin']]) { await p.click('.tabs [data-tab="connect"]'); await p.click('.cn-b2b summary'); await p.type('#bbCode', '1234'); await p.click(`[data-cn="${k}"]`); await sleep(300); }
  await wf(H, () => __dj.B2B.state.link === 'direct' && __dj.decks.D, 10000); await wf(G, () => __dj.decks.D);
  // Automix in due (Vega, 26/12): prima i brani già sui deck, di uno e poi dell'altro, poi la coda nell'ordine in cui è stata riempita, ognuno sulla console di chi l'ha messo
  const shot = async (p, n) => { if (process.env.SHOT) await p.screenshot({ path: path.join(process.env.SHOT, n + '.png') }); };
  for (const p of [H, G]) await p.evaluate(async () => { document.querySelector('#amLen').value = '8'; await __dj.decks.A.load(__dj.lib.tracks[0]); await __dj.decks.B.load(__dj.lib.tracks[1]); });
  const add = async (p, i) => { await p.evaluate((i) => __dj.Automix.add(__dj.lib.tracks[i]), i); await sleep(250); }; await add(G, 2); await add(H, 2); await add(H, 3);
  ok(await H.evaluate(() => [...document.querySelectorAll('#amJam .bb-ji')].map((e) => e.querySelector('.bb-jt span').textContent + (e.querySelector('.mm-av') ? '*' : '')).join()) === 'Caricato da Marco*,Caricato da Vega*,Caricato da Vega*', 'ogni brano in coda ha la foto e il nome di chi l\'ha messo');
  await H.evaluate(() => __dj.Automix.start()); await sleep(1200); await G.evaluate(() => __dj.Automix.start()); await H.evaluate(() => document.querySelector('.tabs [data-tab="automix"]').click());
  const seq = [], edge = new Set(); for (let t0 = Date.now(); seq.length < 7 && Date.now() - t0 < 170000;) {
    const s = (p) => p.evaluate(() => { const A = __dj.Automix, O = A.lead, tr = A.trans || __dj.Jam.trans, now = __dj.decks.A.ch.autoGain.context.currentTime; if (A.on && A.plan && !A.trans && O && !O.remote && A.plan.mode !== 'now' && O.beatOf(O.pos) > 6) A.mixNow(); const e = [...document.querySelectorAll('.mo-edge')].map((x) => x.parentNode.id.slice(4)); return { lead: O && O.id, t: O && O.track && O.track.title, mix: !!tr, half: tr && now > (tr.tStart + tr.tEnd) / 2, e, from: tr && tr.O.id + tr.I.id }; });
    const [h] = await Promise.all([s(H), s(G)]); if (h.half && h.e.length === 2 && !edge.has(h.from)) { edge.add(h.from); if (h.e.slice().sort().join('') !== [...h.from].sort().join('')) edge.add('sbagliata'); await shot(H, 'mix-' + h.from); }
    if (!h.mix && h.lead && (!seq.length || seq[seq.length - 1].id !== h.lead)) { seq.push(h.lead && { id: h.lead, t: h.t }); await shot(H, 'onda-' + seq.length + h.lead); } await sleep(100);
  }
  const N = await Promise.all([H, G].map((p) => p.evaluate(() => __dj.lib.tracks.map((t) => t.title)))), want = [N[0][0], N[0][1], N[1][0], N[1][1], N[1][2], N[0][2], N[0][3]]; console.log('     ' + seq.map((x) => x.id + ' ' + x.t).join('  >  '));
  ok(seq.map((x) => x.t).join() === want.join(), 'prima i quattro già sui deck, poi la coda in ordine'); ok(seq.map((x) => ('AB'.includes(x.id) ? 'V' : 'M')).join('') === 'VVMMMVV', 'ognuno sulla console di chi l\'ha messo');
  ok(edge.size >= 5 && !edge.has('sbagliata'), 'la luce attorno ai riquadri segue tutti i passaggi: ' + [...edge].join(' '));
  ok(!errs.length, 'nessun errore ' + errs.join(' | ')); await b.close(); srv.kill(); console.log(fails.length ? 'FALLITO: ' + fails.join(' / ') : 'TUTTO OK'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
