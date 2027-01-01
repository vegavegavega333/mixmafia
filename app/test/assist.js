// Ausilio al set: mix a mano sbagliati apposta, con l'ausilio acceso e spento. node build.js && node test/assist.js [cartella di gen_set.py] [cartella screenshot]
const puppeteer = require('puppeteer-core'), path = require('path'), os = require('os'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIR = process.argv[2] || '/tmp/sim', SHOT = process.argv[3]; let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', m, x === undefined ? '' : JSON.stringify(x)); };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', userDataDir: path.join(os.tmpdir(), 'mmas' + Date.now()), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: SHOT ? 2 : 1 }); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_/.test(m.text())) errs.push(m.text()); });
  const shot = async (n) => { if (SHOT) await p.screenshot({ path: `${SHOT}/${n}.png` }); };
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await (await p.$('#fileInput')).uploadFile(...['house1', 'house2', 'reg1'].map((f) => path.join(DIR, f + '.wav')));
  await p.waitForFunction(() => __dj.lib.tracks.length === 3 && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 120000 });
  // interruttore: spento di partenza, si accende da Impostazioni > Set e resta
  let r = await p.evaluate(() => { const S = __dj.Settings; S.open('live'); const c = document.querySelector('#stAssist'), was = c.checked; c.click(); return { was, on: S.s.assist, saved: JSON.parse(localStorage.mmSettings).assist }; });
  ok(!r.was && r.on && r.saved, 'spento di partenza, si accende dalle impostazioni', r); await sleep(500); await shot('impostazioni');
  await p.evaluate(() => {
    __dj.Settings.close(); const D = window.D = __dj.decks, AS = window.AS = __dj.Assist; window.T = (n) => __dj.lib.tracks.find((t) => t.name.startsWith(n)); window.zz = (ms) => new Promise((r) => setTimeout(r, ms));
    window.wait = async (f, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await zz(15); } return false; };
    window.vol = (id, v) => { const f = document.querySelector(`.ch[data-ch="${id}"] .fader`); f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); };
    window.pitch = (d, r) => { const s = d.el.querySelector('.pitchSl'); s.value = (r - 1) / d.range; s.dispatchEvent(new Event('input', { bubbles: true })); };
    window.beat = (d) => d.beatOf(d.pos);
    window.ph = (mult = 1) => { const t = __dj.ctx.currentTime, e = D.B.beatOf(D.B.posAt(t)) * mult - D.A.beatOf(D.A.posAt(t)); return Math.abs(e - Math.round(e)); };
    window.set = (v) => __dj.Settings.set('assist', v); window.low = (d) => { const s = AS.S[d.id]; return s && s.low ? s.low.gain.value : 0; };
    window.start = async (a, b, at) => { D.A.stop(); D.B.stop(); __dj.Pairs.last = null; __dj.setXfader && __dj.setXfader(0.5); vol('A', 0.85); vol('B', 0); await zz(300); await D.A.load(T(a), { force: true }); await D.B.load(T(b), { force: true }); D.A.play(undefined, D.A.posOfBeat(at)); await zz(400); };
  });
  // 1. Play premuto fuori tempo, senza SYNC: spento resta fuori, acceso va a tempo
  const late = async (on) => p.evaluate(async (on) => { set(on); await start('house1', 'house2', 40); await wait(() => { const k = beat(D.A) % 1; return k > 0.3 && k < 0.4; }); D.B.toggle(); vol('B', 0.6); await zz(1500); return { e: +ph().toFixed(3), dB: +(D.B.effBpm() - D.A.effBpm()).toFixed(2), a: D.A.rate }; }, on);
  r = await late(false); ok(Math.abs(r.dB) > 1 && r.a === 1, 'spento: non tocca niente', r);
  r = await late(true); ok(r.e < 0.02 && Math.abs(r.dB) < 0.6 && r.a === 1, 'Play fuori tempo: entra a tempo, chi è in onda non si muove', r);
  // 2. pitch e piatto sbagliati durante il mix: rientra piano e senza salti
  r = await p.evaluate(async () => { pitch(D.B, D.B.rate * 1.03); await zz(500); const off = D.B.effBpm() - D.A.effBpm(), src = D.B.src; const back = await wait(() => ph() < 0.012 && Math.abs(D.B.effBpm() - D.A.effBpm()) < 0.4, 9000); await zz(600); return { off: +off.toFixed(2), back, e: +ph().toFixed(4), jump: D.B.src !== src }; });
  ok(r.off > 2 && r.back && r.e < 0.02 && !r.jump, 'pitch sbagliato: lascia fare la mano, poi rimette a tempo senza salti', r);
  r = await p.evaluate(async () => { D.B._nudgeBase = D.B.rate; D.B.setRate(D.B.rate * 1.04); await zz(1300); D.B.setRate(D.B._nudgeBase); D.B._nudgeBase = null; const e = ph(); const top = []; const t = Date.now(); while (Date.now() - t < 7000) { top.push(Math.abs(D.B.rate / (D.A.effBpm() / D.B.a.bpm) - 1)); await zz(50); } return { e: +e.toFixed(3), max: +Math.max(...top).toFixed(3), end: +ph().toFixed(4) }; });
  ok(r.e > 0.06 && r.end < 0.02 && r.max < 0.045, 'spinta di troppo: rientra con una correzione leggera', r);
  // 3. hot cue a metà beat: si atterra a tempo
  r = await p.evaluate(async () => { D.B.hot[0] = D.B.posOfBeat(64); await wait(() => { const k = beat(D.A) % 1; return k > 0.4 && k < 0.5; }); D.B.hotCue(0); await zz(120); return { e: +ph().toFixed(3), at: +beat(D.B).toFixed(1) }; });
  ok(r.e < 0.03 && r.at > 63 && r.at < 66, 'hot cue fuori tempo: atterra a tempo', r); await shot('mix');
  // il controllo dell'ausilio capita proprio nei 30 ms in cui il brano saltato non è ancora ripartito: non deve toccarlo
  r = await p.evaluate(async () => { await wait(() => ph() < 0.004, 6000); await wait(() => { const k = beat(D.A) % 1; return k > 0.4 && k < 0.5; }); D.B.hotCue(0); const presto = D.B.segs[0].t > __dj.ctx.currentTime; AS.tick(); await zz(120); return { presto, e: +ph().toFixed(3) }; });
  ok(r.presto && r.e < 0.01, 'hot cue: il controllo mentre riparte non lo sposta', r);
  // 4. bassi: uno solo per volta, il passaggio quando il nuovo supera il vecchio; taglio secco: subito pieni
  r = await p.evaluate(async () => { const a0 = low(D.A), b0 = low(D.B); vol('B', 0.85); vol('A', 0.6); await zz(2600); const a1 = low(D.A), b1 = low(D.B), kn = document.querySelector('.ch[data-ch="B"] .knob[data-k="low"]').dataset.v; vol('A', 0); await zz(900); return { a0, b0, a1, b1, b2: low(D.B), kn, lead: AS.L.id }; });
  ok(r.a0 > -1 && r.b0 < -14 && r.a1 < -14 && r.b1 > -1 && +r.kn === 0, 'bassi a un deck solo, poi passano al nuovo; manopole ferme', r); ok(r.b2 > -1 && r.lead === 'B', 'finito il mix comanda il nuovo, intero', r);
  r = await p.evaluate(async () => { await start('house1', 'house2', 40); D.B.toggle(); await zz(700); const pre = low(D.B); vol('B', 0.85); vol('A', 0); await zz(40); return { pre, now: low(D.B) }; });
  ok(r.pre < -14 && r.now > -2, 'taglio secco: i bassi del nuovo ci sono subito', r);
  // bassi già tolti a mano: non ci mette del suo
  r = await p.evaluate(async () => { await start('house1', 'house2', 40); D.B.toggle(); vol('B', 0.7); await zz(300); const k = document.querySelector('.ch[data-ch="A"] .knob[data-k="low"]'); for (let i = 0; i < 20; i++) k.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, cancelable: true })); await zz(900); const o = [+k.dataset.v, low(D.A), low(D.B)]; k.dispatchEvent(new MouseEvent('dblclick')); return o; });
  ok(r[0] < -0.9 && r[1] > -1 && r[2] > -1, 'bassi tolti a mano: decide il DJ', r);
  // 5. SYNC libera il deck
  r = await p.evaluate(async () => { D.B.syncBtn(); pitch(D.B, 1.05); await zz(1600); const free = D.B.rate; D.B.syncBtn(); await zz(1500); return { free, dB: +(D.B.effBpm() - D.A.effBpm()).toFixed(2), e: +ph().toFixed(3) }; });
  ok(Math.abs(r.free - 1.05) < 0.002 && Math.abs(r.dB) < 0.6 && r.e < 0.03, 'SYNC lascia libero il deck e lo riaggancia', r);
  // 6. BPM lontani (124 e 94): i due si vengono incontro, restano a tempo, e il nuovo finisce al suo BPM
  r = await p.evaluate(async () => {
    await start('house1', 'reg1', 40); const m = AS.mult; D.B.toggle(); const o = { mult: m, e: [], jump: 0 }; let la = D.A.rate; await zz(500);
    for (let i = 0; i <= 40; i++) { vol('B', Math.min(0.85, i * 0.045)); if (i > 20) vol('A', Math.max(0.1, 0.85 - (i - 20) * 0.04)); await zz(300); o.e.push(ph(m)); o.jump = Math.max(o.jump, Math.abs(D.A.rate - la)); la = D.A.rate; if (i === 20) o.mid = [D.A.rate, D.B.rate]; }
    o.end = [D.A.rate, D.B.rate]; o.kl = [__dj.Keylock.on.A, __dj.Keylock.on.B]; vol('A', 0); await zz(900); o.home = await wait(() => Math.abs(D.B.rate - 1) < 0.001, 14000); o.max = +Math.max(...o.e).toFixed(3); delete o.e; await zz(600); o.kl2 = __dj.Keylock.on.B; o.ls = localStorage.mmKeylock || ''; return o; });
  ok(r.max < 0.05 && r.mid[0] < 0.97 && r.mid[1] < 1.3 && r.jump < 0.03, 'BPM lontani: a tempo per tutto il mix, incontro graduale', r); ok(r.home && Math.abs(r.end[1] - 1) < 0.1 && r.kl[1] && !r.kl2 && !r.ls, 'il nuovo torna al suo BPM e il lucchetto si riapre', r);
  // taglio secco tra BPM lontani: subito al suo BPM
  r = await p.evaluate(async () => { await start('house1', 'reg1', 40); D.B.toggle(); await zz(500); const r0 = D.B.rate; vol('B', 0.85); vol('A', 0); await zz(1100); return { r0, r1: D.B.rate }; });
  ok(Math.abs(r.r0 - 1) > 0.2 && Math.abs(r.r1 - 1) < 0.001, 'taglio tra BPM lontani: il nuovo suona subito al suo BPM', r);
  // 7. effetto dimenticato: si spegne a fine frase; brano nuovo: senza effetti
  r = await p.evaluate(async () => { await start('house1', 'house2', 40); const H = __dj.Hands; H.fxDown(D.A); H.fxUp(D.A); await zz(500); const on = H.S.A.fx.on; await zz(12000); const still = H.S.A.fx.on; const off = await wait(() => !H.S.A.fx.on, 16000); return { on, still, off, k: +(((beat(D.A) - D.A.a.phraseOffset) % 16 + 16) % 16).toFixed(1), ...await (async () => { const h = document.querySelector('.asshud'), q = __dj.Pairs.el, busy = !q.hidden; const said = await wait(() => !h.hidden && /Effetto spento/.test(h.innerText), 30000); return { busy, said, msg: h.innerText }; })() }; });
  ok(r.on && r.still && r.off && r.k < 1.5 && r.said, 'effetto dimenticato: si spegne a fine frase e lo dice', r);
  // 8. il brano finisce e l'altro è pronto ma fermo: resta in loop, poi lascia andare
  r = await p.evaluate(async () => { const e = AS.endBeat(D.A); D.A.play(undefined, D.A.posOfBeat(e - 16)); const lp = await wait(() => D.A.loop, 9000), beats = D.A.loop && D.A.loop.beats, at = beat(D.A); await zz(5500); const go = D.A.playing && !!D.A.loop, msg = document.querySelector('.asshud').innerText; D.A.exitLoop(); await zz(700); return { e, lp, beats, at: +at.toFixed(1), go, msg, again: !!D.A.loop }; });
  ok(r.lp && r.beats === 8 && r.go && !r.again && /in loop/.test(r.msg), 'fine brano: tiene il loop finché serve, uscendo non insiste', r);
  // 9. spento, o con l'Automix: nodi a riposo
  r = await p.evaluate(async () => { await start('house1', 'house2', 40); D.B.toggle(); vol('B', 0.6); await zz(800); const x = low(D.B); __dj.Automix.start ? __dj.Automix.start() : __dj.Automix.toggle(); await zz(700); const am = low(D.B), live = AS.live; __dj.Automix.stop(); set(false); await zz(500); return { x, am, live, off: low(D.B), hud: document.querySelector('.asshud').hidden }; });
  ok(r.x < -14 && r.am > -1 && !r.live && r.off > -1 && r.hud, 'con l\'Automix o da spento non fa niente', r);
  ok(!errs.length, 'nessun errore', errs); await b.close(); console.log(bad ? bad + ' NO' : 'tutto ok'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
