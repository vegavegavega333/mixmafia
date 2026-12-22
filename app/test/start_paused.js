// Tasto Automix con i due brani in pausa: la musica deve partire. E Play a mano deve sentirsi subito.
// uso: python3 -I test/gen_set.py /tmp/sim 7 && node build.js && node test/start_paused.js [cartella]
const puppeteer = require('puppeteer-core'); const path = require('path'); const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms)); const DIR = process.argv[2] || '/tmp/sim';
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x != null ? ' · ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmsp' + Date.now(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.setViewport({ width: 1500, height: 950 });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  // volume vero in uscita, con l'ora dell'orologio della pagina
  await p.evaluateOnNewDocument(() => {
    window.__out = []; const oc = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (d, ...a) {
      if (d === this.context.destination && !this.__z && !this.context.__tap) {
        const c = this.context, sp = c.createScriptProcessor(256, 2, 2), z = c.createGain(); z.__z = true; z.gain.value = 0; c.__tap = sp;
        sp.onaudioprocess = (e) => { const L = e.inputBuffer.getChannelData(0); let s = 0; for (const x of L) s += x * x; __out.push([performance.now(), Math.sqrt(s / L.length)]); };
        oc.call(this, sp); oc.call(sp, z); oc.call(z, d);
      }
      return oc.call(this, d, ...a);
    };
    window.addEventListener('pointerdown', () => { window.__press = performance.now(); }, true); window.addEventListener('keydown', () => { window.__press = performance.now(); }, true);
  });
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const files = fs.readdirSync(DIR).filter(f => /\.wav$/.test(f)).map(f => path.join(DIR, f));
  await (await p.$('#fileInput')).uploadFile(...files);
  await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 120000 }, files.length);
  await p.evaluate(() => { window.__T = n => __dj.lib.tracks.find(t => t.name.startsWith(n)); });
  await p.click('.tabs button[data-tab="automix"]');
  const S = () => p.evaluate(() => { const { A, B } = __dj.decks, am = __dj.Automix; return { on: am.on, one: !!am.oneShot, trans: !!am.trans, hold: __dj.Hold.on, lead: am.lead && am.lead.id, A: A.playing, B: B.playing, pa: +A.pos.toFixed(2), pb: +B.pos.toFixed(2), plan: !!am.plan, ctx: __dj.ctx.state }; });
  const load = (d, n, pos) => p.evaluate(async (d, n, pos) => { const D = __dj.decks[d]; await D.load(__T(n), { force: true }); D.seek(D.posOfBeat(pos)); }, d, n, pos);
  const reset = () => p.evaluate(() => { const { A, B } = __dj.decks, am = __dj.Automix; __dj.Hold.set(false); am.stop(); A.pause(); B.pause(); am.played.clear(); am.clear(); for (const d of [A, B]) { d.ch.resetAuto(); d.rateNow = 1; d.setRate(1); } });
  // millisecondi dalla pressione al primo suono; null = silenzio
  const heard = async (ms = 1500) => { await sleep(ms); return p.evaluate(() => { const o = __out.find(([t, v]) => t > __press && v > 0.004); return o ? Math.round(o[0] - __press) : null; }); };
  const quiet = async (ms = 500) => { await sleep(ms); return p.evaluate(() => { const o = __out[__out.length - 1]; return __dj.ctx.state !== 'running' || o[1] < 0.004; }); };
  const am = () => p.click('#amToggle'), play = d => p.click(`#deck${d} .play`);
  let s, h;

  console.log('--- Automix spento, due brani fermi a metà');
  await load('A', 'house1', 64); await load('B', 'house2', 64); let s0 = await S(); await am(); h = await heard(); s = await S();
  ok('parte il deck A dal punto in cui era', s.on && s.A && !s.B && s.pa > s0.pa && s.pa < s0.pa + 2, [s0.pa, s.pa]); ok('si sente subito', h != null && h < 250, h);

  console.log('--- Automix acceso, brano messo in pausa');
  await play('A'); ok('pausa vera', await quiet()); s0 = await S(); await am(); h = await heard(); s = await S();
  ok('Automix riparte dallo stesso punto', s.on && s.lead === 'A' && s.A && s.pa > s0.pa && s.pa < s0.pa + 2, s); ok('si sente subito', h != null && h < 250, h);
  await am(); await sleep(400); s = await S(); ok('con la musica in onda il tasto spegne e il brano continua', !s.on && s.A, s);

  console.log('--- fermo il deck B, suonato per ultimo');
  await reset(); await load('A', 'house1', 64); await load('B', 'house2', 64); await play('B'); await sleep(1200); await play('B'); await sleep(300);
  await am(); h = await heard(); s = await S(); ok('riparte B, non A', s.on && s.lead === 'B' && s.B && !s.A, s); ok('si sente subito', h != null && h < 250, h);

  console.log('--- pausa a metà transizione');
  await reset(); await load('A', 'house1', 64); await load('B', 'house2', 64); await am(); await sleep(1500);
  await p.evaluate(() => { const am = __dj.Automix, O = am.lead; am.plan = am.makePlan(O, O.other, 'now', 'bassswap'); });
  await p.waitForFunction(() => { const t = __dj.Automix.trans; return t && __dj.ctx.currentTime > t.tStart + 1.5; }, { timeout: 40000 });
  await play('A'); ok('congelata', await quiet() && (await S()).hold); s0 = await S(); await am(); h = await heard(); s = await S();
  ok('la transizione riprende da dov\'era', s.on && !s.one && !s.hold && s.trans && s.pa > s0.pa && s.pb > s0.pb, s); ok('si sente subito', h != null && h < 300, h);

  console.log('--- fine brano');
  await reset(); await load('A', 'house1', 64); await load('B', 'house2', 64);
  await p.evaluate(() => { const A = __dj.decks.A; A.seek(A.buffer.duration - 0.6); }); await play('A'); await sleep(1500); await am(); h = await heard(); s = await S();
  ok('deck A finito: parte B', s.on && s.B, s); ok('si sente subito', h != null && h < 250, h);

  console.log('--- Play a mano');
  for (const id of ['A', 'B']) {
    await reset(); await load('A', 'house1', 64); await load('B', 'house2', 64); await play(id); h = await heard(); ok(`deck ${id}, Automix spento`, h != null && h < 150, h);
    await play(id); await sleep(600); await play(id); h = await heard(); ok(`deck ${id}, dopo una pausa`, h != null && h < 150, h);
  }
  await reset(); await load('A', 'house1', 64); await load('B', 'house2', 64); await am(); await sleep(2500); await play('A'); await sleep(600);
  await play('A'); h = await heard(); ok('deck in onda con Automix acceso', h != null && h < 150, h);
  await play('A'); await sleep(600); await play('B'); h = await heard(); s = await S(); ok('l\'altro deck con Automix acceso', h != null && h < 150, h); ok('e l\'Automix segue quel deck', s.on && s.lead === 'B' && s.B, s);
  await p.waitForFunction(() => __dj.Automix.plan, { timeout: 15000 }); s = await S(); ok('con il prossimo pronto e B in onda', s.B && s.plan && s.lead === 'B', s);
  await reset(); await load('A', 'house1', 64); await play('A'); await sleep(800); await play('A'); await am(); await sleep(1500); await am(); await play('A'); await sleep(500); await play('A'); h = await heard(); ok('dopo aver spento l\'Automix', h != null && h < 150, h);
  await reset(); await load('A', 'house1', 64); await p.evaluate(() => { const A = __dj.decks.A; A.load(__T('trap1'), { force: true }); A.el.querySelector('.play').click(); window.__press = performance.now(); }); h = await heard(3000);
  ok('Play premuto mentre il brano si carica: parte quello nuovo', h != null && await p.evaluate(() => { const A = __dj.decks.A; return A.playing && A.track === __T('trap1') && A.src.buffer === A.buffer; }), h);

  console.log('--- casi particolari');
  await reset(); await load('A', 'house1', 64); await load('B', 'house2', 64); await am(); await sleep(1000);
  const lbl = () => p.$eval('#amToggle .am-golbl', e => e.textContent); let l1 = await lbl(); await play('A'); const l2 = await lbl(); await play('A'); const l3 = await lbl(); ok('scritta del tasto', l1 === 'Ferma Automix' && l2 === 'Riprendi Automix' && l3 === l1, [l1, l2, l3]);
  await p.evaluate(() => { __dj.Hands.setBrake(__dj.decks.A, 1); }); await play('A'); await sleep(300); await am(); await sleep(1500); s = await S(); ok('Automix durante la frenata del vinile: riparte', s.on && s.A, s); await p.evaluate(() => { __dj.Hands.setBrake(__dj.decks.A, 0); });
  await reset(); await load('A', 'house1', 64); await p.evaluate(() => { const A = __dj.decks.A; window.__a = A.track.a; A.track.a = null; A.a = null; }); await am(); h = await heard(); s = await S(); ok('brano non ancora analizzato: parte lo stesso', s.on && s.A && h != null && h < 250, h);
  await p.evaluate(() => { const A = __dj.decks.A; if (!A.track.a) A.track.a = __a; A.regrid(); }); await p.waitForFunction(() => __dj.Automix.plan, { timeout: 15000 }).then(() => ok('e a fine analisi prepara il prossimo', true), () => ok('e a fine analisi prepara il prossimo', false));
  ok('nessun errore', !errs.length, errs.join(' | ')); await b.close(); console.log(bad ? bad + ' FAIL' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
