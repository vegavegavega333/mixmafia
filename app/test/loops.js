// Loop senza tagli: il giro si cuce prima del beat, quindi il colpo resta intero e il volume non cala, negli switch e sui deck.
// E "Incastro": basso di un brano e voce dell'altro, mai due voci o due bassi insieme.
// uso: node build.js && node test/loops.js [cartella wav di gen_set.py]
const puppeteer = require('puppeteer-core'), path = require('path');
const DIR = process.argv[2] || '/tmp/sim'; let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x === undefined ? '' : ' · ' + JSON.stringify(x))); };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const open = async () => {
  const p = await (await b.createBrowserContext()).newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(process.env.DIST || path.join(__dirname, '../dist/index.html')));
  await (await p.$('#fileInput')).uploadFile(...['house1', 'house2'].map(f => path.join(DIR, f + '.wav')));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 60000 });
  // brani finti sulla griglia di quelli veri: cassa su ogni beat (attacco immediato, sostegno a 60 Hz), accordo a 1500 Hz, voce a 700 Hz dove si vuole
  await p.evaluate(async () => {
    const { A, B } = __dj.decks, c = __dj.ctx;
    window.fake = async (d, name, sung) => {
      await d.load(__dj.lib.tracks.find(t => t.name.startsWith(name)), { force: true }); const f = d.buffer, sr = f.sampleRate, n = f.length, m = new Float32Array(n), v = new Float32Array(n), bl = d.a.beatLen, vb = new Float32Array(d.a.nBeats);
      for (let k = 0; k < d.a.nBeats; k++) { const s = sung(k), t0 = d.posOfBeat(k); vb[k] = s ? 1 : 0; const i0 = Math.round(t0 * sr); for (let i = 0; i < bl * sr && i0 + i < n; i++) { if (i0 + i < 0) continue; const t = i / sr; m[i0 + i] = 0.4 * Math.cos(2 * Math.PI * 60 * t) * Math.exp(-t * 5) + 0.05 * Math.sin(2 * Math.PI * 1500 * (t0 + t)); if (s) v[i0 + i] = 0.15 * Math.sin(2 * Math.PI * 700 * (t0 + t)); } }
      const x = m.map((q, i) => q + v[i]), nb = c.createBuffer(2, n, sr); nb.copyToChannel(x, 0); nb.copyToChannel(x, 1);
      const w = __dj.Stems.withVoice(nb, v); w._vb = vb; w._vg = { firstBeat: d.a.firstBeat, beatLen: bl }; d.buffer = w; d.track._hooks = []; d.a.lowBeats = d.a.lowBeats && d.a.lowBeats.map(() => 255);
    };
    // registratore esatto al campione, uno per deck
    await c.audioWorklet.addModule('data:text/javascript;base64,' + btoa(`registerProcessor('rec', class extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(4096); this.n = 0; this.f = 0; }
      process(I) { const x = I[0][0]; if (!this.n) this.f = currentFrame; if (x) this.b.set(x, this.n); else this.b.fill(0, this.n, this.n + 128); this.n += 128; if (this.n === 4096) { this.port.postMessage([this.f, this.b.slice()]); this.n = 0; } return true; } })`));
    window.REC = {}; for (const d of [A, B]) { const s = new AudioWorkletNode(c, 'rec', { numberOfInputs: 1, numberOfOutputs: 1 }); s.connect(c.destination); d.ch.fader.connect(s); REC[d.id] = []; s.port.onmessage = e => REC[d.id].push([e.data[0] / c.sampleRate, e.data[1]]); }
    window.cut = (id, a, z) => { const sr = c.sampleRate, o = new Float32Array(Math.round((z - a) * sr)); for (const [t, x] of REC[id]) { const k = Math.round((t - a) * sr); if (k + x.length < 0 || k > o.length) continue; for (let i = 0; i < x.length; i++) if (k + i >= 0 && k + i < o.length) o[k + i] = x[i]; } return o; };
    window.band = (x, f) => { const sr = c.sampleRate; let a = 0, b = 0, w = 0; for (let i = 0; i < x.length; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / x.length); a += h * x[i] * Math.cos(2 * Math.PI * f * i / sr); b += h * x[i] * Math.sin(2 * Math.PI * f * i / sr); w += h; } return 2 * Math.hypot(a, b) / w; };
  });
  return p; };
  // le pagine girano insieme, due per volta: ognuna quasi sempre aspetta la musica
  const seam = async () => { const p = await open();
  // 1. cucitura
  const s = await p.evaluate(async () => { const { A } = __dj.decks; await fake(A, 'house1', () => false); const D = A.constructor, st = A.posOfBeat(64), en = st + 4 * A.a.beatLen, q = D.seam(A.buffer, st, en), sr = A.buffer.sampleRate, x = A.buffer.getChannelData(0), j = (t0, t1) => Math.abs(x[Math.round(t0 * sr)] - x[Math.round(t1 * sr)]);
    A.pausedPos = st + 0.01; A.setLoop(4); const l = A.loop; A.setLoop(2); const h = A.loop; A.exitLoop(); return { q, dopo: j(st - q, en - q), len: l.end - l.start - 4 * A.a.beatLen, half: h.start - st, raw: h.raw - st }; });
  ok('il giro si cuce prima del colpo, dove l\'onda combacia', s.q >= 0.003 && s.q <= 0.018 && s.dopo < 0.03, s); ok('durata esatta, e accorciarlo non lo sposta', Math.abs(s.len) < 1e-9 && s.half < 0 && s.half > -0.019 && Math.abs(s.raw) < 1e-6); await p.close(); };
  // 2. gli switch in loop: il colpo di ogni giro è forte come quello del brano intero
  const go = async (p, style, sa, sb) => {
    await p.evaluate(async (style, sa, sb) => { const { A, B } = __dj.decks, am = __dj.Automix; if (am.on) am.stop(); A.pause(); B.pause(); REC.A.length = REC.B.length = 0; await fake(A, 'house1', () => sa); await fake(B, 'house2', () => sb);
      document.querySelector('#amSwitch').value = style; A.pausedPos = A.posOfBeat(0); await am.start(); am.plan = am.makePlan(A, B, 'smart', style); A.seek(A.posOfBeat(am.plan.m - am.plan.R - 6)); am.plan = am.makePlan(A, B, 'smart', style); am.plan.share = false; }, style, sa, sb); // qui si misura la cucitura da sola: le fasce divise tra i brani hanno la loro prova (share.js)
    await p.waitForFunction(() => __dj.Automix.trans, { timeout: 30000 }); const t = await p.evaluate(() => { const t = __dj.Automix.trans; return { s: t.tStart, L: t.L, u: t.bd, style: t.style, r: t.sw.how.rO, ri: t.x.p.rI || 1 }; });
    await p.waitForFunction(e => __dj.ctx.currentTime > e, { timeout: 60000 }, t.s + (t.L + 4) * t.u); return t;
  };
  const roll = async () => { const p = await open(); const t = await go(p, 'looproll', false, false);
  const r = await p.evaluate(t => { const F = t.L >= 32 ? 16 : 8, fs = t.L - F, sr = __dj.ctx.sampleRate;
    const w = Math.round(sr / 1000);
    // quanto è alto l'attacco: salto dell'onda in un millesimo attorno al beat
    const pk = k => { const x = cut('A', t.s + k * t.u - 0.003, t.s + k * t.u + 0.003); let m = 0; for (let i = w; i < x.length; i++) m = Math.max(m, Math.abs(x[i] - x[i - w])); return +m.toFixed(4); }; return { style: t.style, pieno: [fs - 3, fs - 2, fs - 1].map(pk), giri: [fs, fs + 1, fs + 2, fs + 4 < t.L - 4 ? fs + 4 : fs + 3].map(pk), coda: band(cut('A', t.s + (t.L - 1.9) * t.u, t.s + (t.L - 0.2) * t.u), 1500 * t.r), dopo: band(cut('A', t.s + (t.L + 3) * t.u, t.s + (t.L + 4) * t.u), 1500 * t.r) }; }, t);
  const mean = r.pieno.reduce((a, x) => a + x, 0) / 3; ok('loop out: l\'attacco dei colpi resta intero a ogni giro', t.style === 'looproll' && r.giri.every(v => v > mean * 0.85), r); ok('gli ultimi giri si sciolgono in un\'eco, che poi finisce', r.coda > 0.0015 && r.dopo < r.coda * 0.6, [r.coda, r.dopo]); await p.close(); };
  // 3. Incastro, nei due versi
  const lv = (p, t) => p.evaluate(t => { const bass = (id, a, z) => { let m = 0, n = 0; for (let k = Math.ceil(a); k < z; k++, n++) m += band(cut(id, t.s + k * t.u, t.s + (k + 0.4) * t.u), 60 * (id === 'A' ? t.r : t.ri)); return +(m / n).toFixed(4); }, q = (id, a, z, f) => +band(cut(id, t.s + a * t.u, t.s + z * t.u), f * (id === 'A' ? t.r : t.ri)).toFixed(4), h = Math.floor(t.L / 8) * 4, w = (a, z) => ({ voceA: q('A', a, z, 700), voceB: q('B', a, z, 700), mediA: q('A', a, z, 1500), bassoA: bass('A', a, z), bassoB: bass('B', a, z) }); return { h, prima: w(-1.6, -0.6), uno: w(5, h - 3), due: w(h + 1, t.L - 5), drop: w(t.L + 0.5, t.L + 3) }; }, t);
  const nuovo = async () => { const p = await open(), t = await go(p, 'weave', true, true), v = await lv(p, t);
  ok('canta il nuovo sulla base del vecchio, una voce sola', t.style === 'weave' && v.uno.voceB > 0.03 && v.uno.voceA < v.prima.voceA * 0.1 && v.uno.bassoA > v.prima.bassoA * 0.7 && v.uno.bassoB < 0.004, v);
  ok('poi del vecchio resta solo il basso', v.due.bassoA > v.prima.bassoA * 0.6 && v.due.mediA < v.prima.mediA * 0.15 && v.due.bassoB < 0.01); ok('sul drop il basso è del nuovo', v.drop.bassoB > 0.05 && v.drop.bassoA < v.prima.bassoA * 0.05); await p.close(); };
  const vecchio = async () => { const p = await open(), t = await go(p, 'weave', true, false), v = await lv(p, t);
  ok('canta il vecchio sul basso del nuovo', t.style === 'weave' && v.due.voceA > v.prima.voceA * 0.5 && v.due.bassoA < v.prima.bassoA * 0.1 && v.due.bassoB > 0.04, v);
  const f = await p.evaluate(() => { const { A, B } = __dj.decks; return [A.ch.stL.gain.value, B.ch.stL.gain.value, A.ch.stVoc.gain.value, B.ch.stVoc.gain.value].map(x => +x.toFixed(2)); });
  ok('dopo, voce e base di nuovo intere', f.join() === '1,1,0,0', f); await p.close(); };
  if (!process.env.SOLO) await Promise.all([nuovo(), vecchio()]); await Promise.all([seam(), roll()]); // SOLO=1: soltanto i loop
  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad ? bad + ' FAIL' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
