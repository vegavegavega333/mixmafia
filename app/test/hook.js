// "Parola in loop": trova la frase giusta nella voce, la fa tornare a tempo sotto l'intro del nuovo e lascia pulito il drop.
// uso: node build.js && node test/hook.js [cartella wav di gen_set.py]
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), DSP = require('../src/stems-worker.js');
const sleep = ms => new Promise(r => setTimeout(r, ms)), DIR = process.argv[2] || '/tmp/sim';
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x === undefined ? '' : ' · ' + JSON.stringify(x))); };

// 1. ricerca: parlato a caso senza pause, più una frase di 3 sillabe che torna 5 volte tra due silenzi
{
  const sr = 11025, bl = 0.5, N = 128, x = new Float32Array(sr * bl * N), pos = Array.from({ length: N + 1 }, (_, k) => k * bl); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const syl = (t, d, f0, f1, f2, v) => { for (let i = 0; i < d * sr; i++) { const q = i / sr, e = Math.sin(Math.PI * Math.min(1, i / (d * sr))) ** 0.4; let s = 0; for (let h = 1; h < 24; h++) { const f = f0 * h; s += Math.sin(2 * Math.PI * f * q) * (Math.exp(-(((f - f1) / 160) ** 2)) + 0.6 * Math.exp(-(((f - f2) / 220) ** 2))); } const j = Math.floor(t * sr) + i; if (j < x.length) x[j] += s * e * v; } };
  const at = [16, 40, 64, 88, 112];
  for (let b = 0; b < N; b += 0.5) if (!at.some(a => b > a - 1 && b < a + 3)) syl(b * bl, bl * 0.5, 100 + rnd() * 60, 300 + rnd() * 600, 1000 + rnd() * 2000, 0.12);
  for (const a of at) { syl(a * bl, 0.3, 140, 700, 1200, 0.2); syl(a * bl + 0.28, 0.25, 150, 400, 2200, 0.2); syl(a * bl + 0.5, 0.35, 130, 500, 900, 0.2); }
  const h = DSP.hooks(x, sr, pos)[0];
  ok('trova la frase che torna', h && at.some(a => Math.abs(h.beat - a) < 0.15), h); ok('intera, senza tagliare la parola', h && h.dur > 0.75 && h.dur < 1.05, h && h.dur);
  ok('voce assente: nessuna frase', DSP.hooks(new Float32Array(sr * 60), sr, pos.slice(0, 121)).length === 0);
}

(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmhk' + Date.now(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await (await p.$('#fileInput')).uploadFile(...['house1', 'house2'].map(f => path.join(DIR, f + '.wav')));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 60000 });
  // la voce la mettiamo noi: una "parola" di 0,8 s nel punto scelto, così si sa cosa deve tornare
  const plan = await p.evaluate(async () => {
    const { A, B } = __dj.decks, T = n => __dj.lib.tracks.find(t => t.name.startsWith(n)), c = __dj.ctx; window.__o = [];
    const sp = c.createScriptProcessor(512, 2, 2), z = c.createGain(); z.gain.value = 0; sp.connect(z); z.connect(c.destination); A.ch.fader.connect(sp); sp.onaudioprocess = e => { const l = e.inputBuffer.getChannelData(0); let s = 0; for (const v of l) s += v * v; __o.push([e.playbackTime - 512 / c.sampleRate, Math.sqrt(s / l.length)]); };
    for (const [d, n] of [[A, 'house1'], [B, 'house2']]) {
      await d.load(T(n), { force: true }); const f = d.buffer, sr = f.sampleRate, v = new Float32Array(f.length), t0 = d.posOfBeat(80);
      if (d === A) for (let i = 0; i < 0.8 * sr; i++) v[Math.floor(t0 * sr) + i] = 0.2 * Math.sin(2 * Math.PI * 440 * i / sr);
      const nb = __dj.Stems.withVoice(f, v); nb._vb = new Float32Array(d.a.nBeats); nb._vg = { firstBeat: d.a.firstBeat, beatLen: d.a.beatLen }; d.buffer = nb; d.track._hooks = d === A ? [{ t: t0, dur: 0.8, beat: 80, len: 1.6, clean: 1, loud: 1, full: 1, rep: 1, score: 1 }] : [];
    }
    document.querySelector('#amSwitch').value = 'hook'; A.pausedPos = A.posOfBeat(0); const am = __dj.Automix; await am.start(); am.plan = am.makePlan(A, B, 'smart', 'hook'); const q = am.plan; A.seek(A.posOfBeat(q.m - q.R - 8)); return { style: q.style, L: q.L, m: q.m, hook: !!q.hook };
  });
  ok('switch scelto', plan.style === 'hook' && plan.hook, plan);
  await p.waitForFunction(() => __dj.Automix.trans, { timeout: 30000 }); const t = await p.evaluate(() => { const t = __dj.Automix.trans; return { s: t.tStart, e: t.tEnd - 0.03, u: t.bd, L: t.L, h: t.hook, style: t.style }; });
  ok('parte con la frase in loop', t.style === 'hook' && t.h && t.h.ev.length >= 3, t.h);
  await p.waitForFunction(e => __dj.ctx.currentTime > e + 3.6, { timeout: 60000 }, t.e);
  const r = await p.evaluate(t => { const lv = (a, z) => { let s = 0, n = 0; for (const [x, v] of __o) if (x >= a && x < z) { s += v * v; n++; } return n ? Math.sqrt(s / n) : 0; }, k = b => t.s + b * t.u, { A, B } = __dj.decks;
    return { prima: lv(k(-8), k(0)), hits: t.h.ev.map(e => lv(k(t.h.fs + e) + 0.05, k(t.h.fs + e) + 0.3)), drop: lv(k(t.L) + 0.1, k(t.L + 2)), dopo: lv(k(t.L + 6), k(t.L + 7)), stem: [A.ch.stL.gain.value, B.ch.stL.gain.value, B.ch.stVoc.gain.value], lead: __dj.Automix.lead.id, B: B.playing, A: A.playing, rate: B.rate }; }, t);
  ok('ogni ripetizione si sente', r.hits.every(v => v > r.prima * 0.25), r.hits.map(v => +v.toFixed(3)));
  ok('sul drop il vecchio è quasi andato e poi tace', r.drop < r.prima * 0.4 && r.dopo < r.prima * 0.03, [r.prima, r.drop, r.dopo].map(v => +v.toFixed(4)));
  ok('dopo lo switch tutto torna a posto', r.lead === 'B' && r.B && !r.A && r.rate === 1 && Math.abs(r.stem[0] - 1) < 0.02 && Math.abs(r.stem[1] - 1) < 0.02 && Math.abs(r.stem[2]) < 0.02, r);
  const again = await p.evaluate(async () => { const { A } = __dj.decks; __dj.Automix.stop(); __dj.decks.B.pause(); A.seek(A.posOfBeat(40)); A.toggle(); await new Promise(r => setTimeout(r, 900)); const l = __o.slice(-20); A.pause(); return Math.sqrt(l.reduce((s, x) => s + x[1] ** 2, 0) / l.length); }); ok('il deck uscito suona di nuovo intero', again > r.prima * 0.5, +again.toFixed(3));
  // col cuore lo switch si rifà con la stessa frase, e non la perde anche se ce n'è una con più punti; col cuore su un altro tipo resta quello
  const v = await p.evaluate(() => {
    const { A, B } = __dj.decks, am = __dj.Automix, V = __dj.Votes, q = am.makePlan(A, B, 'smart', 'hook'), t0 = q.hook.t; am.lastStyle = null; document.querySelector('#amSwitch').value = 'random';
    A.track._hooks = [Object.assign({}, A.track._hooks[0]), Object.assign({}, A.track._hooks[0], { t: t0 + 10, score: 3 })];
    V.cast(A.track.key, B.track.key, V.how(A, B, q), 1); const x = [1, 2, 3, 4, 5, 6].map(() => am.makePlan(A, B, 'smart')).every(y => y.style === 'hook' && y.hook.t === t0);
    V.cast(A.track.key, B.track.key, V.how(A, B, q), -1); const z = [...Array(40)].every(() => am.makePlan(A, B, 'smart').style !== 'hook');
    V.cast(A.track.key, B.track.key, V.how(A, B, q), 0); const e = am.makePlan(A, B, 'smart', 'eqblend'); V.cast(A.track.key, B.track.key, V.how(A, B, e), 1); const w = [...Array(40)].every(() => am.makePlan(A, B, 'smart').style === 'eqblend');
    return [x, z, w];
  }); ok('voti: cuore = stessa frase, pollice giù = mai più, cuore su un altro tipo = quello', v.every(Boolean), v);
  // tempi lontani o frase assente: si ripiega sull'eco, mai un errore
  const f = await p.evaluate(() => { const { A, B } = __dj.decks, am = __dj.Automix; B.track._hooks = []; return am.makePlan(B, A, 'now', 'hook').style; }); ok('senza frase buona: eco', f === 'echo', f);
  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad ? bad + ' FAIL' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
