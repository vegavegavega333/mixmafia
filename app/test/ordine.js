// Posto delle funzioni: playlist in vista sul portatile, coda Automix sopra le regolazioni raccolte, genere in libreria,
// console per prima in Collega, impostazioni nella sezione giusta, zoom delle onde con la rotella.
// uso: node ordine.js [cartella wav] [cartella schermate]. Esce con codice 1 se qualcosa non va.
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const DIR = process.argv[2] || '/tmp/sim', OUT = process.argv[3] || '';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1536, height: 730 } }), bad = [];
  p.setDefaultTimeout(8000); p.on('pageerror', (e) => bad.push(e.message));
  const ok = (n, v, x) => { console.log(v ? 'OK  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); if (!v) bad.push(n); }, E = (f, a) => p.evaluate(f, a), zz = (ms) => p.waitForTimeout(ms);
  const url = 'file://' + path.resolve(__dirname, '../dist/index.html'), shot = async (n) => { if (OUT) { fs.mkdirSync(OUT, { recursive: true }); await p.screenshot({ path: path.join(OUT, n + '.png') }); } };
  await p.goto(url); await p.setInputFiles('#fileInput', ['house1.wav', 'reg1.wav', 'trap1.wav'].map((f) => path.join(DIR, f)));
  await p.waitForFunction(() => __dj.lib.tracks.length === 3 && __dj.lib.tracks.every((t) => t.status === 'pronto'), null, { timeout: 90000 });
  await E(async () => { const T = __dj.lib.tracks; T[0].genre = 'Deep House; Garage'; __dj.Playlists.create('Prova', T.map((t) => t.key)); await __dj.decks.A.load(T[0]); await __dj.decks.B.load(T[1]); document.querySelector('[data-lv=all]').click(); __dj.decks.A.seek(40); });
  // libreria
  ok('la prima playlist si vede senza scorrere', await E(() => { const s = document.querySelector('#sideNav').getBoundingClientRect(), r = document.querySelector('#plList .tn').getBoundingClientRect(); return r.bottom <= s.bottom; }));
  await p.click('[data-lv=B]'); ok('Abbinati a B: titolo e tasto acceso', (await p.textContent('#libViewLabel')) === 'Abbinati a B' && await p.isVisible('#libViewLabel') && await E(() => document.querySelector('[data-lv=B]').classList.contains('on')));
  await E(() => __dj.decks.A.play()); await p.click('#lvMatch'); ok('Abbinati: segue il deck in onda', (await p.textContent('#libViewLabel')) === 'Abbinati ad A');
  await p.click('[data-lv=all]'); await p.click('th[data-sort=genre]'); await zz(100);
  const g = await p.$$eval('#libBody tr.trk td:nth-child(6)', (x) => x.map((e) => [e.textContent, !!e.querySelector('.est')])); ok('genere: dal file, se manca dal ritmo; in ordine A-Z', g.length === 3 && g[0][0] === 'Deep House' && !g[0][1] && g[1][1] && g[2][1] && g[1][0] < g[2][0], g);
  ok('i tasti della riga non coprono BPM e tonalità', await E(() => { const tr = document.querySelector('#libBody tr.trk'); return tr.querySelector('.rowact').getBoundingClientRect().right <= tr.children[3].getBoundingClientRect().left + 1; }));
  for (const f of ['', 'DejaVu Sans']) {
    const st = f && await p.addStyleTag({ content: `.side button{font-family:"${f}",Verdana!important}` });
    for (const w of [1100, 1280, 1536]) { await p.setViewportSize({ width: w, height: 730 }); await zz(60); ok(`Abbinati: la scritta non finisce sotto A e B a ${w} ${f}`, await E(() => document.querySelector('#lvMatch span').getBoundingClientRect().right <= document.querySelector('.lvd').getBoundingClientRect().left)); }
    if (st) await st.evaluate((e) => e.remove());
  }
  // Automix
  await p.click('[data-tab=automix]'); ok('regolazioni raccolte e di partenza', !await p.isVisible('.am-opts') && (await p.textContent('#amSum')) === 'Automatico');
  await E(() => { document.querySelector('#amPace').value = 'club'; document.querySelector('#amAuto').click(); }); ok('la riga dice cosa è cambiato, anche se lo cambia il codice', (await p.textContent('#amSum')) === 'Parziale, Ritmo club', await p.textContent('#amSum'));
  await p.click('#amMore>summary'); ok('un clic e sono tutte lì', await p.isVisible('.am-opts')); await shot('automix'); await p.click('#amMore>summary');
  // schede e impostazioni
  await p.click('[data-tab=requests]'); ok('Richieste: il campo del nome non si schiaccia', await E(() => document.querySelector('#rqTitle').offsetHeight >= 40));
  await p.click('[data-tab=connect]'); ok('Collega: prima la console, il nome da DJ nel B2B', await E(() => [...document.querySelectorAll('.cn-fold')].map((d) => d.dataset.fold).join() === 'midi,remote,b2b' && !!document.querySelector('.cn-b2b #cnName')) && !await p.isVisible('#cnName'));
  await p.click('#settingsBtn'); await p.click('#settings [data-sec=live]'); ok('Set: consigli e registrazione', await p.isVisible('#stCoach + .sw') && await p.isVisible('.st-seg[data-k=rec]'));
  await p.click('.st-seg[data-k=rec] [data-v=small]'); ok('il formato si cambia da qui', await E(() => __dj.Settings.s.rec === 'small'));
  await p.click('#settings [data-sec=fx]'); ok('Switch: il tuo stile', await p.isVisible('#stLearn + .sw')); await p.keyboard.press('Escape');
  // onde
  const z = () => E(() => +localStorage.getItem('mmZoom')); await p.mouse.move(500, 90); await p.mouse.wheel(0, 120); await zz(80); const z1 = await z(); await p.mouse.wheel(0, -120); await zz(80);
  ok('rotella sulle onde: zoom avanti e indietro', z1 > 8 && await z() < z1, [z1, await z()]); await p.mouse.wheel(0, 120); await zz(300); await shot('onde');
  await p.reload(); await p.waitForFunction(() => window.__dj); ok('lo zoom resta anche riaprendo', Math.abs(await z() - z1) < 0.02);
  await b.close(); console.log(bad.length ? 'FALLITI: ' + bad.join(' | ') : 'Tutto a posto'); process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
