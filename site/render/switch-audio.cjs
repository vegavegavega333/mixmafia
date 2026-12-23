// Registra uno switch vero dell'Automix (motore dell'app, nessun ritocco) per la prova "Ascolta" della home.
// uso: node site/render/switch-audio.cjs BRANO_A BRANO_B [uscita.json]   (prima: cd app && node build.js)
// Esce: site/public/audio/switch.m4a + switch.json (nomi, tipo di switch, secondi di inizio/fine del mix e del drop).
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
const [A, B] = process.argv.slice(2, 4).map((f) => path.resolve(f));
const OUT = path.resolve(__dirname, '../public/audio');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../../app/dist/index.html'));
  await (await p.$('#fileInput')).setInputFiles([A, B]);
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every((t) => t.status === 'pronto' || t.status === 'errore'), null, { timeout: 300000, polling: 500 });
  await p.evaluate(async ([na, style]) => {
    const T = __dj.lib.tracks, a = T.find((t) => t.file && t.file.name === na) || T[0], bb = T.find((t) => t !== a);
    if (style) document.querySelector('#amSwitch').value = style;
    document.querySelector('#amPoint').value = 'smart';
    window.__pcm = []; window.__mark = {};
    const ctx = __dj.ctx, sp = ctx.createScriptProcessor(4096, 2, 2), z = ctx.createGain(); z.gain.value = 0;
    __dj.outBus.connect(sp); sp.connect(z); z.connect(ctx.destination);
    window.__t0 = null;
    sp.onaudioprocess = (e) => { if (!window.__recOn) return; if (__t0 == null) __t0 = e.playbackTime; __pcm.push([e.inputBuffer.getChannelData(0).slice(), e.inputBuffer.getChannelData(1).slice()]); };
    const am = __dj.Automix, oc = am.commit.bind(am);
    am.commit = function (O, I, pl, tPrep) { const r = oc(O, I, pl, tPrep); __mark.plan = { style: pl.style, L: pl.L, drop: pl.drop }; __mark.I = I.id; __mark.dropBeat = pl.drop != null ? pl.drop : 0; return r; };
    await __dj.decks.A.load(a, { force: true }); am.add(bb); await am.start();
  }, [path.basename(A), process.env.STYLE || '']);
  // salta a 24 beat dal punto di mix, poi registra fino a 10 s dopo la fine del mix
  let seeked = false, ended = null, t0 = Date.now();
  while (Date.now() - t0 < 6 * 60000) {
    const st = await p.evaluate((sk) => {
      const am = __dj.Automix, O = am.lead;
      if (!sk && am.plan && !am.trans && O && O.playing && O.a && O.track.a.parts) { const target = am.prepBeat(am.plan) - 24; if (O.beatOf(O.pos) < target - 4) O.seek(O.posOfBeat(target)); window.__recOn = true; return 'seek'; }
      const now = __dj.ctx.currentTime;
      if (am.trans && __mark.start == null) __mark.start = now;
      if (__mark.I && __mark.dropT == null) { const I = __dj.decks[__mark.I]; if (I.playing && I.beatOf(I.pos) >= __mark.dropBeat) __mark.dropT = now; }
      if (__mark.start != null && !am.trans && __mark.end == null) __mark.end = now;
      return am.trans ? 'trans' : (__mark.end != null ? 'done' : 'wait');
    }, seeked);
    if (st === 'seek') seeked = true;
    if (st === 'done' && !ended) ended = Date.now();
    if (ended && Date.now() - ended > 10000) break;
    await sleep(200);
  }
  const res = await p.evaluate(() => {
    const am = __dj.Automix, n = __pcm.reduce((s, c) => s + c[0].length, 0), sr = __dj.ctx.sampleRate;
    const L = new Int16Array(n * 2); let i = 0;
    for (const [l, r] of __pcm) for (let k = 0; k < l.length; k++) { L[i++] = Math.max(-1, Math.min(1, l[k])) * 32767; L[i++] = Math.max(-1, Math.min(1, r[k])) * 32767; }
    let s = ''; const u8 = new Uint8Array(L.buffer); for (let k = 0; k < u8.length; k += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(k, k + 0x8000));
    const T = __dj.lib.tracks;
    return { b64: btoa(s), sr, t0: __t0, mark: __mark, names: [__dj.decks.A.track, __dj.decks.B.track].map((t) => t && { t: t.name, bpm: t.a && t.a.bpm, key: t.a && t.a.camelot }) };
  });
  fs.mkdirSync(OUT, { recursive: true });
  const raw = '/tmp/switch.s16'; fs.writeFileSync(raw, Buffer.from(res.b64, 'base64'));
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 's16le', '-ar', String(res.sr), '-ac', '2', '-i', raw, '-af', 'afade=t=in:d=1.5,areverse,afade=t=in:d=3,areverse', '-c:a', 'aac', '-b:a', '160k', path.join(OUT, 'switch.m4a')]);
  const m = res.mark, rel = (t) => t != null && res.t0 != null ? +(t - res.t0).toFixed(2) : null;
  const info = { style: m.plan && m.plan.style, beats: m.plan && m.plan.L, start: rel(m.start), drop: rel(m.dropT), end: rel(m.end), tracks: res.names };
  info.len = +parseFloat(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(OUT, 'switch.m4a')]).toString()).toFixed(2);
  fs.writeFileSync(path.join(OUT, 'switch.json'), JSON.stringify(info, null, 1));
  console.log(JSON.stringify(info), 'errori', errs.slice(0, 5));
  await b.close();
})();
