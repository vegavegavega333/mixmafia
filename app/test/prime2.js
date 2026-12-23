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
  // rapidità: quanto costa un messaggio e quanto ci mette la luce, con i due deck in play e il piatto che manda di continuo
  r = await E(async () => { A.play(null, 30); B.play(null, 30); await zz(300); const o = {}; const run = async (n, f) => { const c = []; for (let i = 0; i < 300; i++) { const t = performance.now(); f(i); c.push(performance.now() - t); if (i % 10 === 9) await zz(5); } c.sort((a, b) => a - b); o[n] = [+(c.reduce((a, b) => a + b) / 300).toFixed(3), +c[296].toFixed(2)]; };
    await run('piatto', (i) => { S(0xB2, 0x37, (i * 5) >> 7); S(0xB2, 0x4D, (i * 5) & 127); }); await zz(300); await run('fader', (i) => S(0xB0, 14, i % 127)); await run('pitch', (i) => { S(0xB2, 0x1F, 60 + (i >> 6)); S(0xB2, 0x4B, i & 127); }); await run('browse', (i) => S(0xBF, 5, i % 2 ? 1 : 127)); const t = performance.now(); hit(0x92, 34); o.luce = +(LEDT - t).toFixed(1); hit(0x92, 34); return o; });
  ok('rapidità: ms medi e quasi peggiori per messaggio', ['piatto', 'fader', 'pitch', 'browse'].every((k) => r[k][0] < 3) && r.luce >= 0 && r.luce < 20, r);
  r = await E(async () => { const x = M.report(); return [/Porta: PRIME 2 \| luci: PRIME 2/.test(x), /luci: MIDIOUT2/.test(x), /b2 77 .*Jog wheel, deck A/.test(x), (S(0x9F, 20, 127), /9f 20 .*non assegnato/.test(M.report()))]; }); ok('riepilogo da copiare', r.every(Boolean), r);
  r = await E(async () => { window.__busy = true; const i = { id: 'x', name: 'PRIME 2', state: 'connected', open: async () => { throw new Error('no'); } }; ACC.inputs.set('x', i); M.scan(true); await zz(100); return document.body.textContent.includes('occupata da un altro programma'); }); ok('porta occupata da un altro programma: lo dice', r);
  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad.length ? bad.length + ' prove fallite' : 'tutte a posto'); process.exit(bad.length ? 1 : 0);
})();
