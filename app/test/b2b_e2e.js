// B2B: due PC (Vega ospita, Marco entra col codice) sul server finto. Controlla ingresso col solo codice, collegamento
// diretto, deck C/D, SYNC a tempo col socio (errore di fase misurato sui due PC), coda jam condivisa (aggiungi,
// trascina, consiglio, togli, carica dalla jam), suonati in automatico, stanza piena, uscita.
// uso: node test/b2b_e2e.js [cartellaBrani]   (NOP2P=1 RT_DELAY=80: tutto dal server con ritardo)
const puppeteer = require('puppeteer-core'); const path = require('path'); const fs = require('fs'); const { spawn } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIR = process.argv[2] || '/tmp/sim', PORT = 8900 + Math.floor(Math.random() * 90);
(async () => {
  const srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'], env: process.env });
  await new Promise((r) => srv.stdout.once('data', r));
  const errs = [], fails = []; const ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails.push(m); };
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmb2b' + Date.now(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const files = fs.readdirSync(DIR).filter((f) => /\.(wav|mp3)$/.test(f)).slice(0, 8).map((f) => path.join(DIR, f));
  async function pcPage(name, tag) {
    const ctx = await b.createBrowserContext();
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(tag + ': ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ': ' + m.text()); });
    await p.evaluateOnNewDocument((port, nop2p, name) => { if (location.protocol !== 'http:') return; localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mmProfile', JSON.stringify({ name })); if (nop2p) window.RTCPeerConnection = undefined; }, PORT, !!process.env.NOP2P, name);
    await p.setViewport({ width: 1440, height: 900 });
    await p.goto(`http://127.0.0.1:${PORT}/app`);
    await (await p.$('#fileInput')).uploadFile(...files);
    await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 150000, polling: 500 }, n = files.length);
    await p.click('.tabs [data-tab="connect"]');  await p.click('.cn-b2b summary');
    return p;
  }
  var n;
  const [H, G] = await Promise.all([pcPage('Vega', 'host'), pcPage('Marco', 'guest')]);
  const wf = (p, fn, ms = 6000, ...a) => p.waitForFunction(fn, { timeout: ms, polling: 100 }, ...a).then(() => true).catch(() => false);
  // stanza
  ok(await H.$$eval('#tab-connect .bb-sec input', (x) => x.length) === 1, 'un solo campo: il codice');
  await H.type('#bbCode', 'v1ga'); await H.click('[data-cn="bHost"]');
  const code = await H.evaluate(() => __dj.B2B.state.S.code);
  ok(code === 'V1GA', 'codice scelto: ' + code);
  await G.type('#bbCode', 'v1ga');
  await G.screenshot({ path: '/tmp/b2b_codice.png' });
  await G.keyboard.press('Enter');
  ok(await wf(G, () => __dj.B2B.linked), 'Marco è nella jam col solo codice, senza conferme');
  ok(await wf(H, () => __dj.B2B.linked), 'Vega vede Marco');
  const lk = await wf(G, () => __dj.B2B.state.link === 'direct', 8000);
  if (!process.env.NOP2P) ok(lk, 'collegamento diretto WebRTC'); else ok(await G.evaluate(() => __dj.B2B.state.link) === 'relay', 'tutto dal server');
  ok(await G.evaluate(() => document.querySelector('#jamWho b').textContent) === 'Vega', 'Marco vede il nome di Vega nella barra');
  // terzo DJ: stanza piena
  const T = await (await b.createBrowserContext()).newPage();
  await T.evaluateOnNewDocument((port, nop2p) => { if (location.protocol !== 'http:') return; localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mmProfile', JSON.stringify({ name: 'Terzo' })); if (nop2p) window.RTCPeerConnection = undefined; }, PORT, !!process.env.NOP2P);
  await T.goto(`http://127.0.0.1:${PORT}/app`); await T.waitForFunction(() => window.__dj && __dj.B2B, { timeout: 20000 });
  await T.evaluate((c) => { document.querySelector('.tabs [data-tab="connect"]').click(); document.querySelector('#bbCode').value = c; document.querySelector('[data-cn="bJoin"]').click(); }, 'V1GA');
  ok(await wf(T, () => /piena/.test(document.querySelector('#tab-connect').textContent), 6000), 'terzo DJ: stanza già piena');
  await T.close();
  // Vega suona: Marco vede il deck C
  const tracks = await H.evaluate(() => __dj.lib.tracks.map((t) => ({ id: t.id, title: t.title, bpm: t.a.bpm })));
  const house = tracks.filter((t) => t.bpm > 118 && t.bpm < 130);
  console.log('     brani house', house.map((t) => t.title + ' ' + t.bpm.toFixed(1)).join(', '));
  await H.evaluate(async (id) => { const d = __dj.decks.A; await d.load(__dj.lib.tracks.find((t) => t.id === id)); d.play(); }, house[0].id);
  ok(await wf(G, (t) => { const e = document.querySelector('#deckC'); return e && e.classList.contains('playing') && e.querySelector('.title').textContent === t; }, 6000, house[0].title), 'deck C di Marco = deck A di Vega, in play');
  if (process.env.DBG) { console.log('G', await G.evaluate(() => JSON.stringify({ l: __dj.B2B.linked, link: __dj.B2B.state.link, rem: __dj.B2B.state.remote, p: __dj.B2B.state.partner && __dj.B2B.state.partner.id }))); console.log('H', await H.evaluate(() => JSON.stringify({ l: __dj.B2B.linked, p: __dj.B2B.state.partner && __dj.B2B.state.partner.id, A: !!__dj.decks.A.track, pl: __dj.decks.A.playing }))); }
  await sleep(1200);
  await G.screenshot({ path: '/tmp/b2b_guest.png' });
  // SYNC di Marco sul brano di Vega
  const gid = (house.find((t) => Math.abs(t.bpm - house[0].bpm) > 1) || house[1]).id;
  await G.evaluate(async (id) => { const d = __dj.decks.A; await d.load(__dj.lib.tracks.find((t) => t.id === id)); d.play(); }, gid);
  await sleep(800);
  if (process.env.DBG) console.log(await G.evaluate(() => { const B = __dj.B2B, d = __dj.decks.A; return JSON.stringify({ linked: B.linked, air: B.rAir(), a: !!d.a, other: d.other.playing, rem: Object.keys(B.state.remote) }); }));
  await G.click('#deckA .sync');
  ok(await G.evaluate(() => !!__dj.decks.A._b2b && __dj.decks.A.syncOn), 'SYNC di Marco agganciato a Vega');
  const effH = await H.evaluate(() => __dj.decks.A.effBpm()), effG = await G.evaluate(() => __dj.decks.A.a.bpm * __dj.decks.A.rateNow);
  ok(Math.abs(effH - effG) < 0.05, `stesso BPM: Vega ${effH.toFixed(2)} · Marco ${effG.toFixed(2)}`);
  // errore di fase vero: beat dei due PC allo stesso istante (stessa macchina, stesso orologio)
  const probe = (p) => p.evaluate(() => { const ctx = __dj.ctx, d = __dj.decks.A, ts = ctx.getOutputTimestamp(), ct = ctx.currentTime; const ep = performance.timeOrigin + ts.performanceTime + (ct - ts.contextTime) * 1000; return { beat: d.beatOf(d.posAt(ct)), ep, eff: d.a.bpm * d.rateAt(ct), mult: d._b2b ? d._b2b.mult : 1 }; });
  await sleep(2500);
  const errsMs = [];
  for (let i = 0; i < 12; i++) {
    const [h, g] = await Promise.all([probe(H), probe(G)]);
    const hb = h.beat + (g.ep - h.ep) / 60000 * h.eff, gb = g.beat * g.mult;
    let x = (gb - Math.floor(gb)) - (hb - Math.floor(hb)); if (x > 0.5) x -= 1; if (x < -0.5) x += 1;
    errsMs.push(x * 60000 / h.eff); await sleep(700);
  }
  const ae = errsMs.map(Math.abs).sort((a, b) => a - b);
  console.log('     fase Marco-Vega (ms):', errsMs.map((x) => x.toFixed(1)).join(' '));
  ok(ae[Math.floor(ae.length * 0.9)] < 15, `a tempo col socio: errore p90 ${ae[Math.floor(ae.length * 0.9)].toFixed(1)} ms`);
  // Vega cambia tempo: Marco segue
  await H.evaluate(() => { const d = __dj.decks.A; d.rateNow = 1.02; d.setRate(1.02); });
  await sleep(2500);
  const effH2 = await H.evaluate(() => __dj.decks.A.effBpm()), effG2 = await G.evaluate(() => __dj.decks.A.a.bpm * __dj.decks.A.rateNow);
  ok(Math.abs(effH2 - effG2) < 0.08, `Vega +2%: Marco segue (${effH2.toFixed(2)} / ${effG2.toFixed(2)})`);
  // coda jam
  await G.evaluate((ids) => ids.forEach((id) => __dj.B2B.addTrack(__dj.lib.tracks.find((t) => t.id === id))), tracks.slice(0, 3).map((t) => t.id));
  await H.evaluate((ids) => ids.forEach((id) => __dj.B2B.addTrack(__dj.lib.tracks.find((t) => t.id === id))), tracks.slice(3, 6).map((t) => t.id));
  ok(await wf(H, () => __dj.B2B.state.jam.length === 6) && await wf(G, () => __dj.B2B.state.jam.length === 6), 'coda jam con 6 brani su tutti e due');
  const jh = await H.evaluate(() => __dj.B2B.state.jam.map((x) => x.j + ':' + x.by)), jg = await G.evaluate(() => __dj.B2B.state.jam.map((x) => x.j + ':' + x.by));
  ok(JSON.stringify(jh) === JSON.stringify(jg), 'stessa coda e stesso autore: ' + jh.map((x) => x.split(':')[1]).join(', '));
  await G.evaluate(() => __dj.Connect.render()); await H.evaluate(() => __dj.Connect.render());
  ok(await G.$$eval('#bbJam .bb-ji .mm-av', (x) => x.length) === 6, 'avatar di chi ha aggiunto');
  ok(await G.$$eval('#bbJam .bb-ja', (x) => x.length) === 6, '"ce l\'ho": pulsanti A/B sui brani in libreria');
  // Marco trascina il primo in fondo
  const before = await G.evaluate(() => __dj.B2B.state.jam.map((x) => x.j));
  await G.evaluate(() => document.querySelector('#bbJam .bb-ji').scrollIntoView({ block: 'center' })); await sleep(150);
  const hs = await G.$$('#bbJam .bb-h'); const b1 = await hs[0].boundingBox(), b2 = await hs[hs.length - 1].boundingBox();
  await G.mouse.move(b1.x + 5, b1.y + 5); await G.mouse.down(); const low = Math.min(b2.y + 9, 880); for (let i = 1; i <= 12; i++) await G.mouse.move(b1.x + 5, b1.y + 5 + (low - b1.y - 5) * i / 12); await sleep(900); await G.mouse.up();
  ok(await wf(H, (f) => { const j = __dj.B2B.state.jam; return j[j.length - 1].j === f; }, 4000, before[0]), 'Marco riordina trascinando: Vega vede il nuovo ordine');
  // consiglio: deve esserci, ed essere discreto (un pulsante piccolo)
  const sug = await G.evaluate(() => { const s = __dj.B2B.suggest(); return s && { t: s.it.title, to: s.to, g: s.g }; });
  console.log('     consiglio:', JSON.stringify(sug));
  if (sug) {
    await G.evaluate(() => __dj.Connect.render());
    const bb = await G.evaluate(() => { const e = document.querySelector('#bbJam .bb-sg'); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { width: r.width, height: r.height }; }); const btn = !!bb; ok(btn, 'freccia del consiglio sul brano');
    if (btn) { ok(bb.width <= 24 && bb.height <= 24, `freccia piccola (${bb.width}×${bb.height})`); await G.evaluate(() => document.querySelector('#bbJam .bb-sg').click()); ok(await wf(H, (t, to) => __dj.B2B.state.jam.filter((x) => !x.played)[to].title === t, 4000, sug.t, sug.to), 'consiglio applicato con un tocco'); }
  } else ok(true, 'ordine già buono: nessun consiglio');
  await G.evaluate(() => __dj.Connect.render()); await sleep(300);
  await G.screenshot({ path: '/tmp/b2b_jam.png', clip: { x: 1020, y: 330, width: 420, height: 570 } });
  // togli
  await G.click('#bbJam .bb-ji [data-cn="bRm"]'); ok(await wf(H, () => __dj.B2B.state.jam.length === 5), 'brano tolto: anche da Vega');
  // carica dalla jam sul deck B di Vega
  await H.evaluate(() => __dj.Connect.render());
  await H.click('#bbJam [data-cn="bLoad"][data-d="B"]'); ok(await wf(H, () => !!__dj.decks.B.track), 'Vega carica dalla jam sul deck B');
  // suonati: il brano di Vega in onda per 20 s
  await H.evaluate(() => { const d = __dj.decks.A, t = d.track; __dj.B2B.jamDo({ op: 'add', j: 'zz1', item: { j: 'zz1', title: t.title, artist: t.artist, bpm: 120, key: '8A', kc: '#fff', by: 'Vega' } }); });
  ok(await wf(G, () => __dj.B2B.state.jam.some((x) => x.j === 'zz1' && x.played), 26000), 'brano in onda da 20 s segnato "suonato" per tutti e due');
  // profilo: Marco cambia nome, Vega lo vede
  await G.evaluate(() => __dj.Profile.save({ name: 'Marco B' }));
  ok(await wf(H, () => document.querySelector('#jamWho b').textContent === 'Marco B'), 'nome aggiornato al volo');
  // Marco esce
  await G.evaluate(() => __dj.B2B.click('bLeave'));
  ok(await wf(H, () => !__dj.B2B.linked && !document.body.classList.contains('b2b-on')), 'Marco esce: da Vega tornano due deck');
  ok(await G.evaluate(() => !__dj.decks.A._b2b), 'SYNC remoto sganciato');
  const e2 = errs.filter((e) => !/favicon|404/.test(e));
  console.log('ERRS', JSON.stringify(e2));
  console.log(fails.length ? `\n${fails.length} FALLITI` : '\nTUTTO OK');
  await b.close(); srv.kill('SIGTERM'); process.exit(fails.length || e2.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
