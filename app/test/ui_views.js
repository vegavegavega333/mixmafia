// Prova della vista: Mix <-> Libreria mentre si suona, indicatore delle schede, riquadro Automix che non slitta,
// deck in onda evidenziato. Esce con codice 1 se qualcosa non va.
// uso: node ui_views.js [cartella wav] [cartella screenshot] [viste|deck]  (le due parti possono girare insieme)
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs');
const DIR = process.argv[2] || '/tmp/sim', OUT = process.argv[3] || '/tmp/ui', PART = process.argv[4] || 'tutto'; fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 700 } }); const errs = [], bad = []; p.on('pageerror', e => errs.push(e.message));
  const ok = (n, c, x) => { console.log(c ? 'OK  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); if (!c) bad.push(n); };
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const files = fs.readdirSync(DIR).filter(f => f.endsWith('.wav')).slice(0, 4).map(f => path.join(DIR, f));
  await p.setInputFiles('#fileInput', files);
  await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.status === 'pronto'), files.length, { timeout: 120000 });
  await p.evaluate(async () => { await __dj.decks.A.load(__dj.lib.tracks[0]); await __dj.decks.B.load(__dj.lib.tracks[1]); });
  const state = () => p.evaluate(() => {
    const px = id => { const c = document.getElementById(id); if (!c.width || !c.height || !c.offsetParent) return 0; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n / (c.width * c.height); };
    const vis = s => { const e = document.querySelector(s); if (!e || !e.offsetParent) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.top >= 0 && r.bottom <= innerHeight; };
    return { a: +px('waveA').toFixed(2), b: +px('waveB').toFixed(2), time: document.querySelector('#deckA .v.time').textContent, el: document.querySelector('#deckA .elapsed').textContent, secVis: vis('#deckA .v.time'), db: vis('#masterPk') && vis('#master'), vu: px('masterWave') > 0.02, air: document.querySelector('#mixer').getBoundingClientRect().bottom - document.querySelector('.mout').getBoundingClientRect().bottom, mid: (() => { const c = s => { const r = document.querySelector(s).getBoundingClientRect(); return r.left + r.width / 2; }, m = c('#mixer'); return ['#masterWave', '.mout', '#master'].every(s => Math.abs(c(s) - m) < 1); })(), libH: document.querySelector('#lib').clientHeight,
      // i blocchi stanno uno sotto l'altro e i comandi dei deck dentro il loro deck
      lay: (() => { const R = s => document.querySelector(s).getBoundingClientRect(), w = R('#waves'), c = R('.console'), b = R('.bottom'), a = R('#deckA'), z = R('#deckB'), m = R('#mixer'), pl = R('#deckA .play');
        return w.bottom <= c.top && c.bottom <= b.top + 1 && b.bottom <= innerHeight + 1 && a.top === z.top && a.right <= m.left && m.right <= z.left && a.bottom <= c.bottom + 1 && pl.bottom <= a.bottom; })() };
  });
  await p.click('#deckA .play'); await sleep(1200);
  if (PART !== 'deck') {
  await p.screenshot({ path: OUT + '/1-mix.png' });
  const mixLib = (await state()).libH;
  for (const v of ['browse', 'mix', 'browse']) {
    await p.click(`#viewSeg [data-view=${v}]`); await sleep(900); const s1 = await state(); await sleep(1300); const s2 = await state();
    ok(v + ': waveform visibili', s2.a > 0.02 && s2.b > 0.02, [s2.a, s2.b]);
    ok(v + ': il tempo scorre', s1.el !== s2.el && s2.secVis, [s1.el, s2.el]);
    ok(v + ': riquadri senza sovrapposizioni', s2.lay);
    ok(v + ': dB master e livelli visibili', s2.db && s2.vu);
    ok(v + ': master, onda e dB centrati nel mixer', s2.mid);
    ok(v + ': la scritta Master respira dal bordo', s2.air >= 9, s2.air);
    if (v === 'browse') ok('libreria più grande', s2.libH > mixLib + 60, [mixLib, s2.libH]);
  }
  await p.screenshot({ path: OUT + '/2-libreria.png' });
  // indicatore schede
  const ind = () => p.evaluate(() => { const t = document.querySelector('.sidepanel .tabs'), i = t.querySelector('.seg-ind').getBoundingClientRect(), o = t.querySelector('button.on').getBoundingClientRect(); return { dx: Math.abs(i.left - o.left), dw: Math.abs(i.width - o.width), over: t.scrollWidth - t.clientWidth, cut: o.right - t.getBoundingClientRect().right }; });
  for (const v of ['mix', 'browse']) { await p.click(`#viewSeg [data-view=${v}]`);
    for (const t of await p.$$eval('.sidepanel .tabs button', x => x.map(b => b.dataset.tab))) { await p.click(`.tabs [data-tab=${t}]`); await sleep(650); const r = await ind(); ok(`${v}: indicatore su ${t}`, r.dx < 1.5 && r.dw < 1.5 && r.over <= 0 && r.cut <= 0, r); } }
  await p.click('.tabs [data-tab=fx]'); await sleep(650); await p.screenshot({ path: OUT + '/3-effetti.png' });
  await p.click('#viewSeg [data-view=mix]'); await p.click('.tabs [data-tab=automix]');
  // coda piena: i tasti Automix restano raggiungibili, nessun contenitore fisso si sposta
  await p.evaluate(() => { __dj.Automix.addMany(__dj.lib.tracks.slice(2)); }); await sleep(300);
  const slide = () => p.evaluate(() => { const r = []; for (const e of document.querySelectorAll('html,body,.app,.bottom,.console,.panel,.waves,.sidepanel,.tabs')) if (e.scrollTop || e.scrollLeft) r.push((e.className || e.tagName) + ':' + e.scrollTop + ',' + e.scrollLeft); return r; });
  await p.evaluate(() => { for (const e of document.querySelectorAll('#queue button,#amLearn,#amAuto,#tab-automix select,#libBody tr:last-child button,#fileInput,.tabs button')) { if (e.offsetParent || e.closest('.toggle')) e.focus(); e.scrollIntoView(); } });
  // anche uno scorrimento forzato (trascinamento, tastiera, ricerca nella pagina) non deve spostare i riquadri fissi
  await p.evaluate(() => { for (const e of document.querySelectorAll('html,body,.app,.bottom,.panel,.sidepanel')) { e.scrollTop = 200; e.scrollLeft = 200; } });
  await sleep(200); const sl = await slide(); ok('nessun riquadro slitta', !sl.length, sl); await p.screenshot({ path: OUT + '/4-automix.png' });
  }
  if (PART !== 'viste') {
  // deck in onda
  const foc = () => p.evaluate(() => [...document.querySelectorAll('.deck')].filter(d => d.classList.contains('live')).map(d => d.id).join());
  ok('suona A: acceso A', await foc() === 'deckA', await foc());
  await p.evaluate(async () => { const { A, B } = __dj.decks; B.seek(20); if (!B.playing) B.play(); A.pause(); }); await sleep(500);
  ok('suona solo B: acceso B', await foc() === 'deckB', await foc());
  await p.evaluate(() => { __dj.decks.A.play(); __dj.decks.B.pause(); }); await sleep(500);
  ok('torna A: acceso A', await foc() === 'deckA', await foc());
  await p.evaluate(async () => { document.querySelector('#amSwitch').value = 'eqblend'; await __dj.Automix.start(); await __dj.Automix.mixNow(); });
  let sw = null; for (let i = 0; i < 240; i++) { await sleep(250); const s = await p.evaluate(() => ({ lead: __dj.Automix.lead && __dj.Automix.lead.id, trans: !!__dj.Automix.trans, A: __dj.decks.A.playing, B: __dj.decks.B.playing })); if (s.lead === 'B' && !s.trans) { sw = s; break; } }
  await sleep(500); ok('dopo lo switch Automix: acceso B', !!sw && await foc() === 'deckB', [sw, await foc()]);
  }
  ok('nessun errore JS', !errs.length, errs.slice(0, 3));
  await b.close(); console.log(bad.length ? 'FALLITI ' + bad.length : 'TUTTO OK'); process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
