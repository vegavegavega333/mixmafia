// B2B: ogni comando dato dal PC del socio deve suonare sul PC di chi ha il disco. Marco ha una Prime 2 finta e sceglie la riga dei dischi di Vega:
// tasti, piatto, pad, manopole, crossfader, tastiera e mouse; poi tutti e due sullo stesso deck, e il collegamento che cade a tasto premuto.
// uso: node test/jam_comandi.js [cartellaBrani]
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), DIR = process.argv[2] || '/tmp/sim', PORT = 9300 + Math.floor(Math.random() * 90);
(async () => {
  const srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((r) => srv.stdout.once('data', r)); process.on('exit', () => srv.kill());
  const errs = [], fails = [], ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails.push(m); };
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const all = ['house1', 'house2', 'house3', 'reg1'].map((f) => path.join(DIR, f + '.wav'));
  const pc = async (name, files) => {
    const p = await (await b.createBrowserContext()).newPage(); p.on('pageerror', (e) => errs.push(name + ': ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(name + ': ' + m.text()); });
    await p.evaluateOnNewDocument((port, name) => {
      if (location.protocol !== 'http:') return; localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mmProfile', JSON.stringify({ name, dirty: true }));
      const i = { id: 'IN', name: 'PRIME 2', state: 'connected', onmidimessage: null, open: async () => { } }; window.LED = {}; const o = { id: 'OUT', name: 'PRIME 2', state: 'connected', open: async () => { }, send: (m) => { LED[m[0] + '/' + m[1]] = m[2]; } };
      const acc = { inputs: new Map([['IN', i]]), outputs: new Map([['OUT', o]]), onstatechange: null }; navigator.requestMIDIAccess = async () => acc;
      window.S = (...m) => i.onmidimessage({ data: new Uint8Array(m) }); window.hit = (st, n) => { S(st, n, 127); S(st - 16, n, 0); };
    }, PORT, name);
    await p.setViewport({ width: 1536, height: 730 }); await p.goto(`http://127.0.0.1:${PORT}/app`); await (await p.$('#fileInput')).uploadFile(...files);
    await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 150000, polling: 300 }, files.length); return p;
  };
  const [V, M] = await Promise.all([pc('Vega', all.slice(0, 2)), pc('Marco', all.slice(2))]);
  const wf = (p, fn, ms = 4000, ...a) => p.waitForFunction(fn, { timeout: ms, polling: 30 }, ...a).then(() => true, () => false);
  const E = (p, f, ...a) => p.evaluate(f, ...a);
  await E(V, async () => { await __dj.decks.A.load(__dj.lib.tracks[0]); await __dj.decks.B.load(__dj.lib.tracks[1]); });
  for (const [p, k] of [[V, 'bHost'], [M, 'bJoin']]) { await p.click('.tabs [data-tab="connect"]'); await p.click('.cn-b2b summary'); await p.type('#bbCode', '1234'); await p.click(`[data-cn="${k}"]`); await sleep(300); }
  ok(await wf(M, () => __dj.B2B.state.link === 'direct' && __dj.decks.D && __dj.decks.C.buffer && __dj.decks.D.buffer, 15000), 'collegati, Marco vede i due dischi di Vega');
  const nm = (p) => E(p, () => [...['A', 'B', 'C', 'D'].map((x) => document.querySelector(`#deck${x} .jd-nm`).textContent), ...['A', 'B', 'C', 'D'].map((x) => getComputedStyle(document.querySelector(`.ch[data-ch=${x}]`), '::before').content.replace(/"/g, '')), ...['A', 'B', 'C', 'D'].map((x) => document.querySelector('#wave' + x).parentNode.querySelector('.jd-tag span').textContent)].join());
  const W = (a, z) => Array(3).fill(`${a} 1,${a} 2,${z} 1,${z} 2`).join(); ok(await nm(V) === W('Vega', 'Marco') && await nm(M) === W('Marco', 'Vega'), 'nomi sui deck, sul mixer e sulle onde: ' + await nm(M));

  // ---------- la console di Marco sui dischi di Vega ----------
  await E(M, async () => { await __dj.Midi.init(true); __dj.Midi.soft = false; }); await sleep(200);
  await E(M, () => { S(0x92, 28, 127); hit(0x9F, 7); S(0x82, 28, 0); }); ok(await wf(M, () => __dj.Jam.bank && document.querySelector('#jamWho .on').textContent === 'Vega'), 'SHIFT + VIEW passa ai dischi di Vega');
  ok(await E(M, () => document.querySelector('#deckC').classList.contains('slim') && document.querySelector('#deckA').classList.contains('mini')), 'e la sua riga si apre');
  const D = { A: 0, B: 1 }, note = (d, n, v = 127) => E(M, (a, n, v) => S(a - (v ? 0 : 16), n, v), 0x92 + D[d], n, v), tap = async (d, n) => { await note(d, n); await note(d, n, 0); }, cc = (ch, n, v) => E(M, (c, n, v) => S(c, n, v), ch, n, v);
  const chk = async (m, f, ...a) => ok(await wf(V, f, 4000, ...a), m), mine = () => E(M, () => { const A = __dj.decks.A, B = __dj.decks.B; return !A.track && !B.track && !A.playing && !B.playing; });
  await tap('A', 10); await chk('play', () => __dj.decks.A.playing && __dj.decks.A.ch.level() >= 0); await tap('B', 10); await chk('play sull\'altro', () => __dj.decks.B.playing);
  ok(await wf(M, () => LED[0x92 + '/' + 10] === 127), 'la luce di PLAY segue il disco di Vega'); ok(await wf(M, () => LED[0xB0 + '/' + 10] > 14), 'e la barra del livello');
  await tap('B', 8); await chk('sync', () => __dj.decks.B.syncOn || Math.abs(__dj.decks.B.rateNow - 1) > 1e-4 || Math.abs(__dj.decks.A.a.bpm - __dj.decks.B.a.bpm) < 0.2);
  await tap('A', 15); await chk('pad 1, hot cue', () => __dj.decks.A.hot[0] != null); await note('A', 28); await tap('A', 15); await note('A', 28, 0); await chk('SHIFT + pad la cancella', () => __dj.decks.A.hot[0] == null);
  await tap('A', 39); await chk('loop', () => !!__dj.decks.A.loop); ok(await wf(M, () => LED[0x92 + '/' + 39] === 127), 'con la sua luce'); await tap('A', 38); await chk('loop fuori', () => !__dj.decks.A.loop);
  let x = await E(V, () => { const h = __dj.Hands.S.A; return { l: h.loop, f: h.fx.sel, r: h.roll }; });
  await cc(0xB2, 32, 1); await chk('rotella del loop', (l) => __dj.Hands.S.A.loop === l + 1, x.l);
  await tap('A', 13); await note('A', 17); await chk('pad in modo ROLL tenuto', () => !!__dj.decks.A._roll); await note('A', 17, 0); await chk('e lasciato', () => !__dj.decks.A._roll); await tap('A', 11);
  await cc(0xB4, 33, 1); await chk('rotella degli effetti', (f) => __dj.Hands.S.A.fx.sel !== f, x.f); ok(await wf(M, () => { const p = document.querySelector('.fxpop:not([hidden])'); return p && p.querySelectorAll('[data-i]').length > 10; }), 'si apre l\'elenco sul deck di Vega');
  await E(M, () => S(0x94, 6, 127)); await chk('effetto acceso', () => __dj.Hands.S.A.fx.on); await sleep(500); await E(M, () => S(0x84, 6, 0)); await chk('e spento', () => !__dj.Hands.S.A.fx.on);
  await cc(0xB4, 4, 110); await chk('quantità dell\'effetto', () => Math.abs(__dj.Hands.S.A.fx.amt - 110 / 127) < 0.02 || __dj.Hands.S.A.fx.amt > 0.6);
  for (const [k, n] of [['trim', 3], ['hi', 4], ['mid', 6], ['low', 8], ['filter', 11]]) { await cc(0xB0, n, 32); await chk('manopola ' + k, (k) => +document.querySelector(`.ch[data-ch=A] [data-k=${k}]`).dataset.v < -0.4, k); await cc(0xB0, n, 64); await chk(k + ' torna al centro', (k) => +document.querySelector(`.ch[data-ch=A] [data-k=${k}]`).dataset.v === 0, k); }
  await E(M, () => { for (let v = 127; v >= 40; v--) S(0xB0, 14, v); }); await chk('fader, fino in fondo alla corsa', () => Math.abs(+document.querySelector('.ch[data-ch=A] .fader').value - 40 / 127) < 0.01); await cc(0xB0, 14, 127);
  await cc(0xBF, 14, 0); await chk('crossfader', () => +document.querySelector('#xfader').value < 0.02); await cc(0xBF, 14, 64); await chk('crossfader al centro', () => Math.abs(+document.querySelector('#xfader').value - 0.5) < 0.02);
  await E(M, () => { S(0xB2, 0x1F, 90); S(0xB2, 0x4B, 0); }); await chk('pitch', () => Math.abs(__dj.decks.A.rateNow - 1) > 0.005); await E(M, () => { S(0xB2, 0x1F, 64); S(0xB2, 0x4B, 0); }); await chk('pitch al centro', () => Math.abs(__dj.decks.A.rateNow - 1) < 0.002);
  const kl = await E(V, () => document.querySelector('#deckA .kl').outerHTML); x = await E(V, () => __dj.decks.A.pos); await tap('A', 7); await chk('salto avanti', (x) => __dj.decks.A.pos > x + 1.5, x); await tap('A', 6); await tap('A', 34); await chk('tonalità bloccata', (k) => __dj.B2B && document.querySelector('#deckA .kl').outerHTML !== k, kl);
  await note('A', 30); await chk('spinta del tempo tenuta', () => Math.abs(__dj.decks.A.rateNow - 1) > 0.01 || !!__dj.decks.A._jogBase); await note('A', 30, 0); await chk('e lasciata', () => Math.abs(__dj.decks.A.rateNow - 1) < 0.003);
  await note('A', 1); await chk('CENSOR tenuto', () => !!__dj.decks.A._cen); await sleep(200); await note('A', 1, 0); await chk('e lasciato', () => !__dj.decks.A._cen && __dj.decks.A.playing);
  // piatto: 1000 tacche per giro, un giro intero avanti con la mano sopra
  await note('A', 33); await chk('mano sul piatto: il disco di Vega si ferma', () => !!__dj.decks.A.scr); const p0 = await E(V, () => __dj.decks.A.pos);
  await E(M, async () => { let q = 8000; for (let i = 0; i <= 50; i++) { S(0xB2, 0x37, q >> 7); S(0xB2, 0x4D, q & 127); q += 20; await new Promise((r) => setTimeout(r, 6)); } }); await sleep(250); const p1 = await E(V, () => __dj.decks.A.pos);
  ok(p1 - p0 > 1.2 && p1 - p0 < 2.4, `scratch: un giro sposta il disco di un giro (${(p1 - p0).toFixed(2)} s)`); await note('A', 33, 0); await chk('lasciato, riparte', () => !__dj.decks.A.scr && __dj.decks.A.playing);
  await E(M, async () => { let q = 9000; for (let i = 0; i <= 30; i++) { S(0xB2, 0x37, q >> 7); S(0xB2, 0x4D, q & 127); q += 25; await new Promise((r) => setTimeout(r, 6)); } }); await chk('bordo del piatto: spinge soltanto', () => __dj.decks.A.playing && !__dj.decks.A.scr);
  // mentre suona CUE non ferma niente (protezione del set), come sulla propria console
  await note('B', 9); await note('B', 9, 0); await sleep(200); await chk('CUE su un disco che suona non lo ferma', () => __dj.decks.B.playing); ok(await wf(M, () => /Vega 2.*pausa/.test(document.querySelector('#toast,.toast').textContent)), 'e Marco legge perché');
  await tap('B', 10); await chk('pausa', () => !__dj.decks.B.playing); await tap('B', 9); await sleep(150); await note('B', 9); await chk('CUE tenuto suona', () => __dj.decks.B.playing); await note('B', 9, 0); await chk('lasciato, torna', () => !__dj.decks.B.playing);
  ok(await mine(), 'i dischi di Marco non si sono mossi');

  // ---------- tastiera e mouse ----------
  await E(M, () => document.activeElement && document.activeElement.blur()); await M.keyboard.press('.'); await chk('tastiera: play del suo B', () => __dj.decks.B.playing); await M.keyboard.press('.'); await chk('e pausa', () => !__dj.decks.B.playing);
  await M.keyboard.press('ArrowUp'); ok(await wf(M, () => !__dj.Jam.bank), 'freccia su: Marco torna ai suoi'); await M.keyboard.press('ArrowDown'); ok(await wf(M, () => __dj.Jam.bank), 'freccia giù: di nuovo quelli di Vega');
  await E(M, () => { const s = document.querySelector('#xfaderJ'); s.value = 0.9; s.oninput(); }); await chk('crossfader a schermo', () => Math.abs(+document.querySelector('#xfader').value - 0.9) < 0.01);
  await E(V, () => { const s = document.querySelector('#xfader'); s.value = 0.5; s.dispatchEvent(new Event('input')); }); ok(await wf(M, () => Math.abs(+document.querySelector('#xfaderJ').value - 0.5) < 0.01), 'e Marco vede quello di Vega');
  await E(M, () => __dj.setLibView('shared')); ok(await wf(M, () => document.querySelectorAll('#libBody tr.trk').length === 4), 'Libreria condivisa: i brani di tutti e due'); await E(M, () => document.querySelector('#sideNav [data-lv=all]').click()); ok(await wf(M, () => document.querySelectorAll('#libBody tr.trk').length === 2), 'Tutti i brani: solo i suoi');
  await E(M, () => document.querySelector('#libBody tr.trk [data-act=B]').click()); ok(await wf(V, () => __dj.decks.B.track && __dj.decks.B.track.peer && __dj.decks.B.buffer, 25000) && await E(M, () => !__dj.decks.B.track), 'il tasto B della libreria carica sul B di Vega');

  // ---------- tutti e due sullo stesso disco ----------
  await E(V, () => { if (!__dj.decks.A.playing) __dj.decks.A.play(); }); await sleep(300);
  await Promise.all([E(M, async () => { for (let i = 0; i < 60; i++) { S(0xB0, 11, 64 + i); await new Promise((r) => setTimeout(r, 8)); } }), E(V, async () => { for (let i = 0; i < 60; i++) { __dj.Midi.cont('low', __dj.decks.A, 'A', 0.5 - i / 120); await new Promise((r) => setTimeout(r, 8)); } })]);
  await chk('Marco filtra mentre Vega toglie i bassi, sullo stesso disco', () => +document.querySelector('.ch[data-ch=A] [data-k=filter]').dataset.v > 0.9 && +document.querySelector('.ch[data-ch=A] [data-k=low]').dataset.v < -0.9);
  ok(await wf(M, () => +document.querySelector('.ch[data-ch=C] [data-k=low]').dataset.v < -0.9), 'e ognuno vede la mano dell\'altro');
  await E(V, () => { __dj.Jam.sel(true); }); ok(await wf(V, () => __dj.Jam.bank), 'Vega può stare sui dischi di Marco mentre Marco è sui suoi'); await E(V, () => __dj.Jam.sel(false));
  await M.click('[data-bank="0"]'); await E(M, async () => { await __dj.decks.A.load(__dj.lib.tracks[0]); hit(0x92, 10); }); ok(await wf(M, () => __dj.decks.A.playing), 'tornato sui suoi, la console comanda i suoi');

  // ---------- il collegamento cade a tasto premuto ----------
  await M.click('[data-bank="1"]'); await note('A', 33); await chk('mano sul piatto', () => !!__dj.decks.A.scr); await E(M, () => S(0x94, 6, 127)); await chk('ed effetto tenuto', () => __dj.Hands.S.A.fx.on);
  await sleep(600); // sotto i 400 ms sarebbe un tocco, che lascia l'effetto acceso
  await M.close(); ok(await wf(V, () => !__dj.decks.A.scr && !__dj.Hands.S.A.fx.on && __dj.decks.A.playing, 40000), 'Marco sparisce: il disco di Vega riparte da solo');
  ok(!errs.length, 'nessun errore ' + errs.join(' | ')); await b.close(); console.log(fails.length ? 'FALLITO: ' + fails.join(' / ') : 'jam_comandi: ok'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
