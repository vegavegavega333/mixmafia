// Prova della cuffia: cosa si sente davvero in cuffia e nelle casse, nei tre collegamenti, più scollegamento, Automix e registrazione.
// uso: node phones.js [cartella wav di gen_set.py]. Esce con codice 1 se qualcosa non va.
const { chromium } = require('playwright'); const path = require('path');
const DIR = process.argv[2] || '/tmp/sim', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 700 } }), errs = [], bad = []; p.on('pageerror', (e) => errs.push(e.message));
  const ok = (n, c, x) => { console.log(c ? 'OK  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); if (!c) bad.push(n); };
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await p.setInputFiles('#fileInput', ['house1', 'house2', 'house3'].map((f) => path.join(DIR, f + '.wav')));
  await p.waitForFunction(() => __dj.lib.tracks.length === 3 && __dj.lib.tracks.every((t) => t.status === 'pronto'), null, { timeout: 120000 });
  await p.evaluate(async () => {
    const { decks, lib, ctx, Phones } = __dj; await decks.A.load(lib.tracks[0]); await decks.B.load(lib.tracks[1]);
    // livello medio in 0,4 s di un nodo (o di un suo canale)
    window.lev = async (node, ch) => { const an = ctx.createAnalyser(); an.fftSize = 16384; let sp = null; if (ch == null) node.connect(an); else { sp = ctx.createChannelSplitter(4); node.connect(sp); sp.connect(an, ch); } await new Promise((r) => setTimeout(r, 450)); const f = new Float32Array(16384); an.getFloatTimeDomainData(f); node.disconnect(sp || an); if (sp) sp.disconnect(); return +Math.sqrt(f.reduce((s, x) => s + x * x, 0) / f.length).toFixed(4); };
    window.P = Phones;
  });
  // primo uso: il tasto chiede l'uscita e poi si accende da solo
  await p.click('.fdc [data-pfl=B]'); ok('senza uscita si aprono i comandi e il menu delle uscite', await p.isVisible('.hp-box') && await p.isVisible('.am-menu') && await p.evaluate(() => !P.cue.B));
  await sleep(500); ok('menu sotto il suo tasto', await p.evaluate(() => { const m = document.querySelector('.am-menu').getBoundingClientRect(), o = document.querySelector('.hp-out').getBoundingClientRect(); return Math.abs(m.left - o.left) < 2 && m.top >= o.bottom; }));
  await p.click('.am-menu button:nth-child(2)'); await p.waitForFunction(() => P.live && P.cue.B); ok('scelta l\'uscita, il deck chiesto si accende', true);
  await sleep(500);
  for (const [w, m] of [[1100, 'mix'], [1100, 'browse'], [1366, 'mix'], [1920, 'mix']]) {
    await p.setViewportSize({ width: w, height: 700 }); await p.evaluate((m) => { document.body.classList.toggle('browse', m === 'browse'); document.querySelector('.hp-out b').textContent = 'Cuffie (Realtek High Definition Audio)'; }, m); await sleep(350);
    const o = await p.evaluate(() => { const R = (s) => document.querySelector(s).getBoundingClientRect(), b = R('.hp-box'); return [b.left > R('header .logo').right + 8, b.bottom <= R('#waves').top, R('.hp-out').right <= R('#hpBtn').left, document.querySelector('.hp-box').scrollWidth <= Math.ceil(b.width) + 1]; });
    ok(`${w} ${m}: comandi nella barra, senza coprire niente`, o.every(Boolean), o);
  }
  await p.setViewportSize({ width: 1366, height: 700 }); await p.evaluate(() => document.body.classList.remove('browse')); await sleep(300);
  await p.click('.fdc [data-pfl=B]'); await sleep(400); ok('ultimo deck spento: i comandi si richiudono da soli', !(await p.$('.hp-box')));
  await p.click('#hpBtn'); await p.click('.fdc [data-pfl=B]'); await sleep(100); await p.click('.fdc [data-pfl=B]'); await sleep(400); ok('aperti da te: restano aperti', !!(await p.$('.hp-box')));
  { const l = await p.evaluate(async () => { const S = P.s, m = S.mode, o = {}; for (const k of ['off', m]) { S.mode = k; await P.route(); P.paint(); await new Promise((r) => setTimeout(r, 400)); o[k] = ['.hp-mix', '.hp-vol', '.cup.l .lit'].map((x) => +getComputedStyle(document.querySelector(x)).opacity); } return o; }); ok('comandi accesi anche senza cuffia e senza deck', Object.values(l).every(([a, b, c]) => a === 1 && b === 1 && c > 0), l); }
  { const a = await (await p.$('.hp-arc')).boundingBox(); await p.mouse.click(a.x + a.width / 2, a.y + 12); ok('clic sull\'archetto: metà e metà', await p.evaluate(() => P.s.mix === 0.5));
    await p.mouse.click(a.x + a.width - 12, a.y + 20); ok('clic sulla M: solo master', await p.evaluate(() => P.s.mix === 1)); await p.mouse.click(a.x + 12, a.y + 20); ok('clic sulla lettera del deck: solo deck', await p.evaluate(() => P.s.mix === 0));
    const t = () => p.evaluate(() => [...document.querySelectorAll('.cup text')].map((x) => x.textContent).join()); const o = [await t()]; for (const d of ['A', 'B', 'A']) { await p.evaluate((d) => P.toggle(d), d); o.push(await t()); } ok('lettere dei deck in cuffia e M', o.join(' ') === 'AB,M A,M AB,M B,M', o); await p.evaluate(() => { P.toggle('B', false); P.mix(0.3); }); }
  await p.keyboard.press('Escape'); await sleep(350); ok('Esc li chiude', !(await p.$('.hp-box'))); await p.click('.fdc [data-pfl=B]'); await sleep(200);
  // B a volume chiuso: solo in cuffia
  await p.evaluate(() => { P.mix(0); const f = document.querySelector('.ch[data-ch=B] .fader'); f.value = 0; f.oninput(); __dj.decks.B.play(null, 20); }); await sleep(300);
  let r = await p.evaluate(async () => [await lev(P.n.out), await lev(__dj.outBus)]); ok('volume chiuso: si sente in cuffia, non nelle casse', r[0] > 0.02 && r[1] < 0.0005, r);
  await p.evaluate(() => { __dj.decks.A.play(null, 20); P.mix(1); }); await sleep(200);
  r = await p.evaluate(async () => [await lev(P.n.cue), await lev(P.n.mas), await lev(P.n.out)]); ok('tutto su Master: in cuffia il master', r[1] > 0.01 && r[2] > 0.005, r);
  await p.evaluate(() => { P.toggle('B', false); P.mix(0); }); await sleep(300); r = await p.evaluate(() => lev(P.n.out)); ok('tasto spento: cuffia muta', r < 0.0005, r);
  // cavo a Y e canali 3-4: ogni segnale al suo posto
  await p.evaluate(async () => { await P.choose('split'); P.toggle('B', true); __dj.decks.A.ch.set('fader', 0); }); await sleep(300);
  r = await p.evaluate(async () => { const m = P.extra[2]; return [await lev(m, 0), await lev(m, 1)]; }); ok('cavo a Y: casse a sinistra (qui mute), cuffia a destra', r[0] < 0.0005 && r[1] > 0.02, r);
  await p.evaluate(async () => { P.toggle('B', false); __dj.decks.A.ch.set('fader', 0.85); }); await sleep(300);
  r = await p.evaluate(async () => { const m = P.extra[2]; return [await lev(m, 0), await lev(m, 1)]; }); ok('cavo a Y: al contrario', r[0] > 0.01 && r[1] < 0.0005, r);
  await p.evaluate(() => P.choose('ch34')); r = await p.evaluate(() => [__dj.ctx.destination.maxChannelCount, P.live, P.why, P.layout]); ok('canali 3-4 solo se la scheda li ha', r[0] >= 4 ? r[1] : !r[1] && r[2] === 'two' && r[3] === 'st', r);
  r = await p.evaluate(async () => { const D = __dj.ctx.destination; Object.defineProperty(D, 'maxChannelCount', { value: 4, configurable: true }); await P.route(); P.toggle('B', true); await new Promise((r) => setTimeout(r, 300)); const m = P.extra[2], o = [P.layout]; for (const c of [0, 1, 2, 3]) o.push(await lev(m, c)); delete D.maxChannelCount; return o; }); ok('canali 3-4: casse su 1-2, cuffia su 3-4', r[0] === 'ch34' && r.slice(1).every((x) => x > 0.01), r);
  // scollegare la cuffia non tocca la musica, ricollegarla la riaccende; mai sulla stessa uscita delle casse
  await p.evaluate(async () => { const o = P.outs(); await P.choose('d:' + o[0].deviceId); window.D0 = P.devs; P.devs = D0.filter((d) => d.deviceId !== o[0].deviceId); await P.route(); }); await sleep(200);
  r = await p.evaluate(async () => [P.live, P.why, await lev(P.n.out), await lev(__dj.outBus), __dj.decks.A.playing]); ok('cuffia scollegata: cuffia muta, musica avanti', !r[0] && r[1] === 'gone' && r[2] < 0.0005 && r[3] > 0.01 && r[4], r);
  r = await p.evaluate(async () => { P.devs = D0; await P.route(); return [P.live, P.why]; }); ok('ricollegata: riprende', r[0], r);
  r = await p.evaluate(async () => { const o = P.outs(); P.devs = D0.map((d) => d.deviceId === 'default' ? { kind: d.kind, deviceId: 'default', groupId: '', label: 'Predefinito - ' + o[0].label } : d); await P.route(); const x = [P.live, P.why]; P.devs = D0; await P.route(); return x; }); ok('stessa uscita delle casse: cuffia spenta', !r[0] && r[1] === 'same', r);
  r = await p.evaluate(async () => { const o = P.outs(); await P.chooseMain(o[1].deviceId); const a = [__dj.ctx.sinkId === o[1].deviceId]; P.devs = D0.filter((d) => d.deviceId !== o[1].deviceId); await P.route(); await new Promise((r) => setTimeout(r, 200)); a.push(__dj.ctx.sinkId === '', __dj.ctx.state); P.devs = D0; await P.route(); a.push(__dj.ctx.sinkId === o[1].deviceId); await P.chooseMain(''); return a; }); ok('casse: uscita scelta, ripiego e ritorno', r[0] && r[1] && r[2] === 'running' && r[3], r);
  // Automix: il brano in attesa si sente solo in cuffia, il deck resta fermo, e lascia il posto al deck quando parte
  await p.evaluate(async () => { for (const d of ['A', 'B']) { const f = document.querySelector(`.ch[data-ch=${d}] .fader`); f.value = 0.85; f.oninput(); } const { A, B } = __dj.decks; B.pause(); P.mix(0); P.toggle('B', false); await __dj.Automix.start(); }); await p.waitForFunction(() => __dj.Automix.plan, null, { timeout: 20000 });
  await p.evaluate(() => P.toggle('B', true)); await sleep(400);
  r = await p.evaluate(async () => { const { B } = __dj.decks, p0 = B.pausedPos, x = await lev(P.n.out), y = await lev(__dj.decks.B.ch.xf); return [x, y, !!P.pk, B.playing, B.pausedPos === p0, +P.pk.at.toFixed(2), +Math.max(0, B.posOfBeat(__dj.Automix.plan.inBeat)).toFixed(2)]; });
  ok('Automix: il prossimo solo in cuffia, dal punto d\'ingresso', r[0] > 0.003 && r[1] < 0.0005 && r[2] && !r[3] && r[4] && r[5] === r[6], r);
  await p.evaluate(() => __dj.Automix.mixNow()); await p.waitForFunction(() => __dj.Automix.trans, null, { timeout: 30000 }); await sleep(400);
  r = await p.evaluate(() => [!!P.pk, __dj.decks.B.playing]); ok('allo switch in cuffia c\'è il deck vero', !r[0] && r[1], r);
  // comando dalla console e memoria delle scelte
  r = await p.evaluate(() => { P.toggle('B', false); const M = __dj.Midi; M.maps.set('L:X|144|1', { a: 'pfl', d: 'B' }); const i = { name: 'X', preset: null, echo: new Map(), led: new Map(), held: new Map() }; M.onMsg(i, [144, 1, 127]); M.onMsg(i, [144, 1, 0]); return [P.cue.B, M.lit('pfl', __dj.decks.B)]; }); ok('tasto cuffia della console e sua luce', r[0] && r[1], r);
  r = await p.evaluate(async () => { P.close(); const M = __dj.Midi, i = { name: 'X', preset: null, echo: new Map(), led: new Map(), held: new Map() }; M.maps.set('L:X|176|5', { a: 'hpvol', d: null }); M.maps.set('L:X|176|6', { a: 'hpmix', d: null }); P.open();
    for (const [n, from, to] of [[5, 0, 127], [6, 127, 0]]) for (let v = from; from < to ? v <= to : v >= to; v += from < to ? 1 : -1) M.onMsg(i, [176, n, v]); await new Promise((r) => setTimeout(r, 200));
    const o = [P.s.vol, P.s.mix, +P.box.querySelector('[data-hp=vol]').value, +P.box.querySelector('[data-hp=mix]').value, P.n.out.gain.value, P.n.mas.gain.value]; P.close(); return o; });
  ok('console: volume e bilanciamento della cuffia, visibili nella barra', r[0] === 1 && r[1] === 0 && r[2] === 1 && r[3] === 0 && r[4] > 0.95 && r[5] < 0.05, r);
  p.on('dialog', (d) => d.accept()); await p.evaluate(() => { P.mix(0.4); __dj.Automix.stop(); __dj.decks.A.pause(); __dj.decks.B.pause(); }); await p.reload(); await p.waitForFunction(() => window.__dj && __dj.Phones.live, null, { timeout: 15000 });
  r = await p.evaluate(() => [__dj.Phones.s.mode, __dj.Phones.s.mix, __dj.Phones.cue]); ok('alla riapertura uscita e bilanciamento restano, i tasti ripartono spenti', r[0] === 'dev' && r[1] === 0.4 && !r[2].A && !r[2].B, r);
  ok('nessun errore JS', !errs.length, errs.slice(0, 3));
  await b.close(); console.log(bad.length ? 'FALLITI ' + bad.length : 'TUTTO OK'); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
