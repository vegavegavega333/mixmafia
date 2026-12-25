// Prove a orecchio elettronico dei singoli effetti (HAND_FX in src/hands.js): livelli su musica vera, Rev. Roll, Beat Break, Echo Out, Reverb Rise.
// Uso: node build.js && node test/fxdeck.js house1.wav reg1.wav   (da gen_set.py)
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
  await p.addInitScript(() => { if (!localStorage.mmHands) localStorage.mmHands = JSON.stringify({ A: { fx: 5 }, B: { fx: 3 } }); }); // salvataggio di prima: numeri del vecchio elenco
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.setInputFiles('#fileInput', process.argv.slice(2, 4));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 60000 });
  const old = await p.evaluate(() => ['A', 'B'].map(k => document.querySelector(`#deck${k} .fxcar .hn`).textContent)); ok('l’effetto scelto prima dell’aggiornamento resta quello', old[0] === 'LFO Filter' && old[1] === 'Phaser', old);
  await p.evaluate(async () => {
    const { decks: { A, B }, lib, ctx: c } = __dj; Object.assign(window, { A, B, c, H: __dj.Hands, S: __dj.SongFx, wait: ms => new Promise(r => setTimeout(r, ms)), rec: null });
    await A.load(lib.tracks[0]); await B.load(lib.tracks[1]); await H.loadWorklet(); H.S.A.brake = 0;
    await c.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent("registerProcessor('rec',class extends AudioWorkletProcessor{process(i){if(i[0][0])this.port.postMessage([currentTime,i[0][0].slice()]);return true}})"));
    const n = new AudioWorkletNode(c, 'rec'); n.port.onmessage = e => { if (rec) rec.push(e.data); }; A.ch.xf.connect(n); n.connect(c.destination);
    window.cut = (t0, t1) => { const o = []; for (const [t, x] of rec) { if (t + 0.003 < t0 || t > t1) continue; for (let i = 0; i < x.length; i++) { const u = t + i / c.sampleRate; if (u >= t0 && u < t1) o.push(x[i]); } } return o; };
    window.rms = (t0, t1) => { const x = cut(t0, t1); return Math.sqrt(x.reduce((s, v) => s + v * v, 0) / Math.max(1, x.length)); };
    window.freq = (t0, t1) => { const x = cut(t0, t1); let k = 0; for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) k++; return k / (x.length / c.sampleRate); };
    window.paint = (f) => { const r = A.buffer, s = c.createBuffer(2, r.length, r.sampleRate); for (let k = 0; k < 2; k++) { const d = s.getChannelData(k); let ph = 0; for (let i = 0; i < d.length; i++) { const [hz, g] = f(A.beatOf(i / r.sampleRate)); ph += 2 * Math.PI * hz / r.sampleRate; d[i] = g * Math.sin(ph); } } return s; };
    window.real = A.buffer; window.idx = (name) => { H.setFx(A, 0); for (let i = 0; i < 16; i++) { H.setFx(A, i); if (document.querySelector('#deckA .fxcar .hn').textContent === name) return i; } return -1; };
    window.until = async (t) => { while (c.currentTime < t) await wait(8); };
  });
  // --- Beat Break: ogni mezzo beat suona il pezzo giusto, al posto giusto ---
  const br = await p.evaluate(async () => {
    A.buffer = paint(k => [300 + 100 * (((Math.floor((k - A.a.barOffset) * 2) % 8) + 8) % 8), 0.4]); idx('Beat Break'); H.setAmt(A, 0.85); const b0 = A.a.barOffset + 32; A.play(null, A.posOfBeat(b0 - 0.6)); rec = []; await wait(40); const f = H.S.A.fx; f.start(); const t = j => A.timeAtPos(A.posOfBeat(b0 + j / 2));
    await until(t(8) + 0.05); const got = []; for (let j = 0; j < 8; j++) got.push(Math.round((freq(t(j) + 0.03, t(j + 1) - 0.03) - 300) / 100)); const te = c.currentTime, q = A.pos; f.stop(); await wait(300); const err = A.pos - q - (c.currentTime - te), k = A.beatOf(A.pos - 0.1), hz = freq(c.currentTime - 0.13, c.currentTime - 0.08); rec = null; return { got: got.join(''), err, back: rmsOk(k, hz) };
    function rmsOk(k, hz) { const w = 300 + 100 * (((Math.floor((k - A.a.barOffset) * 2) % 8) + 8) % 8); return [Math.round(hz), w]; }
  });
  ok('Beat Break: pezzi giusti e a tempo', ['01014544', '00230067', '01224166', '03234447'].includes(br.got), br); ok('Beat Break: spento, il brano è dove sarebbe arrivato', Math.abs(br.err) < 0.004, br.err);
  // --- Rev. Roll: il pezzo suonato al contrario (volume che cala diventa volume che sale), e pausa/salti senza code ---
  const rr = await p.evaluate(async () => {
    A.buffer = paint(k => { const x = k * 2 - Math.floor(k * 2); return [600, 0.5 * (1 - x) + 0.02]; }); const i = idx('Rev. Roll'); H.setFx(A, i); H.setAmt(A, 0.85); const f = H.S.A.fx; f.beat = 0.5; A.play(null, A.posOfBeat(40.3)); rec = []; await wait(60); f.start(); f.beat = 0.5; const t = k => A.timeAtPos(A.posOfBeat(k)); await until(t(43)); const L = A.a.beatLen / 2;
    const r = { a: rms(t(42) + 0.1 * L, t(42) + 0.3 * L), b: rms(t(42) + 0.7 * L, t(42) + 0.9 * L) }; let j = 0; { const x = cut(t(41.2), t(42.9)); for (let i = 1; i < x.length; i++) j = Math.max(j, Math.abs(x[i] - x[i - 1])); } r.jump = j;
    A.pause(); await wait(120); const t0 = c.currentTime; await wait(150); r.quiet = rms(t0, t0 + 0.1); A.play(null, A.posOfBeat(60.2)); await wait(500); r.again = rms(c.currentTime - 0.2, c.currentTime - 0.05); f.stop(); await wait(60); r.gain = A.src._g.gain.value; rec = null; A.pause(); return r;
  });
  ok('Rev. Roll: suona al contrario e senza click', rr.b > rr.a * 1.8 && rr.jump < 0.09, rr); ok('Rev. Roll: in pausa tace, poi riprende, e spento lascia il volume pieno', rr.quiet < 1e-3 && rr.again > 0.05 && rr.gain > 0.98);
  // --- con la Key bloccata e il pitch spostato: stessa nota, stesso tempo, senza click ---
  const kl = await p.evaluate(async () => {
    const K = __dj.Keylock, out = {}; A.buffer = paint(() => [500, 0.4]); A.setRate(1.06); await K.toggle(A, true);
    for (const n of ['Rev. Roll', 'Beat Break']) { idx(n); H.setAmt(A, 0.85); A.play(null, A.posOfBeat(40.3)); rec = []; await wait(300); const f = H.S.A.fx; f.start(); await wait(1500); const t = c.currentTime, x = cut(t - 1.2, t - 0.05); let j = 0; for (let i = 1; i < x.length; i++) j = Math.max(j, Math.abs(x[i] - x[i - 1])); out[n] = [Math.round(freq(t - 1.2, t - 0.05)), +j.toFixed(3), +rms(t - 1.2, t - 0.05).toFixed(3)]; f.stop(); await wait(80); }
    await K.toggle(A, false); A.setRate(1); A.pause(); rec = null; return out;
  });
  ok('Rev. Roll e Beat Break: con la Key bloccata la nota resta quella', Object.values(kl).every(x => Math.abs(x[0] - 500) < 8 && x[1] < 0.06 && x[2] > 0.15), kl);
  // --- accensione: nessuno scatto (seno basso, si guarda la piega più brusca dell'onda) ---
  const st = await p.evaluate(async () => {
    A.buffer = paint(() => [110, 0.4]); const out = {}, f = H.S.A.fx;
    for (const n of ['Echo', 'Delay', 'Ping Pong', 'Dub Echo', 'Echo Out', 'Reverb', 'Hall', 'Flanger', 'Phaser', 'LFO Filter']) { idx(n); f.fit(); A.play(null, 30); await wait(200); rec = []; f.start(); await wait(600); const x = rec.flatMap(r => [...r[1]]); let m = 0; for (let i = 2; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2])); out[n] = +(m * 1e4).toFixed(1); f.cur.tail = 0.15; f.stop(); await wait(280); }
    rec = null; A.pause(); return out;
  });
  ok('accendere un effetto non fa scatti', Object.values(st).every(x => x < 15), st);
  // --- Echo Out: il brano tace e restano code sempre più basse; spento, rientra ---
  const eo = await p.evaluate(async () => {
    A.buffer = paint(() => [500, 0.4]); idx('Echo Out'); H.setAmt(A, 0.4); const f = H.S.A.fx; f.beat = 0.5; A.play(null, 30); rec = []; await wait(250); const pre = rms(c.currentTime - 0.15, c.currentTime - 0.02); f.start(); const ct = f.cur.cut, d = f.dry; await until(ct + 0.05); const g = d.gain.value; await until(ct + 2.6); const e1 = rms(ct + 0.05, ct + 0.35), e2 = rms(ct + 2.2, ct + 2.5); f.stop(); await wait(200); const r = { g, pre, e1, e2, back: d.gain.value }; rec = null; A.pause(); return r;
  });
  ok('Echo Out: il brano tace, la coda scende, poi rientra', eo.g < 0.01 && eo.e1 > 0.05 && eo.e2 < eo.e1 * 0.35 && eo.back > 0.98, eo);
  // --- Reverb Rise: cresce fino al drop, toglie i bassi, si spegne da solo ---
  const ri = await p.evaluate(async () => {
    A.buffer = paint(() => [60, 0.4]); idx('Reverb Rise'); H.setAmt(A, 0.7); const f = H.S.A.fx, dr = S.drop(A.a, 8, 200); A.play(null, A.posOfBeat(dr - 6)); rec = []; await wait(200); f.start(); const t0 = c.currentTime, te = A.timeAtPos(A.posOfBeat(dr)); await until(te + 0.5); const r = { a: rms(t0, t0 + 0.1), low: rms(te - 0.2, te - 0.06), after: rms(te + 0.25, te + 0.45), off: !f.on }; rec = null; A.pause(); return r;
  });
  ok('Reverb Rise: i bassi calano e sul drop tornano interi', ri.low < ri.a * 0.5 && Math.abs(ri.after / ri.a - 1) < 0.08 && ri.off, ri);
  // --- livelli su musica vera, con le regolazioni su misura: nessuno sparisce né salta di volume ---
  const lv = await p.evaluate(async () => {
    A.buffer = real; const f = H.S.A.fx, out = [], at = A.posOfBeat(A.a.barOffset + 64); A.play(null, at); rec = []; await wait(1900); const t0 = c.currentTime, bs = rms(t0 - 1.7, t0 - 0.1), pk = Math.max(...cut(t0 - 1.7, t0 - 0.1).map(Math.abs));
    for (let i = 0; i < 16; i++) { H.setFx(A, i); f.fit(); A.play(null, at); await wait(120); f.start(); rec = []; await wait(1750); const t = c.currentTime, x = cut(t - 1.6, t - 0.05); let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); out.push([document.querySelector('#deckA .fxcar .hn').textContent, +(20 * Math.log10(rms(t - 1.6, t - 0.05) / bs)).toFixed(1), +(m / pk).toFixed(2)]); f.stop(); await wait(30); }
    A.pause(); rec = null; return out;
  });
  // Echo Out tace apposta; Rev. Roll ripete un pezzo solo, che può essere il più forte: per lui conta il picco
  ok('livelli su musica vera: entro 4 dB e picchi sotto 1,6 volte', lv.every(x => x[2] < 1.6 && (/Echo Out|Rev/.test(x[0]) || Math.abs(x[1]) < 4)), lv);
  ok('nessun errore in pagina', !errs.length, errs); console.log(bad ? bad + ' prove fallite' : 'Tutte le prove passate'); await b.close(); process.exit(bad ? 1 : 0);
})();
