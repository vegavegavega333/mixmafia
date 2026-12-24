// Prove degli effetti e dei roll su misura (src/songfx.js, FxPop in src/hands.js).
// Uso: node build.js && node test/songfx.js house1.wav reg1.wav   (da gen_set.py; il primo in cassa dritta, il secondo dembow)
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.setInputFiles('#fileInput', process.argv.slice(2, 4));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 60000 });
  await p.evaluate(async () => {
    const { decks: { A, B }, lib } = __dj; Object.assign(window, { A, B, H: __dj.Hands, S: __dj.SongFx, wait: ms => new Promise(r => setTimeout(r, ms)) });
    await A.load(lib.tracks[0]); await B.load(lib.tracks[1]); await wait(300);
    const c = __dj.ctx; window.rec = null; // registra l'uscita del deck A con l'orologio audio
    await c.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent("registerProcessor('rec',class extends AudioWorkletProcessor{process(i){if(i[0][0])this.port.postMessage([currentTime,i[0][0].slice()]);return true}})"));
    const n = new AudioWorkletNode(c, 'rec'); n.port.onmessage = e => { if (rec) rec.push(e.data); }; A.ch.xf.connect(n); n.connect(c.destination);
    window.rms = (t0, t1) => { let s = 0, k = 0; for (const [t, x] of rec) for (let i = 0; i < x.length; i++) { const u = t + i / c.sampleRate; if (u >= t0 && u < t1) { s += x[i] * x[i]; k++; } } return Math.sqrt(s / Math.max(1, k)); };
    window.tone = (f, g = 0.4) => { const r = A.buffer, s = c.createBuffer(2, r.length, r.sampleRate); for (let k = 0; k < 2; k++) { const d = s.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = g * Math.sin(i * 2 * Math.PI * f / r.sampleRate); } return s; };
  });
  // --- lettura del brano ---
  const rd = await p.evaluate(() => [A, B].map(d => [S.of(d).style, S.pattern(d, 40).name, JSON.stringify(S.fx(d, 'reverb')), JSON.stringify(S.fx(d, 'echo'))]));
  ok('riconosce il ritmo dei due brani', rd[0][0] === 'house' && rd[1][0] === 'reggaeton' && rd[1][1] === 'dembow' && rd[0][1] === 'dritto', rd); ok('riverbero ed echo diversi tra i due brani', rd[0][2] !== rd[1][2]);
  // --- gate: parte sul beat scelto, segue il ritmo, lascia i bassi, si apre sul drop ---
  const gate = (f) => p.evaluate(async (f) => {
    const dr = S.drop(A.a, 8, 200), snd = tone(f), i = 11; H.setFx(A, i); H.setAmt(A, 0.8); S.keep(A.track, 'gate', null); H.S.A.fx.fit(); A.play(null, A.posOfBeat(dr - 9.4)); rec = []; const fx = H.S.A.fx;
    H.fxDown(A); await wait(60); H.fxUp(A); const armed = fx.armed, from = fx.cur.from, end = fx.cur.end, amt = fx.amt, pat = S.pattern(A, from).p, was = A.src;
    A.src.disconnect(); const g = __dj.ctx.createGain(), s = __dj.ctx.createBufferSource(); s.buffer = snd; s.loop = true; s.connect(g); g.connect(A.ch.gate); s.start(); // seno al posto del suono, con il deck che scorre lo stesso
    const tf = A.timeAtPos(A.posOfBeat(from)), te = A.timeAtPos(A.posOfBeat(end)), st = A.a.beatLen / 4; await wait(120); const cd = document.querySelector('#deckA .hwait').textContent;
    while (__dj.ctx.currentTime < te + 0.5) await wait(30); const base = rms(tf - 0.25, tf - 0.02), got = []; for (let k = 0; k < 16; k++) got.push(rms(tf + k * st + 0.03, tf + (k + 1) * st - 0.02) / base > 0.6 ? 'x' : '.');
    const lo = Math.min(...[...Array(16)].map((_, k) => rms(tf + k * st + 0.03, tf + (k + 1) * st - 0.02))) / base;
    const r = { armed, cd, from, end, dr, bar: (from - A.a.barOffset) % 2, pat, got: got.join(''), before: rms(tf - 0.1, tf - 0.01) / base, after: rms(te + 0.01, te + 0.3) / base, lo, off: !fx.on, amt }; s.stop(); A.pause(); rec = null; return r;
  }, f);
  const g1 = await gate(1500), n = (g1.end - g1.from) * 4; ok('gate: aspetta il punto migliore entro 8 beat, sulla battuta', g1.armed && g1.cd !== '' && g1.bar === 0 && g1.from < g1.end, g1);
  ok('gate: segue il ritmo del brano', g1.got.slice(0, Math.min(16, n)) === g1.pat.slice(0, Math.min(16, n)), [g1.got, g1.pat, n]); ok('gate: intero prima, e aperto e spento dal drop', Math.abs(g1.before - 1) < 0.05 && Math.abs(g1.after - 1) < 0.03 && g1.off && g1.end === g1.dr);
  const g2 = await gate(50); ok('gate: i bassi restano', g2.lo > 0.8, g2.lo);
  // --- tenuto premuto: parte subito ---
  const hd = await p.evaluate(async () => { A.play(null, A.posOfBeat(A.a.barOffset + 40.2)); H.fxDown(A); await wait(430); const f = H.S.A.fx, k = A.beatOf(A.pos), from = f.cur.from; await wait(400); const run = !f.armed && f.on; H.fxUp(A); return { late: from == null ? 0 : from - k, run, off: !f.on }; });
  ok('gate tenuto: entro mezzo beat, e si spegne al rilascio', hd.late < 0.6 && hd.run && hd.off, hd);
  // --- regolazioni ricordate per brano ---
  const mem = await p.evaluate(async () => { A.pause(); H.setFx(A, 5); const s0 = H.S.A.fx.amt; H.setAmt(A, 0.77); const t = A.track, o = B.track; await A.load(o); await wait(100); const other = H.S.A.fx.amt; await A.load(t); await wait(100); const back = H.S.A.fx.amt; H.resetFx(A); return { s0, other, back, reset: H.S.A.fx.amt }; });
  ok('la quantità cambiata a mano resta di quel brano', mem.back === 0.77 && mem.other !== 0.77 && mem.reset === mem.s0, mem);
  // --- roll protetti ---
  const ro = await p.evaluate(async () => {
    const dr = S.drop(A.a, 8, 200), out = {}, err = (q, t) => A.pos - (q + __dj.ctx.currentTime - t); let t, q;
    A.play(null, A.posOfBeat(dr - 2.6)); await wait(30); t = __dj.ctx.currentTime; q = A.pos; H.roll(A, true); { const g = A.beatOf(A.loop.start) * 2; out.grid = Math.abs(g - Math.round(g)); } while (A._roll) await wait(4); out.dropAt = A.beatOf(A.pos) - dr; await wait(150); out.dropErr = err(q, t);
    H.setRoll(A, 0); A.play(null, A.posOfBeat(A.a.barOffset + 48.1)); await wait(30); t = __dj.ctx.currentTime; q = A.pos; H.roll(A, true); while (A._roll) await wait(4); out.short = A.beatOf(A.pos) - A.beatOf(q); await wait(150); out.shortErr = err(q, t);
    H.setRoll(A, 3); A.play(null, A.posOfBeat(A.a.barOffset + 48.1)); await wait(300); t = __dj.ctx.currentTime; q = A.pos; H.roll(A, true); await wait(350); H.roll(A, false); while (A._roll) await wait(2); const e = A.segs[A.segs.length - 1]; out.rel = Math.abs(A.beatOf(e.pos) * 4 - Math.round(A.beatOf(e.pos) * 4)); await wait(100); out.relErr = err(q, t); A.pause(); return out;
  });
  ok('roll: parte sulla griglia e finisce da solo sul drop', ro.grid < 1e-3 && ro.dropAt > -0.15 && ro.dropAt < 0.1 && Math.abs(ro.dropErr) < 0.003, ro); ok('roll da 1/16: al massimo 2 beat, poi il brano riprende al suo posto', ro.short < 2.1 && Math.abs(ro.shortErr) < 0.003); ok('roll: al rilascio rientra su un quarto di beat', ro.rel < 0.02 && Math.abs(ro.relErr) < 0.003);
  // --- carosello ed elenco ---
  const txt = (s) => p.textContent('#deckA ' + s); await p.evaluate(() => H.setFx(A, 5)); await p.waitForTimeout(1800);
  ok('carosello: precedente, scelto, successivo', (await txt('.fxcar .hprev')) === 'Echo Out' && (await txt('.fxcar .hn')) === 'Reverb' && (await txt('.fxcar .hnext')) === 'Hall');
  await p.hover('#deckA .fxcar .hsel'); await p.waitForTimeout(250); const li = await p.evaluate(() => { const e = document.querySelector('.fxpop'), r = e.getBoundingClientRect(); return { open: !e.hidden, n: e.querySelectorAll('[data-i]').length, best: e.querySelectorAll('.best').length, inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, cut: [...e.querySelectorAll('b')].some(s => s.scrollWidth > s.clientWidth + 1) }; });
  ok('elenco completo passandoci sopra', li.open && li.n === 16 && li.best === 2 && li.inside && !li.cut, li);
  await p.click('.fxpop [data-i="10"]'); ok('si sceglie dall’elenco', (await txt('.fxcar .hn')) === 'LFO Filter'); await p.mouse.move(700, 700); await p.waitForTimeout(400); ok('uscendo si chiude', await p.evaluate(() => document.querySelector('.fxpop').hidden));
  await p.hover('#deckB .rollcar .hsel'); await p.waitForTimeout(250); ok('elenco dei roll', await p.evaluate(() => !document.querySelector('.fxpop').hidden && document.querySelectorAll('.fxpop [data-i]').length === 6 && document.querySelector('.fxpop').getBoundingClientRect().right <= innerWidth));
  for (const w of [1100, 1280, 1440, 1920]) { await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(80); const o = await p.evaluate(() => [...document.querySelectorAll('.row.hands')].map(r => r.scrollWidth - r.clientWidth)); ok(`riga comandi a ${w} px`, o.every(x => x <= 0), o); }
  // --- "su misura" spento: tutto come prima ---
  const cl = await p.evaluate(async () => { H.setMode('auto', false); H.setFx(A, 11); A.play(null, 30); H.fxDown(A); await wait(50); H.fxUp(A); const f = H.S.A.fx, r = !f.armed && f.on && !f.cur.period; f.stop(); H.setMode('auto', true); return r; }); ok('spento: gate classico, subito', cl);
  ok('nessun errore in pagina', !errs.length, errs); console.log(bad ? bad + ' prove fallite' : 'Tutte le prove passate'); await b.close(); process.exit(bad ? 1 : 0);
})();
