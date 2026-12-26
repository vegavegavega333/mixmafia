// Brano cambiato all'ultimo sul deck che entra, a switch già partito (Vega, 26/12): il deck in onda continua, il nuovo si carica, lo switch si rifà.
// uso: python3 -I test/gen_set.py /tmp/sim 7 && node build.js && node test/cambio_volo.js [cartella] [uscita = solo l'uscita del brano sostituito]
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), sleep = ms => new Promise(r => setTimeout(r, ms)), DIR = process.argv[2] || '/tmp/sim';
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x != null ? ' · ' + JSON.stringify(x) : '')); };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  // due pagine insieme, ognuna con le sue prove
  const open = async () => {
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({ width: 1500, height: 950 }); p.on('pageerror', e => errs.push(e.message));
  // volume vero in uscita, sull'orologio dell'audio
  await p.evaluateOnNewDocument(() => {
    window.__out = []; const oc = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (d, ...a) {
      if (d === this.context.destination && !this.__z && !this.context.__tap) {
        const c = this.context, sp = c.createScriptProcessor(1024, 2, 2), z = c.createGain(); z.__z = true; z.gain.value = 0; c.__tap = sp;
        sp.onaudioprocess = (e) => { const L = e.inputBuffer.getChannelData(0); let s = 0; for (const x of L) s += x * x; __out.push([e.playbackTime, Math.sqrt(s / L.length)]); };
        oc.call(this, sp); oc.call(sp, z); oc.call(z, d);
      }
      return oc.call(this, d, ...a);
    };
  });
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const files = fs.readdirSync(DIR).filter(f => /\.wav$/.test(f)).map(f => path.join(DIR, f));
  await (await p.$('#fileInput')).uploadFile(...files);
  await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 120000 }, files.length);
  await p.evaluate(() => { window.__T = n => __dj.lib.tracks.find(t => t.name.startsWith(n)); });
  // silenzio più lungo (s) da un istante dell'orologio audio in poi
  const gap = (t0) => p.evaluate((t0) => { let run = 0, mx = 0, pt = null; for (const [t, v] of __out) { if (t < t0) continue; if (v < 0.004) { run += pt == null ? 0 : t - pt; mx = Math.max(mx, run); } else run = 0; pt = t; } return +mx.toFixed(2); }, t0);
  const S = () => p.evaluate(() => { const { A, B } = __dj.decks, am = __dj.Automix, g = B.ch; return { on: am.on, trans: !!am.trans, hold: __dj.Hold.on, re: !!am._re, load: !!am._loading, lead: am.lead && am.lead.id, A: A.playing, B: B.playing, At: A.track.name, plan: am.plan && { mode: am.plan.mode, m: am.plan.m }, bB: +B.beatOf(B.pos).toFixed(1), rate: +B.rate.toFixed(3), vol: +g.autoGain.gain.value.toFixed(2), gate: +g.gate.gain.value.toFixed(2), low: +g.autoLow.gain.value.toFixed(1), hp: Math.round(g.autoHP.frequency.value), now: __dj.ctx.currentTime }; });
  // da B verso A, come Vega: switch "style" partito e arrivato alla frazione "at"
  const go = async (style, at, from = 64) => {
    await p.evaluate(async (from) => {
      const { A, B } = __dj.decks, am = __dj.Automix; __dj.Hold.set(false); am.stop(); A.pause(); B.pause(); am.played.clear(); am.clear(); for (const d of [A, B]) { d.ch.resetAuto(); d.rateNow = 1; d.setRate(1); }
      await A.load(__T('house2'), { force: true }); await B.load(__T('house1'), { force: true }); B.seek(from < 0 ? B.posOfBeat(B.a.lastSoundBeat + from) : B.posOfBeat(from)); B.play(); document.querySelector('#amLen').value = '16'; await am.start(A.track);
    }, from);
    await p.evaluate((style) => { const am = __dj.Automix, O = am.lead; am.plan = am.makePlan(O, O.other, 'now', style); }, style);
    await p.waitForFunction((at) => { const t = __dj.Automix.trans; return t && __dj.ctx.currentTime > t.tStart + (t.tEnd - t.tStart) * at; }, { timeout: 60000, polling: 30 }, at);
    return S();
  };
  const drop = (n) => p.evaluate((n) => { window.__r = __dj.decks.A.load(__T(n)); }, n), ready = () => p.waitForFunction(() => (__dj.Automix.plan || __dj.Automix.trans) && !__dj.Automix._re && !__dj.Automix._loading, { timeout: 30000 });
  const done = () => p.waitForFunction(() => __dj.Automix.lead.id === 'A' && !__dj.Automix.trans, { timeout: 60000 });

  return { p, gap, S, go, drop, ready, done };
  };
  // l'uscita del brano sostituito dipende da quanto si sente già
  const when = async ({ p, S, go }) => {
    const at = async (k, bass, vol) => { await go('bassswap', k); if (bass) await p.evaluate(() => { for (const [d, v] of [['A', 0], ['B', -40]]) { const g = __dj.decks[d].ch.autoLow.gain; g.cancelScheduledValues(0); g.setValueAtTime(v, __dj.ctx.currentTime); } }).then(() => sleep(60)); if (vol) await p.evaluate((v) => { const g = __dj.decks.A.ch.autoGain.gain; g.cancelScheduledValues(0); g.setValueAtTime(v, __dj.ctx.currentTime); }, vol).then(() => sleep(60));
      return p.evaluate(async () => { const { A, B } = __dj.decks, am = __dj.Automix, bd = am.trans.bd; let low = 0, vol = 1; A.load(__T('house3')); const re = am._re; for (let i = 0; i < 8; i++) { await new Promise(r => setTimeout(r, 15)); low = Math.min(low, B.ch.autoLow.gain.value); vol = Math.min(vol, B.ch.autoGain.gain.value); } return { beat: +(re.out / bd).toFixed(2), suona: A.playing && A.track !== __T('house3'), low, vol }; }); };
    const a = await at(-0.04), b = await at(0.35, false, 0.2), c = await at(0.35), d = await at(0.6, true);
    ok('non si sente ancora: si cambia subito e B non si muove', a.beat === 0 && !a.suona && a.low > -0.1 && a.vol > 0.99, a); ok('appena accennato: esce in un beat', b.beat === 1, b);
    ok('ben presente: in due beat', c.beat === 2 && c.suona, c); ok('ha già i bassi: li ridà a fine battuta', d.beat >= 1 && d.beat <= 5 && d.low < -20, d);
  };
  const mid = async ({ gap, S, go, drop, ready, done }) => {
  for (const [style, at] of [['bassswap', 0.5], ['looproll', 0.93], ['tapestop', 0.95]]) {
    const s0 = await go(style, at); await drop('house3'); await sleep(2600); let s = await S();
    ok(style + ': B torna intero e continua, l\'Automix resta acceso', s.on && !s.hold && s.B && s.lead === 'B' && s.bB > s0.bB && s.vol > 0.98 && s.gate > 0.98 && s.low > -1 && s.hp < 12 && s.rate > 0.8, s);
    await ready(); s = await S(); ok(style + ': nuovo brano su A, switch rifatto da subito', s.At.startsWith('house3') && (s.trans || (s.plan.mode === 'now' && s.plan.m - s.bB < 40)), s);
    if (style !== 'looproll') { await done(); s = await S(); ok(style + ': lo switch arriva in fondo col brano nuovo', s.A && s.At.startsWith('house3'), s.At); } const g = await gap(s0.now); ok('musica mai ferma', g < 0.25, g);
  }
  };
  const rest = async ({ p, gap, S, go, drop, ready, done }) => {
  let s0 = await go('echo', 0.8, -44); await drop('trap1'); await ready(); let s = await S();
  ok('B torna indietro a tempo e ha strada', s.B && s.At.startsWith('trap1') && await p.evaluate(() => { const B = __dj.decks.B; return B.a.lastSoundBeat - B.beatOf(B.pos) > 30; }), s);
  await done(); let g = await gap(s0.now); ok('musica mai ferma', g < 0.25, g);

  s0 = await go('bassswap', 0.3);
  await p.evaluate(() => { const t = __T('trap2'); window.__a = t.a; t.a = null; t.status = 'analisi…'; __dj.Analyzer.bump = () => { }; }); await drop('trap2'); await sleep(1500); s = await S();
  ok('in attesa dell\'analisi B continua', s.B && s.re && !s.plan && s.vol > 0.98, s); ok('lo dice nella scheda', await p.evaluate(() => document.querySelector('#amState').textContent.includes('Cambio al volo')));
  await drop('house3'); await ready(); s = await S(); ok('vale l\'ultimo scelto', s.At.startsWith('house3') && s.B, s.At); await p.evaluate(() => { const t = __T('trap2'); t.a = __a; t.status = 'pronto'; });
  await done(); g = await gap(s0.now); ok('musica mai ferma', g < 0.25, g);

  s0 = await go('bassswap', 0.4); await p.evaluate(() => { const t = Object.assign({}, __T('house3'), { id: 9999, key: 'rotto', file: new File(['x'], 'rotto.wav'), name: 'rotto.wav', title: 'rotto', _sp: null, _same: null }); window.__r = __dj.decks.A.load(t); });
  await ready(); s = await S(); ok('resta il brano di prima e lo switch si rifà', s.At.startsWith('house2') && s.B && (s.plan || s.trans), s);

  await go('bassswap', 0.4); await p.$eval('#deckA .play', e => e.click()); await sleep(200); ok('Pausa: tutto fermo', (await S()).hold); await drop('house3'); await ready(); s = await S(); ok('caricato, la pausa resta', s.hold && s.At.startsWith('house3'), s);
  await p.$eval('#deckB .play', e => e.click()); await sleep(500); const s1 = await S(); ok('Play: B riparte intero dallo stesso punto', !s1.hold && s1.B && s1.bB >= s.bB && s1.bB < s.bB + 3 && s1.vol > 0.98, s1); await done(); ok('e lo switch si fa', (await S()).At.startsWith('house3'));

  await go('bassswap', 0.3);
  s = await p.evaluate(async () => { const { A, B } = __dj.decks, a = await B.load(__T('house3')), m = document.querySelector('#toast').textContent, c = await A.load(__T('house1')), d = await A.load(A.track); return { a, m, c, d, tr: !!__dj.Automix.trans }; });
  ok('il deck che esce, il brano in onda e quello già in arrivo non toccano lo switch', s.a === false && s.c === false && s.d === false && s.tr && /sta uscendo/.test(s.m), s);
  await drop('house3'); await sleep(50); await p.evaluate(() => __dj.Automix.stop()); await sleep(2800); s = await S(); ok('Automix spento durante il cambio: B continua', !s.on && s.B && !s.A && s.At.startsWith('house3') && !s.load && !s.re, s);
  };
  const [x, y] = await Promise.all([open(), open()]); if (process.argv[3] === 'uscita') await when(x); else await Promise.all([mid(x).then(() => when(x)), rest(y)]);
  ok('nessun errore', !errs.length, errs); console.log(bad ? bad + ' FAIL' : 'TUTTO OK'); await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
