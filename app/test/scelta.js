// Switch scelto per il prossimo passaggio (Vega, 2/1/2027): un clic lo sceglie (contorno bianco) senza far partire niente, un altro clic lo toglie;
// l'Automix lo usa una volta sola, nei suoi tempi, poi torna in automatico. "Switch ora" parte subito con quello, "Fissa" lo usa sempre.
// uso: python3 -I test/gen_set.py /tmp/sim 7 && node build.js && node test/scelta.js [cartella] [cartella foto]
const puppeteer = require('puppeteer-core'), path = require('path'), DIR = process.argv[2] || '/tmp/sim', FOTO = process.argv[3];
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x === undefined ? '' : ' · ' + JSON.stringify(x))); };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.setViewport({ width: 1500, height: 950, deviceScaleFactor: FOTO ? 2 : 1 }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(process.env.DIST || path.join(__dirname, '../dist/index.html')));
  await (await p.$('#fileInput')).uploadFile(...['house1', 'house2'].map(f => path.join(DIR, f + '.wav')));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 90000 });
  const E = (f, ...a) => p.evaluate(f, ...a), wf = (f, ms, ...a) => p.waitForFunction(f, { timeout: ms, polling: 50 }, ...a).then(() => true, () => false);
  const click = (id) => E((id) => document.querySelector(`#fxGrid [data-fx="${id}"]`).click(), id);
  const st = () => E(() => ({ on: [...document.querySelectorAll('#fxGrid .on')].map(x => x.dataset.fx), pin: [...document.querySelectorAll('#fxGrid .pin')].map(x => x.dataset.fx), pick: AM.pick && AM.pick.id, style: AM.plan && AM.plan.style, mode: AM.plan && AM.plan.mode, sel: document.querySelector('#amSwitch').value, tasto: document.querySelector('#fxUse').textContent, trans: !!AM.trans }));
  await E(() => {
    window.AM = __dj.Automix; window.D = __dj.decks; document.querySelector('.tabs [data-tab="fx"]').click();
    window.go = async () => { AM.stop(); for (const d of [D.A, D.B]) d.eject(); AM.played.clear(); const [x, y] = __dj.lib.tracks; await D.A.load(x, { force: true }); await D.B.load(y, { force: true }); D.A.seek(D.A.posOfBeat(8)); D.A.play(); await AM.start(); };
  });

  let s = await st(); ok('all\'apertura nessuno è scelto', !s.on.length && !s.pick, s);
  await click('echo'); s = await st(); ok('con l\'Automix spento un clic lo sceglie e non parte niente', s.on.join() === 'echo' && !s.trans && !s.style, s);
  await click('echo'); s = await st(); ok('un altro clic lo toglie', !s.on.length && !s.pick, s);

  await E(() => go()); await wf(() => AM.plan, 15000); const m0 = await E(() => AM.plan.m);
  await click('echo'); s = await st(); ok('Automix acceso: il prossimo switch è quello, nei suoi tempi', s.style === 'echo' && s.mode !== 'now' && !s.trans, [s, m0, await E(() => AM.plan.m)]);
  await click('filter'); s = await st(); ok('un altro clic su un altro: vale l\'ultimo, uno solo acceso', s.on.join() === 'filter' && s.style === 'filter', s);
  if (FOTO) await E(() => document.querySelector('#fxGrid .on').scrollIntoView({ block: 'center' })); if (FOTO) await (await p.$('#tab-fx')).screenshot({ path: path.join(FOTO, 'scelto.png') });
  const quando = await E(() => { const q = AM.plan, O = AM.lead; O.seek(O.posOfBeat(AM.prepBeat(q) - 12)); return q.m; });
  ok('parte da solo al punto previsto', await wf(() => AM.trans, 20000)); s = await E(() => ({ style: AM.trans.style, on: document.querySelectorAll('#fxGrid .on').length })); ok('suona proprio quello e resta acceso finché suona', s.style === 'filter' && s.on === 1, { ...s, quando });
  ok('a switch finito si spegne', await wf(() => !AM.trans && !AM.pick && !document.querySelector('#fxGrid .on'), 60000), await st());
  ok('e il menu dell\'Automix è rimasto su Casuale', (await st()).sel === 'random');

  // scelto mentre ne sta suonando un altro: vale per quello dopo
  await E(() => go()); await wf(() => AM.plan, 15000); await click('echo'); await E(() => document.querySelector('#fxGo').click());
  ok('"Switch ora" parte subito con quello scelto', await wf(() => AM.trans, 12000) && await E(() => AM.trans.style) === 'echo', await st());
  await click('filter'); const same = await E(() => AM.trans.style); ok('a switch finito resta quello scelto intanto', same === 'echo' && await wf(() => !AM.trans, 60000) && (await st()).pick === 'filter', await st());
  await click('filter');

  // senza niente di scelto "Switch ora" funziona lo stesso
  await E(() => go()); await wf(() => AM.plan, 15000); await E(() => document.querySelector('#fxGo').click()); s = await st(); ok('"Switch ora" senza scelta: parte, decide l\'Automix', s.trans || (s.mode === 'now' && !!s.style), s);

  // fisso
  await E(() => go()); await wf(() => AM.plan, 15000); await click('echo'); await E(() => document.querySelector('#fxUse').click()); s = await st(); ok('"Fissa": sempre quello', s.sel === 'echo' && s.pin.join() === 'echo' && !s.on.length && s.style === 'echo' && s.tasto === 'Togli fisso', s);
  await click('filter'); s = await st(); ok('col fisso se ne può scegliere un altro per una volta', s.style === 'filter' && s.sel === 'echo' && s.tasto === 'Fissa in Automix', s);
  if (FOTO) await E(() => document.querySelector('#fxGrid .on').scrollIntoView({ block: 'center' })); if (FOTO) await (await p.$('#tab-fx')).screenshot({ path: path.join(FOTO, 'fisso.png') });
  await click('filter'); s = await st(); ok('tolto quello, torna il fisso', s.style === 'echo', s);
  await E(() => document.querySelector('#fxUse').click()); s = await st(); ok('"Togli fisso": di nuovo in automatico', s.sel === 'random' && !s.pin.length, s);
  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad ? bad + ' FAIL' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
