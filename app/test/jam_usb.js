// B2B con quattro chiavette, due per PC: ognuno vede e usa anche quelle del socio, con le loro playlist; ∞ unisce le librerie.
// uso: node build.js && node test/jam_usb.js   (puppeteer-core; CHROME=percorso di Chrome)
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), os = require('os'), { spawn, execFileSync } = require('child_process');
const D = path.join(os.tmpdir(), 'mm-quattro'), py = process.platform === 'win32' ? 'python' : 'python3', PORT = 9200 + Math.floor(Math.random() * 90);
const STICKS = { Vega: ['VEGA1', 'VEGA2'], Marco: ['MARCO1', 'MARCO2'] };
for (const s of Object.values(STICKS).flat()) {
  execFileSync(py, [path.join(__dirname, 'mktree.py'), path.join(D, s)]);
  const F = path.join(D, s, 'Fuori'); fs.renameSync(path.join(F, 'solo cartella.wav'), path.join(F, `solo ${s}.wav`)); // un brano fuori dalle playlist, con il nome della chiavetta
}
(async () => {
  const srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((r) => srv.stdout.once('data', r));
  process.on('exit', () => srv.kill()); const errs = [], fails = [], ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails.push(m); };
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const R = (r, rel) => path.join(D, r, String(rel || ''));
  const pc = async (name) => {
    const p = await (await b.createBrowserContext()).newPage(); p.on('pageerror', (e) => errs.push(name + ': ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(name + ': ' + m.text()); });
    await p.exposeFunction('__ul', (r, rel) => fs.readdirSync(R(r, rel), { withFileTypes: true }).map((d) => { const st = fs.statSync(path.join(R(r, rel), d.name)); return d.isDirectory() ? { name: d.name, dir: true } : { name: d.name, dir: false, size: st.size, mtime: st.mtimeMs }; }));
    await p.exposeFunction('__us', (r, rel) => { const st = fs.statSync(R(r, rel)); return { size: st.size, mtime: st.mtimeMs }; });
    await p.exposeFunction('__ur', (r, rel, s, e) => { const f = fs.readFileSync(R(r, rel)); return (s == null ? f : f.subarray(s, e)).toString('base64'); });
    await p.evaluateOnNewDocument((port, name) => {
      if (location.protocol !== 'http:') return; localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mmProfile', JSON.stringify({ name, dirty: true }));
      const d = (x) => Uint8Array.from(atob(x), (c) => c.charCodeAt(0)); window.mmUsb = { drives: async () => [], list: (r, x) => __ul(r, x), stat: (r, x) => __us(r, x), read: async (r, x, s, e) => d(await __ur(r, x, s, e)), onChange: (cb) => { window.__usbCb = cb; } };
    }, PORT, name);
    await p.setViewport({ width: 1536, height: 960, deviceScaleFactor: +process.env.DSF || 1 }); await p.goto(`http://127.0.0.1:${PORT}/app`); await p.waitForFunction(() => window.__dj && window.__usbCb); return p;
  };
  const plug = async (p, ...l) => { await p.evaluate((l) => { __usbCb(l.map((n) => ({ root: n, name: n, letter: n[0] }))); }, l); await p.waitForFunction((n) => !__dj.Usb.busy && __dj.Usb.devs.length === n && __dj.lib.tracks.every((t) => t.a || t.lazy), { timeout: 60000 }, l.length); };
  const wf = (p, fn, ms = 8000, ...a) => p.waitForFunction(fn, { timeout: ms, polling: 50 }, ...a).then(() => true, () => false), txt = (p, q) => p.evaluate((q) => [...document.querySelectorAll(q)].map((x) => x.textContent.trim()), q);
  const row = (p, name) => p.evaluate((n) => { const x = [...document.querySelectorAll('#jamLib [data-lv]')].find((x) => x.querySelector('.tnm,.nm').textContent === n); if (x) x.click(); return !!x; }, name), rows = (p) => txt(p, '#libBody tr.trk td:nth-child(2)');
  const [H, G] = await Promise.all([pc('Vega'), pc('Marco')]);
  await Promise.all([plug(H, ...STICKS.Vega), plug(G, STICKS.Marco[0])]);
  for (const [p, k] of [[H, 'bHost'], [G, 'bJoin']]) { await p.click('.tabs [data-tab="connect"]'); await p.click('.cn-b2b summary'); await p.type('#bbCode', '4321'); await p.click(`[data-cn="${k}"]`); await new Promise((r) => setTimeout(r, 300)); }
  ok(await wf(G, () => /Vega/.test((document.querySelector('#jamLib') || {}).textContent) && document.querySelectorAll('#jamTree [data-lv]').length === 2), 'Marco vede le due chiavette di Vega');
  ok(await wf(H, () => document.querySelectorAll('#jamTree [data-lv]').length === 1), 'Vega vede la prima di Marco');
  await plug(G, ...STICKS.Marco); ok(await wf(H, () => document.querySelectorAll('#jamTree [data-lv]').length === 2), 'Marco inserisce la seconda durante la jam: Vega la vede');
  ok((await txt(H, '#jamTree .tnm')).join() === 'MARCO1,MARCO2', 'ognuna con il suo nome');

  // spaziature: icone e scritte in colonna, fader dei quattro deck alla stessa altezza, i due DJ interi in Collega anche con lo schermo basso
  const col = await H.evaluate(() => { const x = (q, s) => [...new Set([...document.querySelectorAll(q)].filter((e) => e.offsetParent).map((e) => Math.round((s ? e.querySelector(s) : e).getBoundingClientRect().left)))]; return { ic: x('#jamTree .tn,#usbBox .usbrow [data-lv]', ':scope>svg'), tx: x('#jamTree .tnm,#usbBox [data-lv] .nm'), top: x('[data-lv=all],#jamLib .usbrow,#lvMatch', 'svg') }; });
  ok(col.ic.length === 1 && col.tx.length === 1 && col.top.length === 1, 'barra della libreria in colonna: ' + JSON.stringify(col));
  const fd = await H.evaluate(() => [...document.querySelectorAll('.ch .fader')].map((e) => { const r = e.getBoundingClientRect(); return Math.round(r.top) + '-' + Math.round(r.bottom); })); ok(fd.length === 4 && new Set(fd).size === 1, 'i quattro fader sono alla stessa altezza: ' + fd[0]);
  await H.setViewport({ width: 1536, height: 730 }); ok(await wf(H, () => { const d = document.querySelector('.bb-duo').getBoundingClientRect(), b = document.querySelector('#tab-connect').getBoundingClientRect(); return d.top >= b.top - 1 && d.bottom <= b.bottom + 1; }, 3000), 'Collega: i due DJ si vedono interi anche a 730');
  await H.setViewport({ width: 1100, height: 700 }); await new Promise((r) => setTimeout(r, 500));
  ok(await H.evaluate(() => [...document.querySelectorAll('.deck.mini')].every((d) => d.querySelector('.time').getBoundingClientRect().right <= d.querySelector('.transport').getBoundingClientRect().left && d.querySelector('.title').getBoundingClientRect().width > 40)), 'a 1100 il deck ridotto mostra il titolo e il tempo non tocca CUE'); await H.setViewport({ width: 1536, height: 960, deviceScaleFactor: +process.env.DSF || 1 });

  // ogni chiavetta ha i suoi brani e le sue playlist, nell'ordine del socio
  await row(H, 'MARCO2'); let r = await rows(H); ok(r.length === 5 && r.some((x) => /solo MARCO2/.test(x)) && !r.some((x) => /MARCO1/.test(x)), 'i brani di MARCO2: ' + r.join(', '));
  const kids = await txt(H, '#jamTree .tnm'); ok(['Engine DJ', 'rekordbox', 'Serato'].every((x) => kids.includes(x)), 'aperta, mostra i suoi elenchi: ' + kids.join(', '));
  await row(H, 'Engine DJ'); await row(H, 'Warmup'); r = await H.evaluate(() => __dj.LibRows ? 0 : [...document.querySelectorAll('#libBody tr.trk')].map((x) => __dj.Jam.byId(+x.dataset.id).key));
  const his = await G.evaluate(() => { const P = __dj.Playlists, p = P.list.find((x) => x.dev === 'MARCO2' && x.src === 'engine' && x.name === 'Warmup'); return P.tracks(p).map((t) => t.key); });
  ok(his.length === 2 && JSON.stringify(r) === JSON.stringify(his), 'la playlist Warmup è uguale a quella di Marco');
  ok((await txt(H, '#sideNav .on')).length === 1, 'di lato è accesa solo la vista aperta');
  if (process.env.SHOT) await H.screenshot({ path: process.env.SHOT + '-playlist.png' });

  // si carica da tutte e quattro, anche un brano mai analizzato
  const load = async (p, st, deck) => { await row(p, st); await p.evaluate((s, d) => { const r = [...document.querySelectorAll('#libBody tr.trk')].find((x) => x.textContent.includes('solo ' + s)); if (r.classList.contains('peer')) __dj.Jam.place(__dj.decks[d], __dj.Jam.byId(+r.dataset.id)); else r.querySelector(`[data-act=${d}]`).click(); }, st, deck); return wf(p, (s, d) => { const x = __dj.decks[d]; return x.buffer && x.a && x.a.wave && x.track.peer && x.track.title.includes(s); }, 40000, st, deck); };
  const lazy = await G.evaluate(() => __dj.lib.tracks.filter((t) => t.lazy).length); ok(lazy >= 2, `Marco ha ${lazy} brani non ancora analizzati`);
  const got = await Promise.all([load(H, 'MARCO1', 'A').then(async (x) => x && load(H, 'MARCO2', 'B')), load(G, 'VEGA1', 'A').then(async (x) => x && load(G, 'VEGA2', 'B'))]);
  ok(got[0], 'Vega carica dalle due chiavette di Marco'); ok(got[1], 'Marco carica dalle due chiavette di Vega');
  await H.evaluate(() => __dj.decks.B.play()); ok(await wf(H, () => __dj.decks.B.ch.level() > 0.001), 'e il brano suona');

  // ∞: Tutti i brani e ricerca con le librerie insieme
  const lv = (p, v) => p.evaluate((v) => document.querySelector(`#sideNav [data-lv="${v}"]`).click(), v), find = (p, q) => p.evaluate((q) => { const s = document.querySelector('#search'); s.value = q; s.dispatchEvent(new Event('input')); }, q);
  await lv(H, 'all'); ok(!(await rows(H)).some((x) => /MARCO/.test(x)), 'separate: in Tutti i brani ci sono solo i miei');
  await H.evaluate(() => __dj.Usb.fuse(true)); await H.click('#sideNav [data-lv=shared]'); r = await rows(H); // le quattro chiavette hanno quattro brani uguali, copiati in momenti diversi, e uno solo loro
  ok(r.length === 8 && STICKS.Marco.concat(STICKS.Vega).every((s) => r.some((x) => x.includes('solo ' + s))), `unite: ${r.length} brani, da tutte e quattro le chiavette, quelli uguali una volta sola`);
  if (process.env.SHOT) { await new Promise((r) => setTimeout(r, 800)); await H.screenshot({ path: process.env.SHOT + '-unite.png' }); }
  await find(H, 'solo'); await wf(H, () => document.querySelectorAll('#libBody tr.trk').length === 4, 3000); ok((await rows(H)).length === 4, 'la ricerca le guarda tutte e quattro'); await find(H, '');
  await H.evaluate(() => document.querySelector('th[data-sort=bpm]').click()); const bpm = (await txt(H, '#libBody tr.trk td:nth-child(4)')).map(parseFloat).filter((x) => x); ok(bpm.length > 4 && bpm.every((x, i) => !i || x >= bpm[i - 1]), 'in ordine di BPM tutti insieme');

  // coda: un brano della chiavetta del socio messo da me suona da me
  await H.evaluate(() => { const t = __dj.Jam.tracks('b2b').find((t) => t.pv); __dj.Automix.add(t); }); ok(await wf(G, () => __dj.B2B.state.jam.length === 1), 'un brano di Marco messo in coda da Vega arriva nella coda di tutti e due');

  // tolta la chiavetta, sparisce anche da qui; quello che suona resta
  await row(H, 'MARCO2'); await plug(G, 'MARCO1'); ok(await wf(H, () => document.querySelectorAll('#jamTree > [data-lv^="b2b:"][style="--d:0"]').length === 1 && __dj.lib.view === 'b2b'), 'Marco toglie MARCO2: sparisce da Vega, che torna sulla libreria di Marco');
  ok(await H.evaluate(() => __dj.decks.B.playing || __dj.decks.B.pos > 1), 'il brano già caricato continua');
  await lv(H, 'all'); await H.evaluate(() => { document.querySelector('.tabs [data-tab="connect"]').click(); document.querySelector('[data-cn="bLeave"]').click(); }); ok(await wf(H, () => document.querySelector('#jamLib').hidden && ![...document.querySelectorAll('#libBody tr')].some((x) => /MARCO/.test(x.textContent))), 'chiusa la jam restano solo i brani di Vega');
  if (errs.length) { console.log(errs); fails.push('errori'); }
  console.log(fails.length ? 'FALLITI ' + fails.length : 'TUTTO OK'); await b.close(); srv.kill(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
