// Aggiornare l'app da dentro, lato pagina: tasto, riquadro, barra, riavvio, niente riavvio con la musica. Il giro vero con l'installer è in electron/test/aggiorna.js
// uso: node build.js && node test/aggiorna.js   (SHOT=cartella per le immagini)
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch(); let bad = 0; const errs = [], ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, c || x == null ? '' : JSON.stringify(x)); }, W = (ms) => new Promise((r) => setTimeout(r, ms));
  const url = 'file://' + path.resolve(__dirname, '../dist/index.html'), N = { state: 'new', version: '0.1.101', size: 129974850 };
  const open = async (first, w = 1366) => {
    const c = await b.newContext({ viewport: { width: w, height: 768 }, deviceScaleFactor: process.env.SHOT ? 2 : 1 }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
    if (first) await p.addInitScript((s) => { window.calls = []; window.mmUpdate = { get: async () => ({ ...s, current: window.VER || '0.1.100' }), download: () => calls.push('down'), install: () => calls.push('install'), onChange: (cb) => { window.push = cb; } }; }, first);
    await p.goto(url); await p.waitForFunction(() => window.__dj); await W(400); return p;
  };
  const txt = (p) => p.textContent('.up-box'), shot = (p, n) => process.env.SHOT && p.screenshot({ path: path.join(process.env.SHOT, n + '.png') });
  let p = await open(null); ok('nel browser non compare niente', !(await p.isVisible('#updBtn')) && !(await p.$('.up-box'))); await p.context().close();
  p = await open({ state: 'none' }); ok('app già aggiornata: niente tasto', !(await p.isVisible('#updBtn')));
  await p.evaluate((n) => push(n), N); ok('novità all\'avvio: si apre da solo', await p.isVisible('.up-box') && /0\.1\.101/.test(await txt(p)) && /0\.1\.100/.test(await txt(p))); await W(350); await shot(p, '1-nuova');
  await p.click('.up-no'); ok('"Più tardi" chiude e lascia il tasto', !(await p.$('.up-box')) && await p.isVisible('#updBtn'));
  await p.evaluate((n) => push(n), N); ok('il controllo dopo non lo riapre', !(await p.$('.up-box')));
  await p.click('#updBtn'); await p.click('.up-go'); ok('Aggiorna fa partire lo scaricamento', (await p.evaluate(() => calls.join())) === 'down');
  await p.evaluate(() => push({ state: 'down', percent: 0, done: 0, total: 0, speed: 0 })); await p.evaluate(() => push({ state: 'down', percent: 42.7, done: 55e6, total: 129e6, speed: 1e6 })); await W(1000);
  const w = await p.evaluate(() => { const i = document.querySelector('.up-bar i').getBoundingClientRect(), o = document.querySelector('.up-bar').getBoundingClientRect(); return i.width / o.width; });
  ok('la barra segue i dati', Math.abs(w - .42) < .02 && /42%, 52 di 123 MB, circa un minuto/.test(await txt(p)) && (await p.textContent('#updBtn')) === '42%', [w, await txt(p)]); await shot(p, '2-scarica');
  await p.evaluate(() => push({ state: 'error' })); ok('rete caduta: si può riprovare', /Riprova/.test(await txt(p))); await p.click('.up-go'); ok('riprova', (await p.evaluate(() => calls.join())) === 'down,down');
  await p.evaluate(() => { push({ state: 'down', percent: 90 }); push({ state: 'ready', percent: 100 }); }); await W(300); await shot(p, '3-pronta');
  await p.evaluate(() => { __dj.decks.A.playing = true; }); await p.click('.up-go'); ok('con la musica in onda non riavvia', (await p.evaluate(() => calls.join())) === 'down,down' && /Ferma prima la musica/.test(await p.textContent('#toast')));
  await p.evaluate(() => { __dj.decks.A.playing = false; }); await p.click('.up-go'); ok('a musica ferma riavvia', (await p.evaluate(() => calls.join())) === 'down,down,install');
  await p.evaluate(() => push({ state: 'installing' })); ok('dice che si riapre da sola', /si riapre da sola/.test(await txt(p)) && !(await p.$('.up-go')));
  await p.keyboard.press('Escape').catch(() => { }); await p.context().close();
  p = await open({ state: 'none' }); await p.evaluate((n) => { __dj.decks.B.playing = true; push(n); }, N); ok('a set in corso resta solo il tasto', !(await p.$('.up-box')) && await p.isVisible('#updBtn'));
  // dopo l'aggiornamento lo dice una volta sola
  await p.evaluate(() => { __dj.decks.B.playing = false; }); await p.addInitScript(() => { window.VER = '0.1.101'; }); await p.reload(); await p.waitForFunction(() => window.__dj); await W(400); ok('dopo il riavvio dice la versione nuova', /aggiornata alla versione 0\.1\.101/.test(await p.textContent('#toast')));
  await p.reload(); await p.waitForFunction(() => window.__dj); await W(400); ok('una volta sola', !/aggiornata/.test(await p.textContent('#toast'))); await p.context().close();
  for (const w of [1100, 1270, 1500]) { p = await open(N, w); for (const cuffia of [false, true]) { if (cuffia) { await p.evaluate(() => { __dj.AppUpdate.close(); document.querySelector('#hpBtn').click(); }); await W(600); await p.evaluate(() => { document.querySelector('.hp-out b').textContent = 'Cuffie (Realtek High Definition Audio)'; __dj.AppUpdate.open(); }); await W(300); } const o = await p.evaluate(() => { const h = document.querySelector('header'), L = [...h.children].filter((e) => e.offsetWidth && e.id !== 'anaBar' && e.className !== 'spacer' && getComputedStyle(e).opacity !== '0').map((e) => e.getBoundingClientRect()).sort((a, b) => a.left - b.left); return { fuori: L.some((r) => r.right > innerWidth), sopra: L.some((r, i) => i && r.left < L[i - 1].right - 1), box: document.querySelector('.up-box').getBoundingClientRect().right <= innerWidth }; }); ok('testata in ordine a ' + w + (cuffia ? ' con la cuffia aperta' : ''), !o.fuori && !o.sopra && o.box, o); await shot(p, w + (cuffia ? 'c' : '')); } await p.context().close(); }
  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad ? bad + ' problemi' : 'aggiorna: ok'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
