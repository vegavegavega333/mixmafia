// Due brani sovrapposti ma puliti: ogni fascia di frequenza ha un padrone, le voci si danno il cambio sfumando e il nuovo arriva intero sul drop.
// uso: node build.js && node test/share.js [cartella wav di gen_set.py]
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
  const go = async (p, style, sa, sb) => {
    await p.evaluate(async (style, sa, sb) => { const { A, B } = __dj.decks, am = __dj.Automix; if (am.on) am.stop(); A.pause(); B.pause(); REC.A.length = REC.B.length = 0; await fake(A, 'house1', () => sa); await fake(B, 'house2', () => sb);
      document.querySelector('#amSwitch').value = style; A.pausedPos = A.posOfBeat(0); await am.start(); am.plan = am.makePlan(A, B, 'smart', style); A.seek(A.posOfBeat(am.plan.m - am.plan.R - 6)); am.plan = am.makePlan(A, B, 'smart', style); }, style, sa, sb);
    await p.waitForFunction(() => __dj.Automix.trans, { timeout: 30000 }); const t = await p.evaluate(() => { const t = __dj.Automix.trans; return { s: t.tStart, L: t.L, u: t.bd, style: t.style, r: t.sw.how.rO }; });
    await p.waitForFunction(e => __dj.ctx.currentTime > e, { timeout: 60000 }, t.s + (t.L + 4) * t.u); return t;
  };
  // chi tiene quale fascia, a parole: numeri scelti a mano
  const p0 = await open(), u = await p0.evaluate(() => { const am = __dj.Automix, q = (o, i, l, s, k = 1) => am.split(o, i, l, s, k); return { pari: q([.1, .1, .1], [.1, .1, .1], 'O', null), canta: q([.1, .1, .1], [.05, .1, .1], 'O', 'O'), nuovo: q([.1, .1, .1], [.1, .1, .1], 'I', 'O'), piano: q([.1, .1, .1], [.01, .01, .01], 'O', null), stona: q([.1, .1, .1], [.1, .1, .1], 'O', null, 0.2), forte: q([.01, .01, .01], [1, 1, 1], 'O', null) }; });
  const one = r => r.O.every((v, b) => v >= 0 || r.I[b] >= 0); // in ogni fascia si ritira uno solo
  ok('in ogni fascia si ritira uno solo', Object.values(u).every(one), u.pari); ok('si sentono tutti e due: ognuno ha almeno una fascia', new Set(u.pari.own).size === 2 && new Set(u.canta.own).size === 2);
  ok('la presenza resta a chi canta', u.canta.own[1] === 'O' && u.canta.I[1] < -5 && u.nuovo.own[1] === 'O'); ok('un nuovo già piano non viene abbassato e il vecchio non si svuota', u.piano.I.every(v => v >= 0) && u.piano.O.every(v => v >= 0), u.piano);
  ok('tonalità che stonano: ci si fa più spazio', Math.min(...u.stona.I, ...u.stona.O) < Math.min(...u.pari.I, ...u.pari.O)); ok('mai più di 14 dB', Object.values(u).every(r => [...r.O, ...r.I].every(v => v > -14 && v <= 2)));
  await p0.close();
  // cantano tutti e due: una voce sola per volta, e il cambio dura più di un beat
  const voci = async () => { const p = await open(), t = await go(p, 'bassswap', true, true);
    // un deck fermo non aggiorna i suoi valori: si fa ripartire un attimo per leggerli
    await p.evaluate(async () => { const { A } = __dj.decks; if (!A.playing) { A.play(__dj.ctx.currentTime, 1); await new Promise(r => setTimeout(r, 300)); } });
    const r = await p.evaluate(t => { const v = id => { const o = []; for (let k = 0; k < t.L; k += 0.5) o.push(band(cut(id, t.s + k * t.u, t.s + (k + 0.5) * t.u), 700 * (id === 'A' ? t.r : 1))); return o; }; const { A, B } = __dj.decks; return { a: v('A'), b: v('B'), pre: band(cut('A', t.s - 1.5 * t.u, t.s - 0.5 * t.u), 700 * t.r), drop: band(cut('B', t.s + (t.L + 1) * t.u, t.s + (t.L + 2) * t.u), 700), sh: [...A.ch.shares, ...B.ch.shares].map(g => +g.value.toFixed(2)), st: [A, B].map(d => +d.ch.stVoc.gain.value.toFixed(2)) }; }, t);
    const db = x => 20 * Math.log10(x + 1e-6), n = r.a.length, insieme = r.a.filter((x, i) => x > r.pre * 0.5 && r.b[i] > r.pre * 0.5).length; let salto = 0; for (let i = 1; i < n; i++) if (r.a[i - 1] > r.pre * 0.3) salto = Math.max(salto, db(r.a[i - 1]) - db(r.a[i]));
    ok('mai due voci forti insieme', insieme <= 1, insieme); ok('la voce del vecchio scende, non è tagliata', salto < 9, +salto.toFixed(1)); ok('prima canta il vecchio, poi il nuovo', r.a[4] > r.b[4] * 3 && r.b[n - 8] > r.a[n - 8] * 3, [r.a[4], r.b[4], r.a[n - 8], r.b[n - 8]]);
    ok('sul drop il nuovo è intero e le fasce tornano a riposo', r.drop > r.pre * 0.7 && r.sh.every(v => Math.abs(v) < 0.05) && r.st.every(v => v === 0), [r.drop, r.pre, r.sh, r.st]); await p.close(); };
  // lo scambio voce resta: canta il vecchio sulla base del nuovo. E uno switch col cuore di prima non cambia suono
  const scambio = async () => { const p = await open(), t = await go(p, 'vocalswap', true, false); ok('scambio voce: c\'è ancora quando qualcuno canta', t.style === 'vocalswap', t.style);
    const h = await p.evaluate(async () => { const { A, B } = __dj.decks, am = __dj.Automix; if (am.on) am.stop(); A.pause(); B.pause(); const o = __dj.Votes.plan; A.pausedPos = A.posOfBeat(0); const a = am.makePlan(A, B, 'smart', 'bassswap'), how = __dj.Votes.how(A, B, a); const vecchio = Object.assign({}, how); delete vecchio.share; const w = (x) => { __dj.Votes.plan = () => ({ how: x, no: new Set() }); const q = am.makePlan(A, B, 'smart', 'bassswap'); __dj.Votes.plan = o; return [q.liked, q.share]; }; return [a.share, w(vecchio), w(how)]; });
    ok('uno switch col cuore si rifà com\'era', h[0] === true && h[1].join() === 'true,false' && h[2].join() === 'true,true', h); await p.close(); };
  await Promise.all([voci(), scambio()]);
  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad ? bad + ' FAIL' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
