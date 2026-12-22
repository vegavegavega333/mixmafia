// Set simulato in Automix completo con brani generati di verità nota (/tmp/sim, truth.json).
// Misura sull'audio reale di ogni canale (dopo EQ/fader/crossfader): allineamento dei beat rispetto alla griglia VERA
// dei brani, scambio dei bassi (sovrapposizione, buco, momento rispetto al downbeat), voci sovrapposte, drop centrato.
// Per accelerare, prima di ogni transizione il brano in onda salta a ~12 beat dal punto di mix.
// uso: node sim_set.js [numeroTransizioni] [cartella]   (READY=1 aspetta voce e parti prima di saltare al passaggio)
const puppeteer = require('puppeteer-core'); const path = require('path'); const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const N = +process.argv[2] || 17, DIR = process.argv[3] || '/tmp/sim';
const truth = JSON.parse(fs.readFileSync(DIR + '/truth.json')); const TR = Object.fromEntries(truth.flatMap(t => [[t.name + '.wav', t], [t.name + '.mp3', t]]));
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmsim' + process.pid + Date.now(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  if (process.env.CPU) { const c = await p.target().createCDPSession(); await c.send('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU }); console.log('CPU rallentata', process.env.CPU, 'volte'); }
  await p.evaluateOnNewDocument(() => { window.__lt = []; try { new PerformanceObserver(l => { for (const e of l.getEntries()) __lt.push(e.duration); }).observe({ entryTypes: ['longtask'] }); } catch (e) { } });
  if (process.env.NOLOCK) await p.evaluateOnNewDocument(() => { window.__NOLOCK = 1; });
  if (process.env.LOCK) await p.evaluateOnNewDocument(() => { localStorage.mmKeylock = 'AB'; }); // tonalità bloccata sui due deck: gli switch devono restare uguali
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const files = fs.readdirSync(DIR).filter(f => /\.(wav|mp3)$/.test(f)).map(f => path.join(DIR, f));
  const t0a = Date.now();
  await (await p.$('#fileInput')).uploadFile(...files);
  await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.status === 'pronto' || t.status === 'errore'), { timeout: 300000, polling: 500 }, files.length);
  console.log('analisi libreria', files.length, 'brani in', ((Date.now() - t0a) / 1000).toFixed(1), 's');
  await p.evaluate(() => {
    const ctx = __dj.ctx || (window.__dj.audio && __dj.audio());
    // misuratori: LP 150 Hz (bassi), banda voce 400-2500 Hz sul centro meno i lati (gli accordi sono larghi, la voce al centro)
    function bq(type, f, sr, Q = 0.707) { const w = 2 * Math.PI * f / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * Q); let b0, b1, b2; if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; } else { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; } const a0 = 1 + al; return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: -2 * c / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 }; }
    function run(f, x) { const y = f.b0 * x + f.b1 * f.x1 + f.b2 * f.x2 - f.a1 * f.y1 - f.a2 * f.y2; f.x2 = f.x1; f.x1 = x; f.y2 = f.y1; f.y1 = y; return y; }
    class Meter { constructor(sr) { this.l1 = bq('lp', 150, sr); this.l2 = bq('lp', 150, sr); this.mh = bq('hp', 400, sr); this.ml = bq('lp', 2500, sr); this.sh = bq('hp', 400, sr); this.sl = bq('lp', 2500, sr); }
      block(L, R, i0, n) { let lo = 0, m = 0, s = 0, all = 0; for (let i = i0; i < i0 + n; i++) { const M = (L[i] + R[i]) / 2, S = (L[i] - R[i]) / 2; const l = run(this.l2, run(this.l1, M)); lo += l * l; const vm = run(this.ml, run(this.mh, M)), vs = run(this.sl, run(this.sh, S)); m += vm * vm; s += vs * vs; all += M * M + S * S; } return [Math.sqrt(lo / n), Math.sqrt(Math.max(0, m - s) / n), Math.sqrt(all / n)]; } }
    const H = 1024; window.__H = H; window.__raw = {}; window.__rec = { A: [], B: [] }; window.__log = [];
    window.__rawEnv = (d) => { const nm = d.track.name; if (__raw[nm]) return; const B = d.buffer, L = B.getChannelData(0), R = B.numberOfChannels > 1 ? B.getChannelData(1) : L, mt = new Meter(B.sampleRate), n = Math.floor(B.length / H); const lo = new Float32Array(n), vo = new Float32Array(n), al = new Float32Array(n); for (let k = 0; k < n; k++) { const r = mt.block(L, R, k * H, H); lo[k] = r[0]; vo[k] = r[1]; al[k] = r[2]; } __raw[nm] = { lo, vo, al, sr: B.sampleRate }; };
    for (const id of ['A', 'B']) {
      const d = __dj.decks[id], sp = __dj.ctx.createScriptProcessor(H, 2, 2), z = __dj.ctx.createGain(); z.gain.value = 0;
      const mt = new Meter(__dj.ctx.sampleRate);
      d.ch.xf.connect(sp); sp.connect(z); z.connect(__dj.ctx.destination);
      sp.onaudioprocess = (e) => { const t = e.playbackTime, L = e.inputBuffer.getChannelData(0), R = e.inputBuffer.getChannelData(1); const r = mt.block(L, R, 0, H);
        if (!d.track || !d.buffer) return; __rawEnv(d); __rec[id].push([t, d.playing ? d.posAt(t) : -1, d.playing ? d.rateAt(t) : 0, d.track.name, r[0], r[1], r[2]]); };
      window['__sp' + id] = sp;
    }
    const am = __dj.Automix, oc = am.commit.bind(am);
    am.commit = function (O, I, pl, tPrep) { const res = oc(O, I, pl, tPrep); const tr = this.trans; __log.push({ O: O.id, I: I.id, oName: O.track.name, iName: I.track.name, style: pl.style, L: pl.L, R: pl.R, where: pl.where, pace: pl.pace, inBeat: pl.inBeat, drop: pl.drop, swapK: pl.swapK, far: pl.far, land: pl.land, m: pl.m, rO: pl.rO, diff: pl.diff, tPrep, tStart: tr && tr.tStart, tEnd: tr && tr.tEnd, tail: tr && tr.tail, iBl: I.a.beatLen, iFirst: I.a.firstBeat, oBl: O.a.beatLen, oFirst: O.a.firstBeat }); return res; };
    document.querySelector('#amAuto').checked = true; document.querySelector('#amSwitch').value = 'random'; document.querySelector('#amPoint').value = 'smart';
  });
  await p.evaluate(async (ord, sty) => {
    if (sty) document.querySelector('#amSwitch').value = sty; if (window.__NOLOCK) __dj.Automix.phaseLock = () => {};
    const T = __dj.lib.tracks.slice().sort((a, b) => a.name.localeCompare(b.name));
    const t = ord ? T[0] : (T.find(t => t.name.includes('a_reg1')) || T[0]);
    if (ord) for (const x of T.slice(1)) __dj.Automix.add(x);
    await __dj.decks.A.load(t, { force: true }); await __dj.Automix.start(); }, !!process.env.ORDER, process.env.STYLE || '');
  let seeked = new Set(), last = 0, tStart = Date.now();
  while (true) {
    const st = await p.evaluate((seekedArr, ready) => {
      const am = __dj.Automix, O = am.lead; const n = __log.length;
      if (!am.on) return { n, off: true };
      if (am.plan && !am.trans && O && O.playing && O.a) {
        const key = O.track.name + '>' + (O.other.track && O.other.track.name);
        // READY=1: come in una serata vera, si aspetta che i due brani abbiano voce e parti (qui si salta quasi tutto il brano)
        const rdy = d => d.track.a.parts && d.buffer._voice; if (ready && !seekedArr.includes(key) && !(rdy(O) && rdy(O.other)) && !((window.__w = window.__w || {})[key] > 400)) { __w[key] = (__w[key] || 0) + 1; return { n }; }
        if (!seekedArr.includes(key)) { const target = am.prepBeat(am.plan) - 12, cur = O.beatOf(O.pos); if (cur < target - 4) O.seek(O.posOfBeat(target)); return { n, seek: key }; }
      }
      return { n, trans: !!am.trans };
    }, [...seeked], !!process.env.READY);
    if (st.seek) seeked.add(st.seek);
    if (st.n !== last) { last = st.n; const l = await p.evaluate(() => __log[__log.length - 1]); console.log(`#${st.n} ${l.oName} -> ${l.iName} · ${l.style} · L ${l.L} · ${l.where} · ${l.pace} · beat ${l.m}`); }
    if (st.off || (st.n >= N && !st.trans)) break;
    if (Date.now() - tStart > 40 * 60000) { console.log('timeout'); break; }
    await sleep(250);
  }
  await sleep(3000);
  const data = await p.evaluate(() => JSON.stringify({ rec: __rec, log: __log, H: __H, raw: Object.fromEntries(Object.entries(__raw).map(([k, v]) => [k, { sr: v.sr, lo: Array.from(v.lo, x => +x.toFixed(5)), vo: Array.from(v.vo, x => +x.toFixed(5)), al: Array.from(v.al, x => +x.toFixed(5)) }])) }));
  fs.writeFileSync((process.env.OUT || '/tmp/sim_data.json'), data);
  console.log('task lunghi', await p.evaluate(() => JSON.stringify({ n: __lt.length, max: Math.round(Math.max(0, ...__lt)), sopra100: __lt.filter(x => x > 100).length }))); console.log('ERRS', errs.slice(0, 10));
  await b.close();
  require('./sim_eval.js')((process.env.OUT || '/tmp/sim_data.json'), TR);
})();
