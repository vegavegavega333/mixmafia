// "Già suonati" si aggiorna da sola mentre è aperta: entra chi suona davvero, non chi è solo caricato; scorrimento fermo.
// Uso: node build.js && node test/played.js CARTELLA   (brani di gen_set.py; con playwright; CHROME=percorso di Chrome)
const { chromium } = require('playwright-core'), path = require('path'), assert = require('assert'), fs = require('fs'), D = process.argv[2];
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj);
  const files = fs.readdirSync(D).filter(f => f.endsWith('.wav')).slice(0, 5);
  await p.setInputFiles('#fileInput', files.map(f => path.join(D, f)));
  await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.a), files.length, { timeout: 120000 });
  const ids = () => p.$$eval('#libBody tr.trk', r => r.map(x => +x.dataset.id)), row = (id) => p.waitForFunction((i) => !!document.querySelector(`#libBody tr.trk[data-id="${i}"]`), id, { timeout: 5000 });
  const t0 = await p.evaluate(() => __dj.lib.tracks[0].id), load = (d, id) => p.evaluate(([d, id]) => __dj.decks[d].load(__dj.lib.tracks.find(t => t.id === id)), [d, id]);
  await p.click('#sideNav [data-lv=played]'); assert.deepEqual(await ids(), []);
  // solo caricato: non è suonato
  await load('A', t0); await p.waitForTimeout(1600); assert.deepEqual(await ids(), [], 'caricato non vuol dire suonato');
  // parte: compare senza toccare niente
  await p.evaluate(() => { __dj.decks.A.ch.xf.gain.value = 1; __dj.decks.A.toggle(); }); await row(t0);
  // finché non cambia niente, le righe non si ridisegnano
  await p.evaluate(() => { document.querySelector('#libBody tr.trk').dataset.stessa = 1; }); await p.waitForTimeout(1600);
  assert(await p.evaluate(() => !!document.querySelector('#libBody tr.trk').dataset.stessa), 'ridisegnata senza motivo');
  await p.evaluate(() => __dj.decks.A.toggle());
  // Automix: il prossimo già pronto sul deck resta fuori finché non entra
  await p.evaluate(() => __dj.Automix.start()); await p.waitForFunction(() => __dj.Automix.on && __dj.Automix.lead && __dj.Automix.lead.playing && __dj.Automix.plan, null, { timeout: 30000 });
  const lead = await p.evaluate(() => __dj.Automix.lead.track.id), next = await p.evaluate(() => __dj.Automix.lead.other.track.id);
  await row(lead); assert(!(await ids()).includes(next), 'il prossimo non ha ancora suonato');
  await p.evaluate(() => __dj.Automix.mixNow()); await p.waitForFunction((i) => !!document.querySelector(`#libBody tr.trk[data-id="${i}"]`), next, { timeout: 60000 });
  // elenco lungo e già scorso: entra un altro brano e la vista resta dov'era
  const last = await p.evaluate(() => { __dj.Automix.stop(); const L = __dj.lib.tracks, d = __dj.decks.A.playing ? __dj.decks.A : __dj.decks.B; for (let i = 0; i < 90; i++) L.push(Object.assign({}, L[0], { id: 9000 + i, key: 'x' + i, wasPlayed: true })); d.track.wasPlayed = false; return d.track.id; });
  await p.click('#sideNav [data-lv=all]'); await p.click('#sideNav [data-lv=played]'); const y = await p.evaluate(() => { const l = document.querySelector('#lib'); l.scrollTop = 900; return l.scrollTop; }); assert(y > 500);
  await p.waitForFunction((i) => __dj.lib.tracks.find(t => t.id === i).wasPlayed, last, { timeout: 5000 }); await p.waitForTimeout(400);
  assert.equal(await p.evaluate(() => document.querySelector('#lib').scrollTop), y, 'lo scorrimento non si muove');
  assert.deepEqual(errs, []); console.log('ok'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
