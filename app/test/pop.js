// Scoppi alla fine di uno switch: chiude i filtri come fanno gli effetti, poi li riapre e misura il picco del canale.
// node test/pop.js  (dopo node build.js)
const path = require('path'), { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('file://' + path.join(__dirname, '../dist/index.html'));
  const res = await p.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = [];
    const ch = __dj.decks.A.ch, ctx = ch.fader.context; await ctx.resume();
    // basso forte, come un 808: è quello che scatena lo scoppio
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = 0.8 * Math.sin(2 * Math.PI * 50 * i / ctx.sampleRate);
    const sp = ctx.createScriptProcessor(1024, 1, 1); let pk = 0; sp.onaudioprocess = (e) => { for (const v of e.inputBuffer.getChannelData(0)) pk = Math.max(pk, Math.abs(v)); };
    ch.autoGain.connect(sp); sp.connect(ctx.destination);
    for (const [name, hp, q, lp, low] of [['filter', 3200, 3, 22000, -40], ['looproll', 1100, 1, 22000, -40], ['slam', 350, 1, 22000, -40], ['tapestop', 160, 1, 350, -40]]) for (const live of [false, true]) {
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(ch.input); s.start(); ch.resetAuto(); await wait(900);
      pk = 0; await wait(300); const full = pk, t = ctx.currentTime;
      ch.autoHP.Q.setValueAtTime(q, t); ch.autoHP.frequency.setValueAtTime(10, t); ch.autoHP.frequency.exponentialRampToValueAtTime(hp, t + 0.5);
      ch.autoLP.frequency.setValueAtTime(lp, t + 0.5); ch.autoLow.gain.setValueAtTime(0, t); ch.autoLow.gain.linearRampToValueAtTime(low, t + 0.3); ch.autoGain.gain.setValueAtTime(1, t); ch.autoGain.gain.linearRampToValueAtTime(0, t + 0.6);
      await wait(1000); pk = 0; if (!live) s.stop(); ch.resetAuto(live); await wait(1000); out.push([name, live ? 'deck in onda' : 'deck fermo', +(pk / full).toFixed(2)]); if (live) s.stop(); await wait(200);
    }
    return out;
  });
  let bad = 0; for (const [n, l, r] of res) { const lim = l === 'deck fermo' ? 0.05 : 1.6, ok = r <= lim; if (!ok) bad++; console.log(ok ? 'OK ' : 'NO ', n, l, 'picco', r, 'volte il livello normale'); }
  console.log(errs.length ? errs : bad ? bad + ' ERRORI' : 'TUTTO OK'); await b.close(); process.exit(bad || errs.length ? 1 : 0);
})();
