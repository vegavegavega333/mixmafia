// Scheda Abbina senza Mashup live: niente tasto, elenco e "Prova" funzionano, Voce e Base sui deck restano.
// uso (da app/, dopo gen.py e node build.js): node test/abbina.js
const puppeteer = require('puppeteer-core'); const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let bad = 0; const ok = (n, c, x = '') => { console.log(c ? 'OK' : 'NO', n, x); if (!c) bad++; };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', userDataDir: require('path').join(require('os').tmpdir(), 'mmabb' + Date.now()), args: ['--no-sandbox', '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4', '--autoplay-policy=no-user-gesture-required'], defaultViewport: { width: 1440, height: 900 } });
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
  // al passaggio restano solo i due tasti; via il mouse tornano tonalità e percentuale
  const seen = () => p.evaluate(() => ['.keychip', '.score', '.qbs'].map((s) => +getComputedStyle(document.querySelector('#mashList .sug ' + s)).opacity).join());
  await p.mouse.move(5, 5); await sleep(300); const off = await seen(); await p.hover('#mashList .sug .t'); await sleep(300); const over = await seen(); await p.mouse.move(5, 5); await sleep(300);
  ok('al passaggio solo i due tasti', off === '1,1,0' && over === '0,0,1' && await seen() === off, off + ' > ' + over);
  // libreria grande: nei filtri i numeri non toccano la scritta accanto
  const gap = await p.evaluate(() => { const B = [...document.querySelectorAll('.mfilter button')], n = B.map((b) => b.querySelector('small').textContent); ['1974', '8', '131', '835'].forEach((v, i) => { B[i].querySelector('small').textContent = v; }); const R = B.map((b) => { const r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect(); }); B.forEach((b, i) => { b.querySelector('small').textContent = n[i]; }); return Math.min(...R.slice(1).map((r, i) => r.left - R[i].right)); });
  ok('filtri staccati con numeri grandi', gap >= 5, gap.toFixed(1) + ' px');
  // un brano compatibile trascinato (col mouse vero) su un deck si carica lì; su un deck in onda no
  const drag = async (to) => {
    await p.evaluate(() => document.querySelector('#mashList .sug').scrollIntoView({ block: 'center' }));
    const at = (s) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 3, r.top + r.height / 2]; }, s);
    const a = await at('#mashList .sug'), z = await at(to), id = await p.evaluate(() => +document.querySelector('#mashList .sug').dataset.cov);
    await p.mouse.move(...a); await p.mouse.down(); await p.mouse.move(a[0] - 30, a[1] - 30, { steps: 4 }); await p.mouse.move(...z, { steps: 8 }); for (let i = 1; i < 5; i++) { await sleep(100); await p.mouse.move(z[0] + i, z[1]); } // senza qualche passo fermo sul deck Chrome non manda il dragover
    const lit = await p.evaluate((s) => document.querySelector(s).classList.contains('drag'), to); await p.mouse.up(); await sleep(1500); return { id, lit };
  };
  const on = () => p.evaluate(() => ['A', 'B'].map((k) => __dj.decks[k].track && __dj.decks[k].track.id));
  await p.evaluate(() => { const d = __dj.decks.B; d.stop(); d.track = d.buffer = null; });
  let g = await drag('#deckB'), now = await on(); await p.waitForFunction(() => __dj.decks.B.track, { timeout: 15000 }).catch(() => { }); now = await on();
  ok('compatibile trascinato sul deck B', g.lit && now[1] === g.id, JSON.stringify({ g, now }));
  const was = now[0]; g = await drag('#deckA'); now = await on();
  ok('deck in onda protetto', g.lit && g.id !== was && now[0] === was && await p.evaluate(() => __dj.decks.A.playing), JSON.stringify({ g, now }));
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
