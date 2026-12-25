// Prove del keylock (src/keylock.js) sui deck veri: tonalità, colpi a tempo, clic, loop, scratch, stop vinile, cambio di buffer, Automix.
// Uso: node build.js && node test/keylock.js brano1 brano2   (serve playwright; brani già a tempo, es. da gen_set.py)
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
  await p.setInputFiles('#fileInput', process.argv.slice(2, 4));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 60000 });
  await p.evaluate(async () => {
    const { decks: { A, B }, lib } = __dj; Object.assign(window, { A, B, K: __dj.Keylock, H: __dj.Hands, wait: ms => new Promise(r => setTimeout(r, ms)) });
    await A.load(lib.tracks[0]); await B.load(lib.tracks[1]); await H.loadWorklet();
    const c = window.C = __dj.ctx, sr = window.SR = c.sampleRate; await c.resume();
    await c.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent("registerProcessor('rec',class extends AudioWorkletProcessor{process(i){if(i[0][0])this.port.postMessage([currentFrame,i[0][0].slice()]);return true}})"));
    window.rec = []; const sp = new AudioWorkletNode(c, 'rec'); sp.port.onmessage = e => rec.push(e.data); A.ch.gate.connect(sp); sp.connect(c.destination);
    // registra "ms" millisecondi all'uscita del deck A: { x, f0 }
    window.take = async (ms, fn) => { rec.length = 0; if (fn) await fn(); await wait(ms); const r = rec.slice(), x = new Float32Array(r.length * 128); r.forEach((q, i) => x.set(q[1], i * 128)); return { x, f0: r[0][0], gap: r.some((q, i) => i && q[0] !== r[i - 1][0] + 128) }; };
    window.hz = (x, a = 0, z = x.length) => { let n = 0, f = 0, l = 0; for (let i = a + 1; i < z; i++) if (x[i - 1] < 0 && x[i] >= 0) { const t = i - x[i] / (x[i] - x[i - 1]); if (!n++) f = t; l = t; } return (n - 1) * sr / (l - f); };
    window.stats = (x) => { let j = 0, lo = 9, hi = 0; for (let i = 2; i < x.length; i++) j = Math.max(j, Math.abs(x[i] - 2 * x[i - 1] + x[i - 2])); for (let i = 0; i + 441 < x.length; i += 221) { let e = 0; for (let k = 0; k < 441; k++) e += x[i + k] ** 2; e = Math.sqrt(e / 441); lo = Math.min(lo, e); hi = Math.max(hi, e); } return { clic: +j.toFixed(4), dB: +(20 * Math.log10(lo / hi)).toFixed(1) }; };
    window.real = A.buffer; const mk = (fn) => { const s = c.createBuffer(2, 60 * sr, sr); for (let k = 0; k < 2; k++) { const d = s.getChannelData(k); for (let i = 0; i < d.length; i++) d[i] = fn(i / sr); } return s; };
    window.sine = mk(t => 0.5 * Math.sin(2 * Math.PI * 440 * t)); window.tick = mk(t => { const u = t % 0.5; return u < 0.12 ? Math.exp(-u * 40) * Math.sin(2 * Math.PI * 180 * u) * 0.8 : 0; });
    window.rate = r => { A.rateNow = r; A.setRate(r); };
  });
  const ev = (f, a) => p.evaluate(f, a);
  // --- spento o al suo BPM: nessuna copia ---
  const idle = await ev(async () => { A.buffer = sine; A.play(null, 10); rate(1.06); await wait(150); const off = !A.src._kl; rate(1); await K.toggle(A, true); A.play(null, 10); await wait(150); const home = !A.src._kl; return { off, home }; });
  ok('spento o a BPM originale non lavora', idle.off && idle.home, idle);
  // --- tonalità ferma, senza clic, dal primo istante ---
  const c0 = await ev(async () => { await K.toggle(A, false); rate(1.08); A.play(null, 10); await wait(200); const t = await take(500); await K.toggle(A, true); return { hz: hz(t.x), ...stats(t.x) }; });
  ok('senza lucchetto la tonalità si sposta', Math.abs(c0.hz - 475.2) < 0.5, c0);
  for (const r of [1.08, 0.93, 1.16, 1.3, 0.8]) { const t = await ev(async (r) => { rate(r); A.play(null, 10); await wait(250); const t = await take(900); return { hz: +hz(t.x).toFixed(2), gap: t.gap, ...stats(t.x) }; }, r); ok(`tempo ×${r}: resta 440 Hz`, Math.abs(t.hz - 440) < 1 && t.clic < c0.clic * 1.7 && t.dB > -1.5, t); }
  const st = await ev(async () => { rate(1.08); A.pause(); await wait(60); const t = await take(300, () => A.play(null, 10)); let i = 0; while (Math.abs(t.x[i]) < 1e-3) i++; const y = t.x.slice(i + 300, i + 300 + Math.round(0.15 * SR)); return { hz: +hz(y).toFixed(1), ...stats(y) }; });
  ok('bloccata già alla partenza', Math.abs(st.hz - 440) < 4 && st.clic < c0.clic * 2 && st.dB > -3, st);
  const mv = await ev(async () => { rate(1); A.pause(); A.play(C.currentTime + 0.1, 10); await wait(300); const t = await take(20, async () => { for (let i = 1; i <= 60; i++) { rate(1 + i * 0.001); await wait(12); } for (let i = 59; i >= 0; i--) { rate(1 + i * 0.001); await wait(12); } }); const w = []; for (let i = 2000; i + 4410 < t.x.length; i += 2205) w.push(hz(t.x, i, i + 4410)); A.buffer = tick; A.play(null, 5); rate(1.05); await wait(700); const had = !!A.src._kl; rate(1); await wait(1500); const gone = had && !A.src._kl; A.buffer = sine; return { lo: Math.min(...w), hi: Math.max(...w), ...stats(t.x.slice(2000)), gone }; });
  ok('pitch mosso di continuo: nota ferma', mv.lo > 436 && mv.hi < 444 && mv.clic < c0.clic * 2 && mv.dB > -2.5, mv); ok('tornato al suo BPM la copia sparisce', mv.gone);
  // --- copia rifatta mentre quella di prima sta ancora entrando, o spenta a metà ingresso ---
  const re = await ev(async () => { const out = []; for (const ms of [0, 5, 20, 45, 90, 100, 105, 112, 125]) for (const how of ['due', 'spento']) { rate(1.05); A.pause(); A.play(null, 10); await wait(300); const t = await take(330, async () => { K.attach(A); await wait(ms); if (how === 'spento') { rate(1.0001); K.detach(A); } else K.attach(A); }); const s = stats(t.x); out.push({ ms, how, ...s }); } rate(1.05); return out; });
  ok('due copie di fila e spegnimento a metà: nessun clic', re.every(x => x.clic < 0.008 && (x.how === 'spento' || x.dB > -4)), re.filter(x => !(x.clic < 0.008 && (x.how === 'spento' || x.dB > -4))));
  const sw = await ev(async () => { rate(1.05); A.pause(); A.play(null, 10); await wait(300); const t = await take(300, async () => { const nb = C.createBuffer(2, sine.length, SR); for (let k = 0; k < 2; k++) nb.copyToChannel(sine.getChannelData(k), k); A.swapBuffer(nb); for (let i = 1; i < 8; i++) { rate(1.05 + i * 0.001); await wait(8); } }); A.buffer = sine; return stats(t.x); });
  ok('voce separata pronta mentre muovi il pitch: nessun clic', sw.clic < c0.clic * 2 && sw.dB > -4, sw);
  // --- colpi a tempo: ogni colpo esce quando lo suona il deck ---
  for (const r of [1.06, 0.94, 1.12]) for (const on of [false, true, 'scatto']) {
    const t = await ev(async ([r, on]) => { A.buffer = tick; await K.toggle(A, !!on); rate(on === 'scatto' ? 1 : r); A.pause(); A.play(C.currentTime + 0.1, 5.2); /* partenza prenotata: a PC carico quella immediata arriva qualche ms dopo */ await wait(300); if (on === 'scatto') { rate(1 + (r - 1) / 3); await wait(12); rate(r); await wait(400); } const t = await take(3500), e = []; for (let k = 11; k < 40; k++) { const at = Math.round(A.timeAtPos(k * 0.5) * SR) - t.f0; if (at < 2000 || at > t.x.length - 6000) continue; let i = at - 1500; while (i < at + 1500 && Math.abs(t.x[i]) < 0.05) i++; e.push((i - at) / SR * 1000); } return { n: e.length, max: +Math.max(...e.map(Math.abs)).toFixed(1), media: +(e.reduce((a, v) => a + v, 0) / e.length).toFixed(1) }; }, [r, on]);
    ok(`colpi a tempo ×${r} ${on ? 'con' : 'senza'} lucchetto${on === 'scatto' ? ', pitch spostato di scatto' : ''} (ms)`, t.n > 4 && t.max < 4, t);
  }
  // --- loop, uscita, salti, roll, scratch, cambio di buffer ---
  const lp = await ev(async () => {
    A.buffer = sine; rate(1.07); A.play(null, A.posOfBeat(40)); await wait(300); const o = {}, f = async (n, ms = 400) => { const t = await take(ms); o[n] = +hz(t.x).toFixed(1); }; const len = 220 / 440 / A.a.beatLen; // giro di 220 periodi: il seno non si spezza
    A.setLoop(len); await wait(700); await f('loop'); o.k = !!A.src._kl && !!A.src._kl.loop; const q = A.posAt(C.currentTime); o.dentro = q >= A.loop.start && q <= A.loop.end; A.exitLoop(); await wait(200); await f('uscita'); o.x = !A.src._kl.loop && !A.src.loop;
    A.seek(20); await wait(150); await f('salto'); const nb = C.createBuffer(4, sine.length, SR); for (let k = 0; k < 4; k++) nb.copyToChannel(sine.getChannelData(0), k); const t = await take(500, () => A.swapBuffer(nb)); o.buffer = +hz(t.x).toFixed(1); o.clicBuffer = stats(t.x); o.kb = !!A.src._kl && A.src._kl.buf === nb;
    H.rollStart(A, 0.5); await wait(300); o.rollK = !!A.src._kl; H.rollEnd(A); await wait(300); await f('dopoRoll'); H.scratchStart(A); await wait(60); K.ui(A); o.rest = document.querySelector('#deckA .kl').dataset.kl; H.scratchEnd(A); await wait(500); await f('dopoScratch'); o.shut = document.querySelector('#deckA .kl').dataset.kl; return o;
  });
  ok('loop, uscita, salto, buffer nuovo, roll, scratch: sempre 440', ['loop', 'uscita', 'salto', 'buffer', 'dopoRoll', 'dopoScratch'].every(k => Math.abs(lp[k] - 440) < 3) && lp.k && lp.dentro && lp.x && lp.kb && lp.rollK, lp);
  ok('il lucchetto si apre durante lo scratch e poi si richiude', lp.rest === 'rest' && lp.shut === 'on');
  const br = await ev(async () => { const b0 = H.S.A.brake; H.S.A.brake = 1; rate(1.05); A.play(null, 10); await wait(200); A.toggle(); await wait(500); const t = await take(80); const o = { hz: +hz(t.x).toFixed(0), k: !!A.src._kl }; A.toggle(); await wait(250); const u = await take(300); o.back = +hz(u.x).toFixed(1); H.S.A.brake = b0; A.pause(); return o; });
  ok('stop vinile scende di tono, poi si richiude', br.hz < 350 && !br.k && Math.abs(br.back - 440) < 3, br);
  // --- velocità cambiata 25 volte al secondo sui due deck insieme (tasto BPM originale), colpi sempre a tempo alla fine ---
  const ramp = await ev(async () => { A.buffer = tick; B.buffer = tick; await K.toggle(A, true); await K.toggle(B, true); for (const d of [A, B]) { d.rateNow = 1; d.setRate(1); } rate(1.08); B.rateNow = 0.93; B.setRate(0.93); A.play(C.currentTime + 0.1, 5.2); B.play(C.currentTime + 0.1, 5.2); await wait(400); const t = await take(2200, async () => { for (let i = 1; i <= 75; i++) { rate(1.08 - 0.05 * i / 75); B.rateNow = 0.93 + 0.05 * i / 75; B.setRate(B.rateNow); await wait(40); } }); const e = []; for (let k = 18; k < 26; k++) { const at = Math.round(A.timeAtPos(k * 0.5) * SR) - t.f0; if (at < 134000 || at > t.x.length - 6000) continue; let i = at - 1500; while (i < at + 1500 && Math.abs(t.x[i]) < 0.05) i++; e.push(+((i - at) / SR * 1000).toFixed(1)); } const u = B.src._kl, o = { e, b: !!u && !u.dead }; B.pause(); return o; });
  ok('BPM originale sui due deck insieme: colpi a tempo (ms)', ramp.e.length > 1 && ramp.e.every(x => Math.abs(x) < 4) && ramp.b, ramp);
  // --- pagina bloccata per un secondo e mezzo: il brano già consegnato basta, il suono non si ferma ---
  const st2 = await ev(async () => { A.buffer = sine; rate(1.06); A.play(null, 10); await wait(1500); const t = await take(300, () => { const e = performance.now() + 1500; while (performance.now() < e); }); return { hz: +hz(t.x).toFixed(1), s: +(t.x.length / SR).toFixed(1), ...stats(t.x) }; });
  ok('pagina bloccata 1,5 s: il suono continua', st2.s > 1.4 && Math.abs(st2.hz - 440) < 1 && st2.dB > -1.5, st2);
  // --- limiti e Automix ---
  const am = await ev(async () => {
    A.buffer = real; await K.toggle(A, true); await K.toggle(B, true); rate(1); B.pause(); A.play(null, 5); const AM = __dj.Automix, o = { k: 0, moved: 0 }; let id = setInterval(() => { for (const d of [A, B]) { if (d.src && d.src._kl) o.k++; if (d.rate !== 1) o.moved++; } }, 10);
    AM.fxSwitch('auto'); const t0 = performance.now(); while (!AM.trans && performance.now() - t0 < 20000) await wait(50); o.trans = !!AM.trans; while ((AM.trans || AM.on) && performance.now() - t0 < 60000) await wait(50); clearInterval(id); o.done = B.playing && !AM.trans; o.rate = B.rate; return o;
  });
  ok('switch dell\'Automix: nessuna copia, suono di sempre', am.trans && am.done && am.k === 0, am);
  // --- tasto, tastiera, memoria ---
  const ui = await ev(async () => { B.pause(); await K.toggle(A, false); await K.toggle(B, false); A.rateNow = 1.08; A.setRate(1.08); const key = () => document.querySelector('#deckA .kl').textContent, el = document.querySelector('#deckA .kl'); el.click(); await wait(80); const on = key(), p1 = el.getAttribute('aria-pressed'), m = localStorage.mmKeylock; el.click(); await wait(80); return { on, off: key(), p1, p0: el.getAttribute('aria-pressed'), m }; });
  ok('clic sulla Key: valore originale, stato e memoria', !ui.on.includes('orig') && ui.off.includes('orig') && ui.p1 === 'true' && ui.p0 === 'false' && ui.m === 'A', ui);
  ok('nessun errore', !errs.length, errs); console.log(bad ? `bad ${bad}` : 'tutto ok'); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error('NO', e); process.exit(1); });
