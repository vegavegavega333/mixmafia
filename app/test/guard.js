// Protezioni durante il set: misura il volume reale in uscita (master) mentre si fanno i gesti che prima fermavano la musica.
// uso: python3 -I test/gen_set.py /tmp/sim 7 && node build.js && node test/guard.js [cartella]
const puppeteer = require('puppeteer-core'); const path = require('path'); const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms)); const DIR = process.argv[2] || '/tmp/sim';
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x != null ? ' · ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmg' + Date.now(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.setViewport({ width: 1500, height: 950 });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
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
  // silenzio più lungo (s) negli ultimi "sec" secondi
  const gap = (sec, thr = 0.004) => p.evaluate((sec, thr) => { const t1 = __out[__out.length - 1][0]; let run = 0, mx = 0, pt = null; for (const [t, v] of __out) { if (t < t1 - sec) continue; if (v < thr) { run += pt == null ? 0 : t - pt; mx = Math.max(mx, run); } else run = 0; pt = t; } return +mx.toFixed(2); }, sec, thr);
  const S = () => p.evaluate(() => { const { A, B } = __dj.decks, am = __dj.Automix; return { on: am.on, one: am.oneShot, trans: !!am.trans, lead: am.lead && am.lead.id, A: A.playing, B: B.playing, At: A.track && A.track.title, Bt: B.track && B.track.title, pa: +A.pos.toFixed(2), pb: +B.pos.toFixed(2), q: am.queue.map(t => t.title), hold: __dj.Hold.on, btn: document.querySelector('#amToggle').textContent, toast: document.querySelector('#toast').textContent, focus: document.querySelector('.deck.focus') && document.querySelector('.deck.focus').id }; });
  const reset = () => p.evaluate(async () => { const { A, B } = __dj.decks; __dj.Hold.set(false); __dj.Automix.stop(); A.pause(); B.pause(); __dj.Automix.played.clear(); __dj.Automix.clear(); for (const d of [A, B]) { d.ch.resetAuto(); d.rateNow = 1; d.setRate(1); } __xf(0.5); });
  await p.evaluate(() => { window.__xf = v => { const x = document.querySelector('#xfader'); x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); }; window.__T = n => __dj.lib.tracks.find(t => t.name.startsWith(n)); });
  const load = (d, n, pos) => p.evaluate(async (d, n, pos) => { await __dj.decks[d].load(__T(n), { force: true }); if (pos != null) __dj.decks[d].seek(__dj.decks[d].posOfBeat(pos)); }, d, n, pos);
  const pl = async ord => { await p.evaluate(ord => { const P = __dj.Playlists; let x = P.list.find(x => x.name === 'T'); if (!x) x = P.create('T', ['house1', 'house2', 'house3', 'reg1', 'reg2', 'trap1'].map(n => __T(n).key)); return void P.play(x, ord); }, ord); };

  console.log('--- brano a mano, poi Automix dalla playlist');
  await load('A', 'house1', 40); await p.click('#deckA .play'); await sleep(1500);
  let s0 = await S(); await pl(true); await sleep(3000); let s = await S();
  ok('il brano a mano continua', s.on && s.A && s.lead === 'A' && s.pa - s0.pa > 2.5 && s.At === s0.At, [s0.pa, s.pa]); ok('nessun silenzio', await gap(4.4) < 0.1, await gap(4.4));
  ok('in ordine: prossimo = house2', /house2/.test(s.Bt), s.Bt + ' | ' + s.q.join(','));
  console.log('--- in ordine -> per compatibilità');
  s0 = s; await pl(false); await sleep(3000); s = await S(); ok('continua lo stesso brano', s.on && s.A && s.At === s0.At && s.pa - s0.pa > 2.5, [s0.pa, s.pa]); ok('nessun silenzio', await gap(3) < 0.1, await gap(3)); ok('prossimo pronto e ordine nuovo', !!s.Bt && s.q.join() !== s0.q.join(), s.Bt + ' | ' + s.q.join(','));
  await pl(true); await pl(false); await pl(true); await sleep(3000); s = await S(); ok('cambi rapidi: vince l\'ultimo', /house2/.test(s.Bt) && s.q.slice(0, 4).join() === s0.q.slice(0, 4).join() && s.A, s.Bt + ' | ' + s.q.join(','));

  console.log('--- pausa in Automix');
  const space = () => p.keyboard.press('Space');
  await space(); await sleep(2500); s = await S(); let q0 = s.pa; ok('Spazio ferma', !s.A && !s.B && s.on, s); ok('silenzio vero', await gap(2) > 1.5, await gap(2)); await sleep(1000); s = await S(); ok('non parte il successivo', !s.B && s.pa === q0);
  await space(); await sleep(1200); s = await S(); ok('Spazio riprende da lì', s.A && s.pa > q0 && s.pa < q0 + 1.6, [q0, s.pa]);
  await p.click('#deckA .play'); await sleep(1200); s = await S(); ok('clic ferma', !s.A && !s.B); await p.click('#deckA .play'); await sleep(500);
  console.log('--- pausa a metà transizione');
  await p.evaluate(() => { document.querySelector('#amSwitch').value = 'bassswap'; const am = __dj.Automix, O = am.lead; am.plan = am.makePlan(O, O.other, 'now', 'bassswap'); });
  await p.waitForFunction(() => { const t = __dj.Automix.trans; return t && __dj.ctx.currentTime > t.tStart + 1.5; }, { timeout: 40000 });
  s0 = await S(); await space(); await sleep(300); s = await S(); const h1 = s; await sleep(2000); s = await S(); ok('congelata', s.hold && s.pa === h1.pa && s.pb === h1.pb && s.trans);
  await p.mouse.click(700, 930); await sleep(400); ok('un clic qualsiasi non la fa ripartire', (await S()).hold);
  await space(); await sleep(1000); s = await S(); ok('riprende e finisce', !s.hold && s.pa > h1.pa, [h1.pa, s.pa]);
  console.log('--- Ferma Automix a metà transizione');
  await p.click('.tabs button[data-tab="automix"]'); await p.click('#amToggle'); s = await S(); ok('finisce il cambio', s.trans && s.one, s.btn);
  await p.waitForFunction(() => !__dj.Automix.on, { timeout: 40000 }); await sleep(3000); s = await S(); ok('spento, il brano nuovo suona', !s.on && s.B && !s.A && s.btn === 'Avvia Automix' && s.focus === 'deckB', s.btn); ok('nessun silenzio', await gap(6) < 0.15, await gap(6));
  console.log('--- Ferma Automix normale');
  await p.click('#amToggle'); await sleep(2000); s0 = await S(); await p.click('#amToggle'); await sleep(2000); s = await S(); ok('il brano continua', !s.on && s[s0.lead] && !s[s0.lead === 'A' ? 'B' : 'A']); ok('nessun silenzio', await gap(4) < 0.15, await gap(4));

  console.log('--- CUE, caricamento, crossfader');
  await reset(); await load('A', 'house1', 40); await load('B', 'house2', 40); await p.click('#deckA .play'); await sleep(800);
  await p.click('#deckA .cue'); s = await S(); ok('CUE bloccato in play', s.A, s.toast);
  await p.evaluate(() => { __dj.decks.A.hot[0] = __dj.decks.A.posOfBeat(64); }); await p.click('#deckA .hot button'); await sleep(200); s = await S(); ok('hot cue libero', s.A && s.pa > 30, s.pa);
  ok('carico bloccato sul deck in onda', (await p.evaluate(async () => __dj.decks.A.load(__T('trap1')))) === false && (await S()).A);
  await p.click('#deckB .sync'); s = await p.evaluate(() => ({ s: __dj.decks.B.syncOn, f: document.querySelector('.deck.focus').id, a: __dj.decks.A.effBpm(), b: __dj.decks.B.effBpm() })); ok('SYNC al primo clic, priorità ad A', s.s && s.f === 'deckA' && Math.abs(s.a - s.b) < 0.02, s);
  await p.evaluate(() => __dj.decks.B.load(__T('house3'))); await p.click('#deckB .sync'); s = await p.evaluate(() => ({ s: __dj.decks.B.syncOn, a: __dj.decks.A.effBpm(), b: __dj.decks.B.effBpm() })); ok('SYNC al primo clic dopo un nuovo brano', s.s && Math.abs(s.a - s.b) < 0.02, s);
  await p.click('#amToggle'); await sleep(1500); await p.evaluate(() => __xf(1)); await sleep(1500); ok('crossfader in Automix', await gap(1.2) < 0.1, (await S()).toast);

  console.log('--- eco sui tagli secchi');
  const cut = async (name, steps, on, other) => {
    await reset(); await p.evaluate(on => __dj.Settings.set('cutEcho', on), on); await load('A', 'house1', 40); if (other) await load('B', 'house2', 40);
    await p.evaluate(() => __dj.decks.A.play()); if (other) await p.evaluate(() => __dj.decks.B.play()); await p.evaluate(() => __xf(0)); await sleep(1800);
    const r = await p.evaluate(async steps => { const t0 = __dj.ctx.currentTime; for (const [v, w] of steps) { __xf(v); if (w) await new Promise(r => setTimeout(r, w)); } const cutOn = __dj.decks.A.ch.cutOn; const t = __dj.ctx.currentTime; await new Promise(r => setTimeout(r, 5500)); const f = (a, b) => { const x = __out.filter(o => o[0] >= t + a && o[0] < t + b).map(o => o[1]); return +Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length).toFixed(4); }; return { cutOn, prima: +Math.sqrt(__out.filter(o => o[0] > t0 - 1 && o[0] < t0 - .05).reduce((s, o) => s + o[1] ** 2, 0) / 43).toFixed(4), s0_05: f(.05, .5), s05_1: f(.5, 1), s1_2: f(1, 2), s2_3: f(2, 3), s4_5: f(4.3, 5.2), max: +Math.max(...__out.filter(o => o[0] > t0).map(o => o[1])).toFixed(3) }; }, steps);
    console.log('   ', name, JSON.stringify(r)); return r;
  };
  const slam = [[0.3, 20], [0.7, 20], [1, 0]];
  let off = await cut('B ferma, eco spenta', slam, false, false), r = await cut('B ferma, eco accesa', slam, true, false);
  ok('senza eco: buco', off.s0_05 < 0.004 && off.s05_1 < 0.0005); ok('con eco: coperto, poi sfuma', r.cutOn && r.s0_05 > r.prima * 0.3 && r.s1_2 > 0.004 && r.s4_5 < 0.002);
  const o2 = await cut('B suona, eco spenta', slam, false, true); r = await cut('B suona, eco accesa', slam, true, true); ok('non copre B', r.cutOn && r.s0_05 < o2.s0_05 * 1.5 && Math.abs(r.s2_3 - o2.s2_3) < o2.s2_3 * 0.15);
  r = await cut('passaggio lento', Array.from({ length: 20 }, (_, i) => [(i + 1) / 20, 60]), true, true); ok('crossfade lento: niente eco', !r.cutOn);
  r = await cut('passaggio svelto 0,6 s', Array.from({ length: 20 }, (_, i) => [(i + 1) / 20, 30]), true, true); ok('dissolvenza svelta: niente eco', !r.cutOn);
  r = await cut('taglio e ritorno', [[1, 60], [0, 60]], true, false); ok('ritorno: eco via', !r.cutOn);

  console.log('--- fine brano in Automix');
  await reset(); await load('A', 'house1', 40); await p.evaluate(() => { document.querySelector('#amSwitch').value = 'random'; return __dj.Automix.start(); }); await sleep(800);
  await p.evaluate(() => { const A = __dj.decks.A; A.seek(A.buffer.duration - 0.6); }); await sleep(2500); s = await S(); ok('a fine brano parte da solo il prossimo', s.B && s.on, s);
  console.log('ERRS', errs); if (errs.length) bad++; await b.close(); console.log(bad ? bad + ' FALLITI' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
