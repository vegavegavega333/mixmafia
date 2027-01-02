// Ingresso del prossimo brano (Auto, Intro, Drop) e "Mixa ora". Uso: node build.js && node test/entry_sticky.js brano1 brano2 brano3 (es. da gen_set.py)
const puppeteer = require('puppeteer-core'), path = require('path'), sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mme' + Date.now(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await (await p.$('#fileInput')).uploadFile(...process.argv.slice(2, 5));
  await p.waitForFunction(() => __dj.lib.tracks.length === 3 && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 60000 });
  await p.evaluate(async () => { const T = __dj.lib.tracks; __dj.Automix.add(T[1]); __dj.Automix.add(T[2]); await __dj.decks.A.load(T[0]); await __dj.Automix.start(); });
  await p.waitForFunction(() => __dj.Automix.plan, { timeout: 20000 });
  const g = () => p.evaluate(() => { const pl = __dj.Automix.plan, I = __dj.Automix.lead.other; return { entra: pl.inBeat, drop: pl.drop, L: pl.L, m: pl.m, fermoA: +I.beatOf(I.pausedPos).toFixed(2), primo: I.a.firstSoundBeat, on: [...document.querySelectorAll('[data-ent].on')].map(x => x.dataset.ent).join() }; });
  const at = (x) => Math.abs(x.fermoA - x.entra) < 0.1; let x = await g();
  ok('auto: entra prima del drop, deck fermo sul punto di ingresso', x.entra < x.drop && at(x), x);
  for (const [k, f] of [['intro', x => x.entra <= x.primo + 1], ['drop', x => x.entra === x.drop], ['intro', x => x.entra <= x.primo + 1]]) { await p.click(`[data-ent="${k}"]`); await sleep(250); x = await g(); ok(k + ': il deck si sposta sul punto di ingresso', f(x) && at(x) && x.on === k, x); }
  // il conto alla rovescia cambia ogni secondo: il tasto deve restare lo stesso, altrimenti un clic lento si perde
  ok('i tasti Ingresso non vengono rifatti ogni secondo', await p.evaluate(async () => { const b = document.querySelector('[data-ent="drop"]'), c = document.querySelector('#amState .am-left').textContent; await new Promise(r => setTimeout(r, 2500)); return b.isConnected && document.querySelector('#amState .am-left').textContent !== c; }));
  const cur = await p.evaluate(() => { const O = __dj.Automix.lead; return O.beatOf(O.pos); });
  await p.evaluate(() => __dj.Automix.mixNow()); x = await g(); ok('Mixa ora: entro 8 battute', x.m - cur < 40 && x.m > cur, { ora: cur, m: x.m });
  await p.waitForFunction(() => __dj.Automix.trans && __dj.ctx.currentTime > __dj.Automix.trans.tStart + 0.3, { timeout: 40000 });
  // lo Scambio voce, voluto così, mette sotto la voce del vecchio la base del drop del nuovo, a cui arriva dalla sua intro
  ok('parte dall\'intro (Scambio voce: dalle battute che portano al drop, o dal drop)', await p.evaluate((drop) => { const t = __dj.Automix.trans, I = t.I, b = I.beatOf(I.pos) - (t.x.p.rise ? drop - t.x.p.rise : t.style === 'vocalswap' || (t.style === 'weave' && I.beatOf(I.pos) >= drop) ? drop : 0); return b >= 0 && b < 4; }, x.drop));
  await p.waitForFunction(() => !__dj.Automix.trans && __dj.Automix.plan, { timeout: 60000 }); await sleep(300); x = await g();
  ok('la scelta Intro resta per il brano dopo', x.on === 'intro' && x.entra <= x.primo + 1 && at(x), x);
  ok('nessun errore', !errs.length, errs); console.log(bad ? bad + ' errori' : 'TUTTO OK'); await b.close(); process.exit(bad ? 1 : 0);
})();
