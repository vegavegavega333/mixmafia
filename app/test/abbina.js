// Scheda Abbina senza Mashup live: niente tasto, elenco e "Prova" funzionano, Voce e Base sui deck restano.
// uso (da app/, dopo gen.py e node build.js): node test/abbina.js
const puppeteer = require('puppeteer-core'); const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (n, c, x = '') => { console.log(c ? 'OK' : 'NO', n, x); if (!c) bad++; };
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmabb' + Date.now(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1440, height: 900 } });
  const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await (await p.$('#fileInput')).uploadFile(...[0, 1].map(i => path.resolve(__dirname, `t${i}.wav`)));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 120000 });
  await p.evaluate(async () => { await __dj.decks.A.load(__dj.lib.tracks[0]); await __dj.decks.B.load(__dj.lib.tracks[1]); __dj.decks.A.play(undefined, 20); });
  await sleep(500);
  await p.click('[data-tab="mashup"]'); await sleep(300);
  ok('nessun Mashup live nella pagina', await p.evaluate(() => !document.querySelector('.livemash') && !/mashup live/i.test(document.body.textContent.replace(/<script[\s\S]*/, '')) && !__dj.LiveMash));
  ok('elenco degli abbinamenti', await p.evaluate(() => document.querySelectorAll('#mashList .sug').length > 0));
  ok('il filtro si chiama Vicini', await p.evaluate(() => /^Vicini/.test(document.querySelector('[data-mf="mashup"]').textContent) && !/mashup/i.test(document.querySelector('#tab-mashup').textContent)));
  await p.screenshot({ path: path.resolve(__dirname, 'abbina.png') });
  await p.click('[data-tab="connect"]'); await p.click('.cn-midi summary'); await sleep(300);
  ok('niente Mashup live nella Console', await p.evaluate(() => !document.querySelector('[data-ml="livemash"]')));
  // tasto Voce: spegne e riaccende la voce del deck che suona
  const st = () => p.evaluate(() => { const c = __dj.decks.A.ch; return [+!!c.stemV, +!!c.stemI, +__dj.decks.A.playing]; });
  const voce = '.deck[data-deck="A"] .stem[data-stem="v"], #deckA .stem[data-stem="v"]';
  const sel = await p.evaluate((v) => { const e = document.querySelector(v) || __dj.decks.A.el.querySelector('.stem[data-stem="v"]'); e.id = 'tVoce'; __dj.decks.A.el.querySelector('.stem[data-stem="i"]').id = 'tBase'; return '#tVoce'; }, voce);
  await p.click(sel); await p.waitForFunction(() => !__dj.decks.A.ch.stemV, { timeout: 90000 }).catch(() => { });
  ok('Voce spenta', String(await st()) === '0,1,1', await st());
  await p.click(sel); await sleep(500);
  ok('Voce riaccesa', String(await st()) === '1,1,1', await st());
  await p.click('#tBase'); await sleep(500);
  ok('Base spenta', String(await st()) === '1,0,1', await st());
  await p.click('#tBase'); await sleep(500);
  ok('Base riaccesa', String(await st()) === '1,1,1', await st());
  // Prova: i due brani partono a tempo
  await p.evaluate(() => { __dj.decks.A.stop(); }); await sleep(300);
  await p.click('[data-tab="mashup"]'); await sleep(200);
  await p.evaluate(() => document.querySelector('#mashList [data-try]').click());
  await p.waitForFunction(() => __dj.decks.A.playing && __dj.decks.B.playing, { timeout: 15000 }).catch(() => { }); await sleep(1500);
  console.log('avviso:', await p.evaluate(() => document.querySelector('#toast').textContent));
  const t = await p.evaluate(() => { const { A, B } = __dj.decks; const f = (((A.beatOf(A.pos) - B.beatOf(B.pos)) % 1) + 1) % 1; return { a: A.playing, b: B.playing, d: Math.abs(A.effBpm() - B.effBpm()), f: Math.min(f, 1 - f) }; });
  ok('Prova: insieme e a tempo', t.a && t.b && t.d < 0.1 && t.f < 0.08, JSON.stringify(t));
  ok('nessun errore', !errs.length, errs.join(' | '));
  await b.close(); process.exit(bad ? 1 : 0);
})();
