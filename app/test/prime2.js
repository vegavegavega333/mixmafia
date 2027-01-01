// Denon Prime 2 finta attaccata all'app vera: ogni comando della mappa, luci, piatti, pad, libreria e tempi di risposta.
// uso: node prime2.js [cartella wav di gen_set.py]. Esce con codice 1 se qualcosa non va. I numeri MIDI vengono da Engine OS: la console vera può ancora smentirli.
const { chromium } = require('playwright'); const path = require('path');
const DIR = process.argv[2] || '/tmp/sim', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errs = [], bad = []; p.on('pageerror', (e) => errs.push(e.message));
  const ok = (n, c, x) => { console.log(c ? 'OK  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); if (!c) bad.push(n); };
  await p.addInitScript(() => {
    // tre porte come le vede Windows: comandi e i due schermi dei piatti
    const names = ['PRIME 2', '2 (PRIME 2)', '3 (PRIME 2)'], mk = (d, i) => ({ id: d + i, name: i ? 'MIDI' + d + names[i] : names[0], state: 'connected', onmidimessage: null, open: async () => { if (window.__busy) throw new Error('InvalidAccessError'); } });
    window.LED = {}; window.OTHER = 0; const ins = [0, 1, 2].map((i) => mk('IN', i)), outs = [0, 1, 2].map((i) => Object.assign(mk('OUT', i), { send: (m) => { if (i) OTHER++; else { LED[m[0] + '/' + m[1]] = m[2]; window.LEDT = performance.now(); } } }));
    window.ACC = { inputs: new Map(ins.map((x) => [x.id, x])), outputs: new Map(outs.map((x) => [x.id, x])), onstatechange: null }; navigator.requestMIDIAccess = async () => ACC;
    window.S = (...m) => ins[0].onmidimessage({ data: new Uint8Array(m) }); window.hit = (st, n) => { S(st, n, 127); S(st - 16, n, 0); }; window.zz = (ms) => new Promise((r) => setTimeout(r, ms));
    // un giro di piatto: posizione assoluta a 14 bit, 1000 tacche per giro; lsb = primo il byte basso
    window.POS = [16300, 16300]; window.spin = async (d, turns, ms, lsb) => { const N = Math.max(1, Math.round(ms / 4)), from = POS[d]; for (let i = 1; i <= N; i++) { const q = ((Math.round(from + turns * 1000 * i / N) % 16384) + 16384) % 16384, h = [0xB2 + d, 0x37, q >> 7], l = [0xB2 + d, 0x4D, q & 127]; if (lsb) { S(...l); S(...h); } else { S(...h); S(...l); } if (i % 2 === 0) await zz(4); } POS[d] = from + turns * 1000; };
  });
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await p.setInputFiles('#fileInput', ['house1', 'house2', 'house3', 'reg1'].map((f) => path.join(DIR, f + '.wav')));
  await p.waitForFunction(() => __dj.lib.tracks.length === 4 && __dj.lib.tracks.every((t) => t.status === 'pronto'), null, { timeout: 120000 });
  const E = (f, a) => p.evaluate(f, a);
  await E(async () => { window.A = __dj.decks.A; window.B = __dj.decks.B; window.M = __dj.Midi; window.H = __dj.Hands; await M.init(true); await zz(150); });
  ok('riconosciuta: tre porte, una sola mappa', await E(() => [...M.inputs.values()].every((i) => i.preset && i.preset.name === 'Denon DJ Prime 2')));
  ok('i nomi vicini non si confondono', await E(() => ['PRIME 4', '2- PRIME 4', 'Denon DJ PRIME GO', 'PRIME 20', 'Prime 4 MIDI 2'].every((n) => { const q = M.findPreset(n); return !q || !/Prime 2/.test(q.name); }) && /Prime 2/.test(M.findPreset('2- Denon DJ PRIME 2').name)));
  let r = await E(async () => { const o = []; S(0xBF, 5, 1); o.push(__dj.lib.sel && 1); const first = __dj.lib.sel; S(0xBF, 5, 1); S(0xBF, 5, 1); const third = __dj.lib.sel; S(0xBF, 5, 127); o.push(first !== third, __dj.lib.sel !== third); o.push(document.querySelectorAll('#libBody tr.sel').length); await zz(250); hit(0x9F, 1); await zz(1500); o.push(A.track === __dj.lib.sel); S(0xBF, 5, 1); hit(0x9F, 6); await zz(1500); o.push(B.track === __dj.lib.sel && B.track !== A.track); return o; });
  ok('rotella, carica su A, pressione = deck libero', r.every(Boolean) && r[3] === 1, r);
  r = await E(async () => { const b = [LED['146/10'], LED['146/9']]; hit(0x92, 10); await zz(80); const c = [A.playing, LED['146/10']]; return [b, c, OTHER]; });
  ok('PLAY e luci (fioca da fermo, piena in play), niente luci agli schermi', r[0][0] === 1 && r[1][0] && r[1][1] === 127 && r[2] === 0, r);
  r = await E(async () => { const o = []; hit(0x93, 9); S(0x93, 9, 127); o.push(B.playing); S(0x83, 9, 0); o.push(!B.playing); hit(0x93, 10); await zz(200); hit(0x93, 8); await zz(200); o.push(B.syncOn, LED['147/8'] === 127); return o; });
  ok('CUE tenuto e SYNC sul deck B', r.every(Boolean), r);
  r = await E(async () => { M.soft = false; const o = {}; S(0xB2, 0x1F, 0); S(0xB2, 0x4B, 0); await zz(12); o.su = A.rate; S(0xB2, 0x1F, 127); S(0xB2, 0x4B, 127); await zz(12); o.giu = A.rate; const set = new Set(); for (let v = 7000; v < 7400; v += 5) { S(0xB2, 0x1F, v >> 7); S(0xB2, 0x4B, v & 127); set.add(A.rate.toFixed(6)); } await zz(12); o.fini = set.size; S(0xB2, 0x4B, 0); S(0xB2, 0x1F, 64); await zz(12); o.centro = A.rate; return o; });
  ok('pitch: verso, estremi, 14 bit, centro anche a byte invertiti', Math.abs(r.su - 1.08) < 0.001 && Math.abs(r.giu - 0.92) < 0.001 && r.fini > 70 && Math.abs(r.centro - 1) < 1e-4, r);
  r = await E(async () => { const Q = (id, k) => { const e = document.querySelector(`.ch[data-ch=${id}] [data-k=${k}]`); return +(e.dataset.v == null || e.classList.contains('fader') ? e.value : e.dataset.v); }, o = {}; [[3, 'trim'], [4, 'hi'], [6, 'mid'], [8, 'low'], [11, 'filter'], [14, 'fader']].forEach(([n, k], i) => { S(0xB1, n, 20 + i * 10); o[k] = [Q('B', k), k === 'fader' ? (20 + i * 10) / 127 : (20 + i * 10) / 127 * 2 - 1, Q('A', k)]; }); S(0xB1, 11, 64); S(0xB1, 14, 110); S(0xBF, 14, 127); o.xf = [+document.querySelector('#xfader').value, 1, 0]; S(0xBF, 14, 64); return o; });
  ok('mixer: ogni manopola al suo posto', Object.values(r).every(([v, w, a]) => Math.abs(v - w) < 0.02 && Math.abs(a - w) > 0.02), r);
  // piatto: con la mano sopra il brano segue il disco, un giro = 1,8 s; nei due ordini dei byte e anche veloce
  for (const [n, t, ms, l] of [['avanti', 1, 900], ['indietro', -1, 900], ['byte invertiti', 1, 900, 1], ['veloce', 3, 700], ['veloce indietro', -3, 700]]) {
    r = await E(async ([t, ms, l]) => { A.pause(); A.pausedPos = 30; await zz(60); S(0xB2, 0x4D, ((POS[0] % 128) + 128) % 128); S(0x92, 33, 127); await zz(60); const on = !!A.scr, p0 = A.pos; await spin(0, t, ms, l); const p1 = A.pos; S(0x82, 33, 0); await zz(250); return [on, (p1 - p0) / 1.8, !A.scr]; }, [t, ms, l]);
    ok('scratch ' + n, r[0] && Math.abs(r[1] - t) < 0.02 && r[2], r);
  }
  r = await E(async () => { hit(0x92, 35); const o = [LED['146/35']]; A.play(null, 30); await zz(200); S(0x92, 33, 127); o.push(!A.scr); const r0 = A.rate; S(0xB2, 0x4D, (POS[0] % 128)); const t = performance.now(); const n = (POS[0] + 8) % 128; S(0xB2, 0x4D, n); o.push(A.rate > r0); S(0x82, 33, 0); await zz(500); o.push(Math.abs(A.rate - r0) < 1e-6); hit(0x92, 35); return o; });
  ok('vinile spento: il tocco non fa scratch, il piatto spinge subito e poi torna a tempo', r[0] === 1 && r.slice(1).every(Boolean), r);
  r = await E(async () => { const r0 = A.rate; S(0x92, 30, 127); const u = A.rate; S(0x82, 30, 0); const c = A.rate; S(0x92, 29, 127); const g = A.rate; S(0xB2, 0x4D, (POS[0] + 14) % 128); S(0x82, 29, 0); await zz(500); return [u > r0, c === r0, g < r0, Math.abs(A.rate - r0) < 1e-6]; });
  ok('PITCH BEND: finché premi, anche con la mano sul piatto', r.every(Boolean), r);
  r = await E(async () => { const o = {}; A.loop = null; A.hot = [null, null, null, null]; hit(0x92, 15); await zz(80); o.cue = [A.hot[0] != null, LED['146/15'], LED['146/16'], LED['146/19']];
    hit(0x92, 12); hit(0x92, 18); await zz(80); o.loop = [A.loop && A.loop.beats, LED['146/18'], LED['146/12']]; hit(0x92, 17); o.loop2 = A.loop && A.loop.beats; hit(0x92, 17); o.loop3 = A.loop;
    hit(0x92, 13); S(0x92, 17, 127); await zz(60); o.roll = [A._roll && A.loop.beats]; S(0x82, 17, 0); await zz(700); o.roll2 = A._roll; hit(0x92, 11); return o; });
  ok('pad: hot cue, loop, roll', r.cue[0] && r.cue[1] === 56 && r.cue[2] === 21 && !r.cue[3] && r.loop[0] === 4 && r.loop[1] === 63 && r.loop[2] === 12 && r.loop2 === 2 && !r.loop3 && r.roll[0] === 0.25 && !r.roll2, r);
  r = await E(async () => { const o = []; const l0 = H.S.A.loop; S(0xB2, 32, 1); o.push(H.S.A.loop === l0 + 1); S(0xB2, 32, 127); o.push(H.S.A.loop === l0); hit(0x92, 39); o.push(!!A.loop); hit(0x92, 38); o.push(!A.loop); const p0 = A.pos; hit(0x92, 7); o.push(A.pos - p0 > 3 * A.a.beatLen); hit(0x92, 34); await zz(30); o.push(LED['146/34'] === 127); hit(0x92, 34); S(0xB2, 37, 64); o.push(H.S.A.brake > 0.8 && H.S.A.brake < 1.2); S(0xB2, 37, 0); o.push(H.S.A.brake === 0); return o; });
  ok('loop con la rotella, salto di 4 beat, tonalità, stop vinile', r.every(Boolean), r);
  r = await E(async () => { const f = H.S.A.fx, o = [], s0 = f.sel; S(0xB4, 33, 1); o.push(f.sel !== s0); S(0xB4, 33, 127); o.push(f.sel === s0); hit(0x94, 6); await zz(40); o.push(f.on, LED['148/6'] === 127); hit(0x94, 6); o.push(!f.on); H.setAmt(A, 0.5); S(0xB4, 4, 1); S(0xB4, 4, 1); o.push(Math.abs(f.amt - 0.54) < 0.001); const g = H.S.B.fx; for (const v of [0, 1, 2, 60, 100]) S(0xB5, 4, v); await zz(12); o.push(Math.abs(g.amt - 100 / 127) < 0.01); S(0xB5, 4, 2); await zz(12); o.push(Math.abs(g.amt - 2 / 127) < 0.01); const b0 = f.beat; S(0xB4, 34, 1); o.push(f.beat !== b0); S(0xB4, 34, 127); o.push(f.beat === b0); return o; });
  ok('effetti: scelta, tasto, tempo, quantità con manopola a fine corsa o senza', r.every(Boolean), r);
  r = await E(async () => { hit(0x90, 13); const P = __dj.Phones; const a = document.querySelector('.hp-box, #hpBar:not([hidden])'); S(0xBF, 13, 100); S(0xBF, 12, 30); return [Math.abs(P.s.vol - 100 / 127) < 0.02, Math.abs(P.s.mix - 30 / 127) < 0.02, !!a || P.cue.A]; });
  ok('cuffia: tasto e due manopole', r.every(Boolean), r); await p.keyboard.press('Escape');
  r = await E(async () => { const o = {}; __dj.decks.A.ch.set('fader', 0); A.pause(); A.loop = null; A.hot = [null, null, null, null]; A.play(null, 30); await zz(150);
    hit(0x92, 15); S(0x92, 28, 127); await zz(80); o.shift = [A.hot[0] != null, LED['146/28']]; hit(0x92, 15); hit(0x92, 16); S(0x82, 28, 0); o.via = [A.hot[0], A.hot[1], M.shift.A];
    hit(0x92, 37); await zz(80); o.luceIn = LED['146/37']; await zz(4.1 * A.a.beatLen * 1000 / A.rate - 80); hit(0x92, 38); await zz(60); o.loop = [A.loop && A.loop.beats, A.loop && A.pos >= A.loop.start - 0.01 && A.pos <= A.loop.end + 0.01]; hit(0x92, 38); o.fuori = A.loop;
    const g = A.src, p0 = A.pos, t0 = __dj.ctx.currentTime; S(0x92, 1, 127); await zz(300); o.cen = [!!A._cen, g._g.gain.value < 0.05]; S(0x82, 1, 0); await zz(80); o.cen2 = [!A._cen, g === A.src && g._g.gain.value > 0.95, Math.abs(A.pos - p0 - (__dj.ctx.currentTime - t0) * A.rate) < 0.03];
    S(0x92, 1, 127); hit(0x92, 10); o.cen3 = [!A._cen, !A.playing]; S(0x82, 1, 0); hit(0x92, 4); o.inizio = A.pos; const L = [...document.querySelectorAll('#libBody tr.trk')].map((x) => +x.dataset.id), k = L.indexOf(A.track.id); hit(0x92, 5); await zz(1500); o.dopo = k === L.length - 1 || A.track.id === L[k + 1];
    const v = document.body.classList.contains('browse'); hit(0x9F, 7); o.view = document.body.classList.contains('browse') !== v; hit(0x9F, 7); return o; });
  ok('SHIFT + pad cancella, LOOP IN e OUT chiudono a tempo, CENSOR, SKIP, VIEW', r.shift[0] && r.shift[1] === 127 && r.via.join() === ',,false' && r.luceIn === 127 && r.loop[0] === 4 && r.loop[1] && !r.fuori && r.cen.every(Boolean) && r.cen2.every(Boolean) && r.cen3.every(Boolean) && r.inizio === 0 && r.dopo && r.view, r);
  r = await E(async () => { const o = []; for (const k of ['trim', 'hi', 'mid', 'low', 'filter']) B.ch.set(k, 0); B.ch.set('fader', 0.8); B.play(null, 30); await zz(500); o.push(LED['177/10']); hit(0x93, 4); o.push(B.pos > 5); B.pause(); await zz(200); o.push(LED['177/10']); return o; });
  ok('livelli sulla console, e SKIP non tocca il deck in onda', r[0] > 14 && r[1] && r[2] === 0, r);
  // rapidità: quanto costa un messaggio e quanto ci mette la luce, con i due deck in play e il piatto che manda di continuo
  r = await E(async () => { A.play(null, 30); B.play(null, 30); await zz(300); const o = {}; const run = async (n, f) => { const c = []; for (let i = 0; i < 300; i++) { const t = performance.now(); f(i); c.push(performance.now() - t); if (i % 10 === 9) await zz(5); } c.sort((a, b) => a - b); o[n] = [+(c.reduce((a, b) => a + b) / 300).toFixed(3), +c[296].toFixed(2)]; };
    await run('piatto', (i) => { S(0xB2, 0x37, (i * 5) >> 7); S(0xB2, 0x4D, (i * 5) & 127); }); await zz(300); await run('fader', (i) => S(0xB0, 14, i % 127)); await run('pitch', (i) => { S(0xB2, 0x1F, 60 + (i >> 6)); S(0xB2, 0x4B, i & 127); }); await run('browse', (i) => S(0xBF, 5, i % 2 ? 1 : 127)); await run('fx', (i) => S(0xB4, 33, i % 2 ? 1 : 127)); await run('loop', (i) => S(0xB2, 32, i % 2 ? 1 : 127)); const t = performance.now(); hit(0x92, 34); o.luce = +(LEDT - t).toFixed(1); hit(0x92, 34); return o; });
  ok('rapidità: ms medi e quasi peggiori per messaggio', ['piatto', 'fader', 'pitch', 'browse', 'fx', 'loop'].every((k) => r[k][0] < 3) && r.luce >= 0 && r.luce < 20, r);
  r = await E(async () => { const x = M.report(); return [/Porta: PRIME 2 \| luci: PRIME 2/.test(x), /luci: MIDIOUT2/.test(x), /b2 77 .*Jog wheel, deck A/.test(x), (S(0x9F, 20, 127), /9f 20 .*non assegnato/.test(M.report()))]; }); ok('riepilogo da copiare', r.every(Boolean), r);
  r = await E(async () => { window.__busy = true; const i = { id: 'x', name: 'PRIME 2', state: 'connected', open: async () => { throw new Error('no'); } }; ACC.inputs.set('x', i); M.scan(true); await zz(100); return document.body.textContent.includes('occupata da un altro programma'); }); ok('porta occupata da un altro programma: lo dice', r);
  // rotella effetti: girandola l'elenco si apre, premendola si conferma e si chiude subito, anche col mouse sopra
  r = await E(async () => { const F = __dj.FxPop, fx = H.S.A.fx, s0 = fx.sel, o = []; F.over = false; S(0xB4, 33, 1); await zz(60); o.push(F.d === A && !F.el.hidden && fx.sel !== s0); await zz(1900); o.push(!F.el.hidden); const s1 = fx.sel; hit(0x94, 7); o.push(F.el.hidden && fx.sel === s1 && !fx.on);
    hit(0x94, 7); o.push(!F.el.hidden && fx.sel === s1); F.over = true; hit(0x94, 7); o.push(F.el.hidden); S(0xB5, 33, 1); await zz(30); hit(0x94, 7); o.push(F.d === A); hit(0x94, 7); return o; });
  ok('rotella effetti premuta: conferma e chiude', r.every(Boolean), r);
  // cuffia nel jack della console: scheda audio finta, prima come unica uscita a 4 canali, poi a coppie, poi con Windows in stereo
  await E(() => {
    window.P = __dj.Phones; const C = __dj.ctx, D = C.destination; window.SINK = ''; window.CH = { p2: 4 }; window.LAB = [['pc', 'Altoparlanti (Realtek)'], ['p2', 'Altoparlanti (2- PRIME 2)']];
    navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'audiooutput', deviceId: 'default', groupId: 'g', label: 'Predefinito - ' + LAB[0][1] }, ...LAB.map(([i, l]) => ({ kind: 'audiooutput', deviceId: i, groupId: i, label: l }))];
    Object.defineProperty(C, 'sinkId', { get: () => SINK, configurable: true }); C.setSinkId = async (i) => { SINK = i; }; Object.defineProperty(D, 'maxChannelCount', { get: () => CH[SINK] || 2, configurable: true }); HTMLMediaElement.prototype.setSinkId = async function (i) { this._s = i; };
    window.fin = async () => { for (let i = 0; i < 60; i++) { await zz(20); if (!P._con) break; } await P._r; await zz(120); };
    window.lev = async (node, ch) => { const an = C.createAnalyser(), sp = C.createChannelSplitter(8); an.fftSize = 8192; node.connect(sp); sp.connect(an, ch); await zz(300); const f = new Float32Array(8192); an.getFloatTimeDomainData(f); node.disconnect(sp); sp.disconnect(); return Math.sqrt(f.reduce((a, x) => a + x * x, 0) / f.length); };
  });
  r = await E(async () => { P.tried = false; P.cue.A = P.cue.B = false; hit(0x90, 13); await fin(); return [P.s.mode, P.live, P.cue.A, P.cue.B, SINK, P.layout, P.hw(), LED['144/13'], LED['145/13']]; });
  ok('CUE del canale 1: casse e cuffia passano alla console da sole', r.join() === 'con,true,true,false,p2,ch34,true,127,1', r);
  r = await E(async () => { for (const d of [A, B]) { d.pause(); d.loop = null; } await zz(100); A.play(null, 20); __dj.decks.A.ch.set('fader', 0); __dj.decks.B.ch.set('fader', 0.8); B.play(null, 20); await zz(300); const m = P.extra[2], o = {}; const q = async () => { const v = []; for (const c of [0, 1, 2, 3]) v.push(+(await lev(m, c)).toFixed(4)); return v; };
    B.pause(); await zz(200); o.soloA = await q(); hit(0x90, 13); await zz(200); o.niente = await q(); A.pause(); B.play(null, 20); await zz(300); o.soloMaster = await q(); hit(0x91, 13); await zz(200); o.cueB = await q(); S(0xBF, 12, 127); S(0xBF, 13, 0); await zz(200); o.girate = await q(); o.mix = P.s.mix; return o; });
  ok('canali 1-2 casse, 3-4 solo i deck col CUE, le manopole le mescola la console', r.soloA[0] < 5e-4 && r.soloA[2] > 0.01 && r.niente[2] < 5e-4 && r.soloMaster[0] > 0.01 && r.soloMaster[2] < 5e-4 && r.cueB[2] > 0.01 && Math.abs(r.girate[2] / r.cueB[2] - 1) < 0.6 && r.girate[2] > 0.01 && r.mix === 1, r);
  r = await E(async () => { P.choose('soft'); await zz(200); const a = P.n.mas.gain.value, b = P.n.cue.gain.value; S(0xBF, 12, 0); await zz(200); const c = P.n.mas.gain.value, d = P.n.cue.gain.value; await P.choose('soft'); return [a > 0.95, b < 0.05, c < 0.05, d > 0.95, P.hw()]; });
  ok('se serve il bilanciamento lo fa MixMafia', r.every(Boolean), r);
  r = await E(async () => { const o = []; const L = LAB; LAB = [L[0]]; await P.find(); await P.route(); o.push(!P.live && SINK === '' && P.layout === 'st'); LAB = L; await P.find(); await P.route(); o.push(P.live && SINK === 'p2'); return o; });
  ok('console staccata: casse sul computer, ricollegata riprende', r.every(Boolean), r);
  r = await E(async () => { LAB = [LAB[0], ['h', 'PRIME 2 3|4 (PRIME 2)'], ['m', 'PRIME 2 1|2 (PRIME 2)']]; CH = {}; await P.find(); await P.route(); return [P.live, SINK, P.el && P.el._s, P.layout]; });
  ok('uscite a coppie: casse su 1-2, cuffia su 3-4', r.join() === 'true,m,h,st', r);
  r = await E(async () => { await P.choose('off'); Object.assign(P.s, { seen: false, card: '' }); P.tried = false; LAB = [LAB[0], ['p2', 'Altoparlanti (PRIME 2)']]; CH = { p2: 2 }; P.cue.A = P.cue.B = false; hit(0x90, 13); await fin(); const t = document.body.innerText; return [!P.live, P.s.mode === 'con', SINK === 'p2', P.layout === 'st', /Quadrifonico/.test(t), !P.want]; });
  ok('Windows in stereo: la musica esce lo stesso dalla console, e spiega cosa serve per la cuffia', r.every(Boolean), r);
  r = await E(async () => { const o = [P.fix]; CH = { p2: 4 }; P.tried = performance.now() - 5000; hit(0x90, 13); hit(0x91, 13); await fin(); o.push(P.live, P.cue.A, P.cue.B); return o; });
  ok('sistemato Windows basta ripremere CUE, e due CUE insieme valgono tutti e due', r.every(Boolean), r);
  r = await E(async () => { const L = LAB, o = []; hit(0x90, 13); hit(0x91, 13); LAB = [L[0]]; await P.find(); await P.route(); o.push(!P.live); LAB = L; P.tried = 0; hit(0x90, 13); await fin(); o.push(P.live, P.cue.A, !P.cue.B, SINK === 'p2'); return o; });
  ok('scheda tornata senza avviso: il primo CUE la riprende', r.every(Boolean), r);
  // da dove esce la musica: computer o console
  r = await E(async () => { const O = __dj.AudioOut, o = {}, C = () => document.querySelector('.aocard'); await O.pick('pc'); await zz(100); o.pc = [SINK, P.s.mode, P.live, O.now()]; await O.pick('con'); await fin(); o.con = [SINK, P.s.mode, P.live, O.now()];
    LAB = [['p2', 'Altoparlanti (PRIME 2)'], ['pc', 'Altoparlanti (Realtek)']]; await P.find(); await O.pick('pc'); await zz(100); o.sys = SINK; LAB = [LAB[1], LAB[0]]; P.s.main = P.s.mainName = ''; await P.find(); await P.route();
    O.win = true; O.shut = false; P.s.asked = false; O.meet(); await zz(1100); o.chiede = C() && C().dataset.k; C().querySelector('[data-ao=con]').click(); await fin(); await zz(250); o.scelto = [SINK, !C()];
    await O.pick('pc'); const L = LAB; LAB = [L[0]]; O.shut = false; O.meet(); await zz(1100); const t = C() ? C().innerText : ''; o.manca = [C() && C().dataset.k, /manca il driver Denon/.test(t), /Scarica il driver/.test(t)]; let url = ''; const w = window.open; window.open = (u) => { url = u; }; C().querySelector('[data-ao=drv]').click(); window.open = w; o.url = url;
    LAB = L; O.meet(); await zz(1300); o.via = !C(); return o; });
  ok('scelta computer o console, anche se Windows ha la console come predefinita', r.pc.join() === ',off,false,pc' && r.con.join() === 'p2,con,true,con' && r.sys === 'pc' && r.chiede === 'ask' && r.scelto.join() === 'p2,true', r);
  ok('manca la scheda audio: dice del driver, lo fa scaricare e sparisce quando arriva', r.manca.join() === 'no,true,true' && /^https:\/\/cdn\.inmusicbrands\.com\/.*PRIME-2/.test(r.url) && r.via, r);
  // driver scaricato da dentro l'app Windows
  r = await E(async () => { const O = __dj.AudioOut, D = __dj.DriverGet, o = {}, C = () => document.querySelector('.aocard'), L = LAB, log = []; let cb; window.mmDriver = { get: (u) => log.push(u), open: () => { log.push('apri'); cb({ state: 'open' }); }, onChange: (f) => { cb = f; } }; D.boot();
    LAB = [['pc', 'Altoparlanti (Realtek)']]; await P.find(); O.win = true; O.shut = false; O.meet(); await zz(1100); o.testo = C().innerText; C().querySelector('[data-ao=drv]').click(); cb({ state: 'down', done: 5e6, total: 2e7 }); cb({ state: 'down', done: 1e7, total: 2e7 });
    o.barra = [C().querySelector('.up-bar').getAttribute('aria-valuenow'), C().querySelector('.ao-get span').textContent, !!C().querySelector('[data-ao=drv]')];
    const was = D.live; D.live = () => true; cb({ state: 'ready' }); o.suona = [log.length, /musica è ferma/.test(C().innerText)]; C().querySelector('[data-ao=drv]').click(); o.suona.push(log.length); D.live = () => false; C().querySelector('[data-ao=drv]').click(); o.apre = [log[1], /finestra di installazione/.test(C().innerText), /Computer Mode/.test(C().innerText)];
    cb({ state: 'error', at: 'get' }); o.err = [/Non sono riuscito a scaricare/.test(C().innerText), !!C().querySelector('[data-ao=site]')]; D.live = was; o.url = log[0];
    LAB = L; O.meet(); await zz(1300); o.via = !C(); delete window.mmDriver; D.s = { state: 'none' };
    const f = (n) => { const d = __dj.driverFor(n); return d && d.name; }; o.nomi = ['DENON DJ PRIME 4', 'PRIME 4+ MIDI 1', 'PRIME 4 G2', 'PRIME GO', 'PRIME GO+', 'DENON DJ SC LIVE 4', 'MC7000', 'Numark NVII', 'PartyMix MKII', 'DDJ-SX2', 'DDJ-SX', 'DDJ-FLX4', 'Mixtrack Pro FX', 'DJControl Inpulse 500', 'Mixstream Pro', 'Mixstream Pro+'].map(f).join(); return o; });
  ok('driver dentro l\'app: scarica con la barra, a musica ferma apre l\'installazione', /Installa il driver/.test(r.testo) && r.barra.join('|') === '50|50%, 9,5 di 19,1 MB|false' && r.suona.join() === '1,true,1' && r.apre.join() === 'apri,true,true' && r.err.join() === 'true,true' && /^https:\/\/cdn\.inmusicbrands\.com\//.test(r.url) && r.via, r);
  ok('ogni console col suo driver, e niente per chi non ne ha bisogno', r.nomi === 'Prime 4,Prime 4,Prime 4 G2,Prime Go,Prime Go+,SC Live 4,MC7000,NV II,Party Mix II,DDJ-SX2,DDJ-SX,,,,Mixstream Pro,', r.nomi);
  // il cambio d'uscita non riesce: deve dire computer, non console
  r = await E(async () => { const O = __dj.AudioOut, c = P.n.out.context, real = c.setSinkId; await O.pick('con'); await fin(); const a = O.now(); c.setSinkId = async (id) => { if (id) throw new Error('no'); return real.call(c, id); }; await real.call(c, ''); await P.route(); const b = [P.s.mode, O.now()]; c.setSinkId = real; await P.route(); return [a, ...b, O.now()]; });
  ok('se la console non accetta la musica, non dice che esce da lì', r.join() === 'con,con,pc,con', r);
  // Automix acceso: il crossfader della console fa partire lo switch, ma solo con la corsa intera
  r = await E(async () => { const X = __dj.Automix, o = [], real = X.mixNow; let n = 0; X.mixNow = () => { n++; }; const st = [X.on, X.lead, X.plan, X.trans]; const sf = M.soft; M.soft = true; Object.assign(X, { on: true, lead: A, plan: {}, trans: null, oneShot: false }); const x = (v) => S(0xBF, 14, v);
    x(127); x(126); x(127); o.push(n); x(70); x(100); o.push(n); x(20); x(126); o.push(n); x(127); o.push(n); X.lead = B; x(127); x(125); o.push(n); x(60); x(2); o.push(n, +document.querySelector('#xfader').value); X.mixNow = real; M.soft = sf; [X.on, X.lead, X.plan, X.trans] = st; return o; });
  ok('crossfader in Automix: tutto verso l\'altro deck fa partire lo switch', r.join() === '0,0,1,1,1,2,0.5', r);
  ok('la segnalazione dice le uscite', await E(() => /Uscita: Altoparlanti \(PRIME 2\)/.test(M.report())));
  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad.length ? bad.length + ' prove fallite' : 'tutte a posto'); process.exit(bad.length ? 1 : 0);
})();
