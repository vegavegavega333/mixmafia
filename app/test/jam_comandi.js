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
  await E(M, () => { S(0x92, 28, 127); hit(0x9F, 7); S(0x82, 28, 0); }); ok(await wf(M, () => __dj.Jam.deck('A').id === 'C' && __dj.Jam.deck('B').id === 'B'), 'SHIFT sinistro + VIEW: il lato sinistro passa a Vega 1, il destro resta'); await E(M, () => { S(0x93, 28, 127); hit(0x9F, 7); S(0x83, 28, 0); }); ok(await wf(M, () => __dj.Jam.bank), 'e con quello destro anche l\'altro');
  ok(await E(M, () => document.querySelector('#deckC').classList.contains('slim') && document.querySelector('#deckA').classList.contains('mini')), 'e la sua riga si apre');
  const D = { A: 0, B: 1 }, note = (d, n, v = 100) => /* non 127: è il valore delle luci, e una luce appena mandata che torna uguale viene scartata come eco */ E(M, (a, n, v) => S(a - (v ? 0 : 16), n, v), 0x92 + D[d], n, v), tap = async (d, n) => { await note(d, n); await note(d, n, 0); }, cc = (ch, n, v) => E(M, (c, n, v) => S(c, n, v), ch, n, v);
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
  // un brano va sul deck di chi ce l'ha, e quel lato della console lo segue
  const rowOf = (n) => E(M, (n) => { const L = [...document.querySelectorAll('#libBody tr.trk')], r = L.filter((x) => x.classList.contains('peer') === (n === 'suo')); return [r.length, r.length && getComputedStyle(r[0].querySelector('[data-act=B]'), '::after').content]; }, n), load = (peer, act) => E(M, (p, act) => document.querySelector(`#libBody tr.trk${p ? '.peer' : ':not(.peer)'} [data-act=${act}]`).click(), peer, act);
  await load(false, 'B'); ok(await wf(M, () => __dj.decks.B.buffer && __dj.decks.B.track && !__dj.decks.B.track.peer && __dj.Jam.deck('B').id === 'B' && __dj.Jam.deck('A').id === 'C', 25000), 'un brano di Marco va sul suo B e solo quel lato torna a lui');
  await E(M, () => __dj.setLibView('shared')); await wf(M, () => document.querySelectorAll('#libBody tr.peer').length === 2); let rw = await rowOf('suo'), rm = await rowOf('mio'); ok(rw[0] === 2 && rw[1] === '"D"' && rm[1] === 'none', 'in libreria i tasti dicono dove va: ' + rw + ' ' + rm);
  await load(true, 'B'); ok(await wf(M, () => __dj.Jam.deck('B').id === 'D') && await wf(V, () => __dj.decks.B.track && __dj.decks.B.buffer), 'un brano di Vega va su Vega 2 e il lato destro lo segue');

  // ---------- tutti e due sullo stesso disco ----------
  await E(V, () => { if (!__dj.decks.A.playing) __dj.decks.A.play(); }); await sleep(300);
  await Promise.all([E(M, async () => { for (let i = 0; i < 60; i++) { S(0xB0, 11, 64 + i); await new Promise((r) => setTimeout(r, 8)); } }), E(V, async () => { for (let i = 0; i < 60; i++) { __dj.Midi.cont('low', __dj.decks.A, 'A', 0.5 - i / 120); await new Promise((r) => setTimeout(r, 8)); } })]);
  await chk('Marco filtra mentre Vega toglie i bassi, sullo stesso disco', () => +document.querySelector('.ch[data-ch=A] [data-k=filter]').dataset.v > 0.9 && +document.querySelector('.ch[data-ch=A] [data-k=low]').dataset.v < -0.9);
  ok(await wf(M, () => +document.querySelector('.ch[data-ch=C] [data-k=low]').dataset.v < -0.9), 'e ognuno vede la mano dell\'altro');
  await E(V, () => { __dj.Jam.sel(true); }); ok(await wf(V, () => __dj.Jam.bank), 'Vega può stare sui dischi di Marco mentre Marco è sui suoi'); await E(V, () => __dj.Jam.sel(false));
  await E(M, () => { __dj.FxPop.peek(__dj.decks.C, 'fx', 6000); }); const aperto = await E(M, () => !!document.querySelector('.fxpop:not([hidden])')); await M.click('#deckA .title'); ok(aperto && await E(M, () => !document.querySelector('.fxpop:not([hidden])')), 'elenco aperto dalla rotella: un clic altrove lo chiude'); await M.click('#deckB .title'); await E(M, async () => { await __dj.decks.A.load(__dj.lib.tracks[0]); hit(0x92, 10); }); ok(await wf(M, () => __dj.decks.A.playing), 'tornato sui suoi, la console comanda i suoi');

  // ---------- il deck che tocchi è quello che suoni, un lato per volta ----------
  const sides = () => E(M, () => __dj.Jam.deck('A').id + __dj.Jam.deck('B').id), at = async (q) => { const h = await M.$(q), r = await h.boundingBox(); await M.mouse.move(r.x + r.width / 2, r.y + r.height / 2); };
  await E(M, async () => { __dj.Midi.soft = true; await __dj.decks.B.load(__dj.lib.tracks[1]); if (!__dj.decks.B.playing) __dj.decks.B.play(); }); if (!await E(V, () => __dj.decks.A.playing)) await E(V, () => __dj.decks.A.play()); await sleep(400);
  ok(await sides() === 'AB' && !await M.$('[data-bank]'), 'in alto non c\'è più niente da scegliere');
  await M.click('#deckC .title'); ok(await sides() === 'CB', 'toccato Vega 1: il lato sinistro è suo, il destro resta di Marco'); await sleep(700);
  ok(await E(M, () => ['A', 'B', 'C', 'D'].map((x) => +document.querySelector('#deck' + x).classList.contains('mano')).join('') === '0110' && !document.querySelector('#deckC').matches('.mini') && !document.querySelector('#deckB').matches('.mini') && document.querySelector('.console').scrollHeight <= document.querySelector('.console').clientHeight + 1), 'i due deck scelti sono aperti ed evidenziati, uno per riga');
  for (const [q, want, m] of [['.ch[data-ch=D] .knob', 'CD', 'una manopola del mixer'], ['.ch[data-ch=A] .knob', 'AD', 'e l\'altra'], ['#deckC .disc', 'CD', 'il disco'], ['#waveB', 'CB', 'l\'onda'], ['#deckA .cue', 'AB', 'un tasto di un deck ridotto']]) { await M.click(q); ok(await sides() === want, 'si sceglie anche toccando ' + m); await sleep(120); }
  await sleep(500); ok(await E(M, () => document.querySelector('#deckA').matches('.mini')), 'e quel deck non si sposta sotto il dito');
  await E(V, () => { const b = document.querySelector('#deckC .pad'); b.click(); }); ok(await sides() === 'AB', 'quello che tocca Vega non cambia la scelta di Marco');
  // toccando un deck ridotto quello si apre e i riquadri si spostano: l'elenco degli effetti non deve aprirsi sotto il mouse fermo
  const pop = () => E(M, () => !!document.querySelector('.fxpop:not([hidden])')); let pops = 0; for (const x of ['C', 'A', 'D', 'B', 'C', 'A']) { await M.click(`#deck${x} .title`); for (let i = 0; i < 6; i++) { await sleep(120); if (await pop()) pops++; } } ok(!pops, 'nessun elenco si apre da solo quando i deck si spostano'); await at('#deckA .fxcar'); await sleep(400); ok(await pop(), 'e col mouse sopra si apre'); await M.mouse.move(5, 5); await sleep(500);
  // un gesto tenuto non salta di deck
  await M.click('#deckA .title'); await E(M, () => { if (!__dj.decks.A.playing) __dj.decks.A.play(); }); await note('A', 33); ok(await wf(M, () => !!__dj.decks.A.scr), 'mano sul piatto, disco di Marco'); const turn = (n) => E(M, async (n) => { window.QQ = window.QQ || 8000; for (let i = 0; i < n; i++) { QQ += 20; S(0xB2, 0x37, QQ >> 7); S(0xB2, 0x4D, QQ & 127); await new Promise((r) => setTimeout(r, 6)); } }, n);
  await turn(10); await M.click('#deckC .title'); ok(await sides() === 'CB', 'tocca Vega 1 con la mano ancora sul piatto'); const v0 = await E(M, () => __dj.decks.A.pos); await turn(25); await sleep(80);
  ok(await E(M, (v) => !!__dj.decks.A.scr && __dj.decks.A.pos > v + 0.5, v0) && await E(V, () => !__dj.decks.A.scr), 'lo scratch continua sul disco di prima'); await note('A', 33, 0); await turn(6); ok(await wf(M, () => !__dj.decks.A.scr && __dj.decks.A.playing), 'lasciato, riparte'); await sleep(400);
  await note('A', 33); await chk('la mano dopo è sul disco di Vega', () => !!__dj.decks.A.scr); await note('A', 33, 0); await chk('e si lascia', () => !__dj.decks.A.scr);
  // carico con la mano sul piatto: il lato aspetta che la tolga
  await M.click('#deckA .title'); await M.click('#deckB .title'); await E(V, () => __dj.decks.A.pause()); await wf(M, () => !__dj.decks.C.air); await sleep(400);
  await note('A', 33); await turn(5); await E(M, () => { __dj.lib.sel = __dj.Jam.shelf.list[1]; hit(0x9F, 1); }); await chk('LOAD di un brano di Vega: va su Vega 1', () => __dj.decks.A.track && __dj.decks.A.track.key === __dj.lib.tracks[1].key && __dj.decks.A.buffer); await turn(10);
  ok(await sides() === 'AB' && await E(M, () => !!__dj.decks.A.scr), 'con la mano sul piatto il lato non si muove'); await note('A', 33, 0); ok(await wf(M, () => __dj.Jam.deck('A').id === 'C'), 'tolta la mano, ci passa da solo');
  await E(M, () => { __dj.decks.A.pause(); __dj.lib.sel = __dj.lib.tracks[0]; hit(0x9F, 1); }); ok(await wf(M, () => __dj.Jam.deck('A').id === 'A' && __dj.decks.A.track === __dj.lib.tracks[0] && __dj.decks.A.buffer, 8000), 'LOAD di un brano di Marco: il lato torna a lui');
  // deck in onda: il brano di Vega va su quello libero dello stesso lato
  await E(V, () => { __dj.decks.A.play(); }); await wf(M, () => __dj.decks.C.air); await E(M, () => { __dj.lib.sel = __dj.Jam.shelf.list[0]; hit(0x9F, 1); }); ok(await wf(M, () => __dj.decks.A.track && __dj.decks.A.track.peer && __dj.decks.A.buffer, 25000) && await sides() === 'AB', 'Vega 1 è in onda: il suo brano arriva su Marco 1, senza spostare niente');
  await E(M, async () => { await __dj.decks.A.load(__dj.lib.tracks[0]); __dj.decks.A.play(); }); await sleep(300);
  // SLIP
  await tap('A', 36); ok(await sides() === 'CB' && await wf(M, () => LED['146/36'] === 127 && LED['147/36'] === 1), 'SLIP: il lato sinistro passa a Vega 1 e il tasto si accende'); await tap('A', 36); ok(await sides() === 'AB' && await wf(M, () => LED['146/36'] === 1), 'di nuovo: torna a Marco'); await tap('B', 36); ok(await sides() === 'AD', 'quello destro cambia il destro'); await tap('B', 36);
  // console con i deck 3 e 4 dietro un tasto, e console senza niente di pronto
  const other = (name, f) => E(M, async (name, f) => { const J = __dj.Midi, i = { name, held: new Map(), echo: new Map(), preset: J.findPreset(name), led: new Map() }; J.inputs.set('X', i); const s = (...m) => J.onMsg(i, new Uint8Array(m)), at = () => __dj.Jam.deck('A').id + __dj.Jam.deck('B').id, o = []; eval(f); J.inputs.delete('X'); return o.join(); }, name, f);
  ok(await other('DDJ-SB3', 's(0x92,0x0B,127);o.push(at());s(0x82,0x0B,0);s(0x93,0x0B,127);o.push(at());s(0xB2,19,60);s(0x90,0x0B,127);s(0x91,0x0B,127);o.push(at())') === 'CB,CD,AB', 'DDJ-SB3: il tasto dei deck 3 e 4 cambia il lato e torna');
  ok(await other('DDJ-SX', 's(0xB2,19,60);s(0xB0,19,60);o.push(at());s(0x92,88,127);s(0x92,88,0);o.push(at());s(0x90,88,127);s(0x90,88,0);o.push(at())') === 'AB,CB,AB', 'DDJ-SX: i fader dei canali 3 e 4 non cambiano niente, i tasti del deck 3 sì');
  ok(await other('DDJ-200', 'J.maps.set("L:DDJ-200|144|99",{a:"mate",d:"A"});s(0x90,99,127);s(0x80,99,0);o.push(at());s(0x90,99,127);o.push(at());J.maps.delete("L:DDJ-200|144|99")') === 'CB,AB', 'DDJ-200: un tasto imparato fa lo stesso');
  await M.click('.tabs [data-tab="connect"]'); await E(M, () => { document.querySelector('.cn-midi').open = true; __dj.Midi.renderPanel(); }); ok(/SLIP passa quel lato/.test(await E(M, () => document.querySelector('.cs-duo').textContent)), 'in Collega c\'è scritto quale tasto usare');
  const roll = () => Promise.all([V, M].map((p) => E(p, () => { const d = __dj.decks.A; if (!d.playing) d.play(); d.seek(5); }))); await roll(); await sleep(300);
  // manopole e fader: nessun salto, si riagganciano passando dal valore del deck nuovo
  const fv = (p, d) => E(p, (d) => +document.querySelector(`.ch[data-ch=${d}] .fader`).value, d); await E(V, () => __dj.Midi.cont('fader', __dj.decks.A, 'A', 0.8)); await wf(M, () => Math.abs(+document.querySelector('.ch[data-ch=C] .fader').value - 0.8) < 0.01);
  await M.click('#deckA .title'); await E(M, () => __dj.Midi.cont('fader', __dj.decks.A, 'A', 0.3)); await cc(0xB0, 14, 38); await cc(0xB0, 14, 30); ok(Math.abs(await fv(M, 'A') - 30 / 127) < 0.01, 'fader agganciato al disco di Marco'); await M.click('#deckC .title');
  await cc(0xB0, 14, 34); await cc(0xB0, 14, 50); await sleep(150); ok(Math.abs(await fv(V, 'A') - 0.8) < 0.01, 'cambiato deck, il volume di Vega non salta'); for (let v = 52; v <= 110; v += 4) await cc(0xB0, 14, v); await chk('e si aggancia passando dal suo valore', () => +document.querySelector('.ch[data-ch=A] .fader').value > 0.82);
  await M.click('#deckA .title'); await cc(0xB0, 14, 105); await sleep(100); ok(Math.abs(await fv(M, 'A') - 30 / 127) < 0.01, 'tornato indietro, nemmeno il suo');
  // crossfader tra un disco di Vega e uno di Marco
  await M.click('#deckC .title'); await E(M, () => { const s = document.querySelector('#xfader'); s.value = 0.5; s.dispatchEvent(new Event('input')); }); await E(V, () => { const s = document.querySelector('#xfader'); s.value = 0.5; s.dispatchEvent(new Event('input')); }); await sleep(300);
  ok(await E(M, () => document.querySelector('.xfade.jd .xa').textContent + document.querySelector('.xfade.jd .xb').textContent) === 'CB', 'il crossfader dice tra quali deck lavora'); await E(M, () => { for (let v = 64; v <= 127; v++) S(0xBF, 14, v); }); await chk('tutto a destra: si chiude Vega 1', () => +document.querySelector('#xfader').value > 0.98); ok(await E(M, () => +document.querySelector('#xfader').value > 0.98), 'e resta Marco 2'); await E(M, () => { for (let v = 127; v >= 64; v--) S(0xBF, 14, v); });
  await M.keyboard.press('ArrowUp'); ok(await wf(M, () => !__dj.Jam.any), 'freccia su: tutti e due i suoi');

  // ---------- il collegamento cade a tasto premuto ----------
  await roll(); await sleep(300);
  await M.click('#deckC .title'); await M.click('#deckD .title'); await note('A', 33); await chk('mano sul piatto', () => !!__dj.decks.A.scr); await E(M, () => S(0x94, 6, 127)); await chk('ed effetto tenuto', () => __dj.Hands.S.A.fx.on);
  await sleep(600); // sotto i 400 ms sarebbe un tocco, che lascia l'effetto acceso
  await M.close(); ok(await wf(V, () => !__dj.decks.A.scr && !__dj.Hands.S.A.fx.on && __dj.decks.A.playing, 40000), 'Marco sparisce: il disco di Vega riparte da solo');
  ok(!errs.length, 'nessun errore ' + errs.join(' | ')); await b.close(); console.log(fails.length ? 'FALLITO: ' + fails.join(' / ') : 'jam_comandi: ok'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
