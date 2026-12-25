// Prove dei comandi a mano (src/hands.js): scratch, roll, frenata, BPM originale, effetti, MIDI.
// Uso: node build.js && node test/hands.js brano1 brano2   (serve playwright; brani già a tempo, es. da gen_set.py)
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(() => { const i = { id: '1', name: 'Prova MIDI', state: 'connected' }; const acc = { inputs: new Map([['1', i]]), outputs: new Map() }; navigator.requestMIDIAccess = async () => acc; window.__send = (...a) => i.onmidimessage({ data: new Uint8Array(a) }); });
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
  // deck vuoti: il disco sta accanto al titolo, a ogni larghezza
  for (const w of [1100, 1280, 1440, 1920]) { await p.setViewportSize({ width: w, height: 800 }); const g = await p.evaluate(() => ['A', 'B'].map(i => { const r = s => document.querySelector(`#deck${i} ${s}`).getBoundingClientRect(); return [r('.disc').right <= r('.overview').left, Math.abs(r('.overview').right - r('.dhead').right) < 2]; })); ok('disco e titolo a ' + w + ' px', g.flat().every(Boolean), g); }
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.setInputFiles('#fileInput', process.argv.slice(2, 4));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 60000 });
  await p.evaluate(async () => {
    const { decks: { A, B }, lib } = __dj; window.A = A; window.B = B; window.H = __dj.Hands; window.wait = ms => new Promise(r => setTimeout(r, ms));
    await A.load(lib.tracks[0]); await B.load(lib.tracks[1]); await H.loadWorklet();
    // registratore: massimo salto tra campioni vicini (click) e livello, sul canale A con un seno al posto del brano
    const c = __dj.ctx; window.rec = { on: false, x: [] };
    await c.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent("registerProcessor('rec',class extends AudioWorkletProcessor{process(i){if(i[0][0])this.port.postMessage(i[0][0].slice());return true}})"));
    const sp = new AudioWorkletNode(c, 'rec'); sp.port.onmessage = e => { if (rec.on) rec.x.push(e.data); }; A.ch.xf.connect(sp); sp.connect(c.destination);
    window.recStart = () => { rec.x = []; rec.on = true; };
    window.recEnd = () => { rec.on = false; let j = 0, at = 0, n = 0, m = 0, l = rec.x[0][0]; for (const f of rec.x) for (const v of f) { const q = Math.abs(v - l); if (q > j) { j = q; at = n; } n++; l = v; m = Math.max(m, Math.abs(v)); } return { jump: +j.toFixed(3), at: +(at / c.sampleRate).toFixed(3), dur: +(n / c.sampleRate).toFixed(3), max: +m.toFixed(3) }; };
    window.real = A.buffer; const s = c.createBuffer(2, real.length, real.sampleRate); for (let k = 0; k < 2; k++) { const d = s.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = 0.5 * Math.sin(i * 2 * Math.PI * 220 / real.sampleRate); } window.sine = s;
  });
  // --- scratch col mouse, su un seno: niente click ---
  await p.evaluate(async () => { A.buffer = sine; A.play(null, 30); await wait(400); recStart(); await wait(300); window.base = recEnd(); recStart(); });
  const r = await (await p.$('#deckA .disc')).boundingBox(), cx = r.x + r.width / 2, cy = r.y + r.height / 2, at = a => [cx + 42 * Math.cos(a), cy + 42 * Math.sin(a)];
  await p.mouse.move(...at(0)); await p.mouse.down(); const p0 = await p.evaluate(() => A.pos);
  for (let i = 1; i <= 20; i++) { await p.mouse.move(...at(-i * 0.1)); await p.waitForTimeout(12); }
  const p1 = await p.evaluate(() => A.pos); for (let i = 19; i >= 0; i--) { await p.mouse.move(...at(-i * 0.1)); await p.waitForTimeout(12); }
  const p2 = await p.evaluate(() => A.pos); await p.mouse.up(); await p.waitForTimeout(300);
  const e = await p.evaluate(async () => { const a = A.pos, t = __dj.ctx.currentTime; await wait(300); return { v: (A.pos - a) / (__dj.ctx.currentTime - t), playing: A.playing, scr: !!A.scr, snd: recEnd(), base }; });
  ok('scratch indietro 2 rad = -0,573 s', Math.abs(p1 - p0 + 0.573) < 0.01, +(p1 - p0).toFixed(3)); ok('scratch torna al punto', Math.abs(p2 - p0) < 0.01);
  ok('dopo lo scratch suona a velocità normale', e.playing && !e.scr && Math.abs(e.v - 1) < 0.01, e.v); ok('scratch si sente e non fa click', e.snd.max > 0.1 && e.snd.jump < e.base.jump * 3.5, [e.snd, e.base]);
  // --- roll con slip ---
  const roll = await p.evaluate(async () => { A.buffer = real; A.play(null, 30); await wait(300); const c = __dj.ctx, t = c.currentTime, q = A.pos; H.rollStart(A, 0.5); await wait(250); H.rollSize(A, 0.25); await wait(300); const inl = A.pos <= A.loop.end + 0.02 && A.pos >= A.loop.start; H.rollEnd(A); await wait(200); return { err: A.pos - (q + c.currentTime - t), inl, loop: A.loop, pl: A.playing }; });
  ok('roll: riprende dove sarebbe arrivato', Math.abs(roll.err) < 0.003 && roll.inl && !roll.loop && roll.pl, roll);
  const rs = await p.evaluate(async () => { A.buffer = sine; A.play(null, 30); await wait(200); recStart(); await wait(300); const x = recEnd(); return x; }); ok('seno pulito', rs.jump < 0.1, rs);
  const rc = await p.evaluate(async () => { document.querySelector('#quantize').checked = false; A.play(null, 30); const L = Math.round(0.25 * A.a.beatLen * 220) * 2 / 220 / A.a.beatLen; await wait(300); recStart(); H.rollStart(A, L); await wait(400); H.rollSize(A, L / 2); await wait(300); H.rollEnd(A); await wait(200); document.querySelector('#quantize').checked = true; return recEnd(); }); ok('roll senza click', rc.jump < 0.05, rc);
  // roll dentro un loop già attivo, poi uscita rapida
  const lp = await p.evaluate(async () => { A.buffer = real; A.play(null, 30); A.setLoop(4); const l0 = A.loop.start; await wait(200); H.rollStart(A, 0.5); await wait(200); H.rollEnd(A); await wait(50); const k = A.loop && A.loop.beats === 4 && A.loop.start === l0; await wait(100); const lit = document.querySelector('#deckA .loopcar .hsel').classList.contains('on'); document.querySelector('#deckA .loopcar .hsel').click(); await wait(80); return { k, lit, off: !A.loop && A.playing && !A.src.loop }; });
  ok('roll dentro un loop, poi Esci dal loop', lp.k && lp.lit && lp.off, lp);
  // --- loop con le frecce: si stringe restando sullo stesso punto del beat, si allarga, si spegne ---
  const lz = await p.evaluate(async () => { const q = (s) => document.querySelector('#deckA .loopcar ' + s), c = __dj.ctx; H.setLoopLen(A, 3); A.buffer = real; A.play(null, 30); q('.hsel').click(); const s0 = A.loop.start, b4 = A.loop.beats; await wait(A.a.beatLen * 2600); const t = c.currentTime + 0.05, f = (x) => { const v = (x - s0) / A.a.beatLen; return v - Math.floor(v); }, before = f(A.posAt(t)); q('.hprev').click(); q('.hprev').click(); const after = f(A.posAt(t)), b1 = A.loop.beats, txt = q('.hn').textContent; await wait(700); const inl = A.pos >= s0 - 0.02 && A.pos <= A.loop.end + 0.02 && A.loop.start === s0; q('.hnext').click(); const b2 = A.loop.beats; q('.hsel').click(); await wait(60); return { b4, b1, b2, txt, inl, err: Math.abs(before - after), off: !A.loop && A.playing && !A.src.loop }; });
  ok('loop con le frecce: a tempo, si allarga e si spegne', lz.b4 === 4 && lz.b1 === 1 && lz.b2 === 2 && lz.txt === '1' && lz.inl && Math.min(lz.err, 1 - lz.err) < 0.02 && lz.off, lz);
  // --- frenata ---
  const br = await p.evaluate(async () => { A.setRate(1.03); A.rateNow = 1.03; H.setBrake(A, 1); const q = A.pos, t = performance.now(); A.toggle(); await wait(500); const mid = A.rate, still = A.playing; while (A.playing) await wait(5); const el = performance.now() - t; const d = A.pos - q; A.toggle(); await wait(60); const back = A.rate; A.toggle(); await wait(200); A.toggle(); await wait(50); const res = A.rate, pl = A.playing; H.setBrake(A, 0); A.toggle(); const inst = !A.playing; return { el, d, mid, still, back, res, pl, inst }; });
  ok('frenata di 1 s, poi pausa; velocità ripristinata', br.still && br.mid < 0.7 && br.el > 950 && br.el < 1200 && Math.abs(br.d - 0.5) < 0.05 && Math.abs(br.back - 1.03) < 1e-6, br); ok('play durante la frenata = riparte; a 0 pausa immediata', br.pl && Math.abs(br.res - 1.03) < 1e-6 && br.inst);
  // --- BPM originale: pochi secondi, finito prima del drop, mai dentro; l'altro deck in sync lo segue ---
  const bk = await p.evaluate(async () => {
    const S = __dj.SongFx, dr = S.drop(A.a, 16, 400), ph = () => { const t = __dj.ctx.currentTime, x = A.beatOf(A.posAt(t)) - B.beatOf(B.posAt(t)) * __dj.bestTempoRatio(A.a.bpm, B.a.bpm).mult; return x - Math.round(x); };
    const at = (k, r = 1.04) => { H.backStop(A); A.exitLoop(); A.setRate(r); A.rateNow = r; A.play(null, A.posOfBeat(k)); }, go = async () => { const t0 = performance.now(); let mx = 0, last = A.rate; H.bpmBack(A); while (A._back && performance.now() - t0 < 12000) { await wait(20); mx = Math.max(mx, Math.abs(A.rate - last)); last = A.rate; } const el = performance.now() - t0; await wait(40); return { s: +(el / 1000).toFixed(1), left: +(dr - A.beatOf(A.pos)).toFixed(2), rate: A.rate, step: +mx.toFixed(5) }; };
    at(dr - 14); B.play(null, 20); B.sync(); await wait(200); const f0 = ph(), far = await go(); await wait(60); const f1 = ph(); B.pause();
    at(dr - 6.5); await wait(60); const near = await go();
    at(dr - 2); await wait(60); H.bpmBack(A); const w = A._back.wait; await wait(2200); const inDrop = { rate: A.rate, beat: A.beatOf(A.pos) - dr }; A.play(null, A.posOfBeat(dr + 5)); await wait(150); const still = A.rate; A.play(null, A.posOfBeat(w - 0.5)); const t0 = performance.now(); while (A._back && performance.now() - t0 < 9000) await wait(20); await wait(40); const after = { w: w - dr, end: A.beatOf(A.pos) - w, rate: A.rate };
    at(dr - 14); A.setLoop(2); await wait(60); const loop = await go(); A.exitLoop(); return { far, near, inDrop, still, after, loop, f0, f1 };
  });
  ok('BPM originale: in pochi secondi, finito prima del drop', bk.far.rate === 1 && bk.far.s < 5 && bk.far.left > 1 && bk.near.rate === 1 && bk.near.left > 0.5, bk); ok('BPM originale: se il drop è addosso aspetta che passi', bk.inDrop.rate === 1.04 && bk.inDrop.beat > 0 && bk.still === 1.04 && bk.after.w >= 8 && bk.after.rate === 1 && bk.after.end < 10); ok('BPM originale: anche dentro un loop', bk.loop.rate === 1 && bk.loop.s < 5);
  ok('salita graduale e altro deck ancora a tempo', bk.far.step < 0.003 && bk.near.step < 0.004 && Math.abs(bk.f1 - bk.f0) < 0.01);
  // --- effetti ---
  const fx = await p.evaluate(async () => { B.pause(); A.buffer = sine; A.play(null, 30); const f = H.S.A.fx, out = []; for (let i = 0; i < 16; i++) { H.setFx(A, i); f.amt = 0.8; f.start(); await wait(250); recStart(); await wait(350); const x = recEnd(); f.stop(); out.push([f.sel, x.max, x.jump]); await wait(60); } await wait(300); recStart(); await wait(150); return { out }; });
  ok('ogni effetto suona senza saturare', fx.out.every(x => x[1] > 0.08 && x[1] < 1.6), fx.out);
  const tail = await p.evaluate(async () => { A.pause(); await wait(9500); recStart(); await wait(300); const q = recEnd(); A.play(null, 30); await wait(200); recStart(); await wait(300); return { q, n: recEnd(), base }; });
  ok('spenti gli effetti il suono torna identico', tail.q.max < 0.003 && Math.abs(tail.n.max - tail.base.max) < 0.01, tail);
  // carosello e tasti
  await p.click('#deckA .fxcar .hnext'); await p.click('#deckA .rollcar .hprev'); const ui = await p.evaluate(() => [document.querySelector('#deckA .fxcar .hn').textContent, document.querySelector('#deckA .rollcar .hn').textContent]); ok('carosello', ui[0] === 'Echo' && ui[1] === '1/4', ui);
  await p.click('#deckA .fxcar .hsel'); const t1 = await p.evaluate(() => H.S.A.fx.on); await p.hover('#deckA .fxcar .hsel'); await p.click('#deckA .fxcar .hsel'); await p.mouse.down(); await p.waitForTimeout(500); const t2 = await p.evaluate(() => H.S.A.fx.on); await p.mouse.up(); const t3 = await p.evaluate(() => H.S.A.fx.on); ok('tocco = acceso, tenuto = solo finché premi', t1 && t2 && !t3, [t1, t2, t3]);
  // --- MIDI ---
  const mi = await p.evaluate(async () => {
    const M = __dj.Midi; await M.init(true); const L = (a, d, st, n) => { M.startLearn(a, d, a); if (a === 'fxamt') for (let i = 0; i < 60; i++) __send(st, n, i); else for (let i = 0; i < (a === 'jog' ? 30 : 1); i++) __send(st, n, 1); }; A.buffer = real; A.play(null, 30);
    L('touch', 'A', 0x90, 1); L('jog', 'A', 0xB0, 2); await wait(800); L('roll', 'A', 0x90, 3); L('fxsel', 'A', 0xB0, 4); L('fxon', 'A', 0x90, 5); L('brake', 'A', 0xB0, 6); L('fxamt', 'A', 0xB0, 7); L('loopoff', 'A', 0x90, 8); L('rollsel', 'A', 0xB0, 9);
    M.calibrate(); for (let i = 0; i < 100; i++) __send(0xB0, 2, 2); M.calibrate(); const turn = M.turn['Prova MIDI'];
    await wait(100); __send(0x90, 1, 127); const q = A.pos; for (let i = 0; i < 50; i++) { __send(0xB0, 2, 126); await wait(2); } const sc = A.pos - q; __send(0x80, 1, 0); await wait(250); const pl = A.playing && !A.scr;
    __send(0x90, 3, 127); await wait(100); const r1 = !!A._roll; __send(0x90, 3, 0); await wait(220); /* il roll protetto rientra sul quarto di beat */ const r2 = !!A._roll;
    const s0 = H.S.A.fx.sel; __send(0xB0, 4, 1); const s1 = H.S.A.fx.sel; __send(0xB0, 4, 127); const s2 = H.S.A.fx.sel; __send(0x90, 5, 127); const f1 = H.S.A.fx.on; __send(0x90, 5, 0); const f2 = H.S.A.fx.on; __send(0x90, 5, 127); const f3 = H.S.A.fx.on;
    __send(0xB0, 6, 64); __send(0xB0, 7, 127); A.setLoop(4); __send(0x90, 8, 127); return { turn, sc, pl, r1, r2, s: [s0, s1, s2], f: [f1, f2, f3], brake: H.S.A.brake, amt: H.S.A.fx.amt, loop: A.loop };
  });
  ok('MIDI', mi.turn === 200 && Math.abs(mi.sc + 0.9) < 0.01 && mi.pl && mi.r1 && !mi.r2 && mi.s[1] === mi.s[0] + 1 && mi.s[2] === mi.s[0] && mi.f[0] && mi.f[1] && !mi.f[2] && mi.brake === 1 && mi.amt === 1 && !mi.loop, mi);
  // --- Automix acceso: roll e scratch non rompono il set ---
  const am = await p.evaluate(async () => { H.setBrake(A, 0); B.stop(); A.play(null, A.posOfBeat(40)); __dj.Automix.start(); await wait(600); const d = __dj.Automix.lead; H.rollStart(d, 0.5); await wait(300); const held = !!d._roll && !!d.loop; H.rollEnd(d); await wait(100); H.scratchStart(d); await wait(200); H.scratchEnd(d); await wait(400); const r = { held, on: __dj.Automix.on, plan: !!__dj.Automix.plan, playing: d.playing, same: __dj.Automix.lead === d }; return r; });
  ok('con Automix acceso', am.held && am.on && am.playing && am.same, am);
  const ap = await p.evaluate(async () => { const M = __dj.Automix; let d = M.lead; if (!d || !d.playing) return { skip: 1 }; H.setBrake(d, 0.5); d.toggle(); await wait(1200); const r = { paused: !d.playing, other: d.other.playing, same: M.lead === d }; H.setBrake(d, 0); d.toggle(); await wait(300); r.back = d.playing && Math.abs(d.rate - 1) < 0.2; return r; });
  ok('pausa con stop vinile in Automix: si ferma e non parte il successivo', ap.paused && !ap.other && ap.same && ap.back, ap);
  ok('nessun errore in pagina', !errs.length, errs); console.log(bad ? bad + ' prove non passate' : 'Tutte le prove passate'); await b.close(); process.exit(bad ? 1 : 0);
})();
