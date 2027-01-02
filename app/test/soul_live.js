// Stile Soul nei momenti che contano (soul-live.js): Automix che si accende e si spegne, filo in B2B, brani in analisi, logo.
// Partono quando devono, non prendono clic, non lasciano resti, e con "riduci movimento" non si muove niente. Uso: node build.js && node test/soul_live.js [cartella wav]
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), { spawn } = require('child_process'); const DIR = process.argv[2] || '/tmp/sim', PORT = 9200 + Math.floor(Math.random() * 90), URL0 = 'file://' + path.resolve(__dirname, '../dist/index.html');
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] }); let bad = 0; const errs = [], ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
  const page = async (o) => { const p = await (await b.newContext({ viewport: { width: 1440, height: 900 }, ...o })).newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => /^Animazione/.test(m.text()) && errs.push(m.text())); await p.addInitScript(() => { window.SEEN = {}; new MutationObserver((L) => { for (const m of L) for (const n of m.addedNodes) if (n.className && /^sl-/.test(n.className)) SEEN[n.className] = (SEEN[n.className] || 0) + 1; }).observe(document, { childList: true, subtree: true }); }); return p; };
  const files = fs.readdirSync(DIR).filter(f => f.endsWith('.wav')).sort().slice(0, 6).map(f => path.join(DIR, f)), ready = (p) => p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.a), files.length, { timeout: 90000 });
  const until = (p, f, a, ms = 8000) => p.waitForFunction(f, a, { timeout: ms, polling: 30 }).then(() => true, () => false), seen = (p, k) => p.evaluate((k) => SEEN[k] || 0, k);

  // logo: si usa l'app anche mentre si accende, e alla fine torna com'era
  const p = await page(); await p.goto(URL0); ok('il logo si accende e la tela se ne va', await until(p, () => SEEN['sl-logo'] === 1 && !document.querySelector('.sl-logo'))); ok('il logo resta pieno', await p.evaluate(() => getComputedStyle(document.querySelector('header .logo svg')).opacity) === '1');

  // analisi
  await p.setInputFiles('#fileInput', files); ok('durante l\'analisi compaiono i puntini', await until(p, () => { const e = document.querySelector('#anaSoul'); return e && !e.hidden; })); await p.click('#anaSoul'); await ready(p); await p.waitForTimeout(1800);
  const A = await p.evaluate(() => { const S = __dj.SoulLive, A = S.ana, T = __dj.lib.tracks, n = {}; for (const t of T) { const g = __dj.Genres.id(t); n[g] = (n[g] || 0) + 1; } return { n: A.n, pend: A.pend, same: Object.entries(n).every(([g, x]) => A.groups.get(g) && A.groups.get(g).n === x) && A.groups.size === Object.keys(n).length, txt: document.querySelector('.sl-h span').textContent }; });
  ok('ogni brano sta nel gruppo del suo genere', A.n === 6 && !A.pend && A.same && A.txt === '6 brani', A);
  ok('finita l\'analisi non disegna più', await p.evaluate(async () => { const S = __dj.SoulLive, f = S.cloud; let n = 0; S.cloud = function (...a) { n++; return f.apply(this, a); }; await new Promise(r => setTimeout(r, 700)); S.cloud = f; return n; }) === 0);
  await p.keyboard.press('Escape'); ok('chiuso il riquadro sparisce tutto', await until(p, () => !document.querySelector('.sl-pop') && document.querySelector('#anaSoul').hidden && !__dj.SoulLive.ana));
  await p.evaluate(() => { const S = __dj.SoulLive; S.queue(2, 2); S.queue(0, 0); }); ok('per uno o due brani basta la scritta', await p.evaluate(() => !__dj.SoulLive.ana));

  // Automix: la musica non aspetta l'animazione, i tasti restano cliccabili
  await p.click('#amToggle'); ok('accendendo parte', await until(p, () => !!document.querySelector('.sl-am'))); ok('sopra i tasti il clic passa', await p.evaluate(() => { const r = document.querySelector('#amNow').getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('#amNow') && __dj.decks.A.playing; }));
  ok('finisce da sola', await until(p, () => !document.querySelector('.sl-am'), null, 4000)); const n1 = await seen(p, 'sl-am');
  await p.evaluate(() => { const am = __dj.Automix; am.stop(); return am.start(); }); await p.waitForTimeout(400); ok('fermato e ripartito subito: non lampeggia', await seen(p, 'sl-am') === n1);
  await p.click('#amToggle'); ok('spegnendo torna indietro', await until(p, (n) => SEEN['sl-am'] === n + 1, n1)); ok('e non resta niente', await until(p, () => !document.querySelector('.sl-am'), null, 4000) && await p.evaluate(() => !__dj.SoulLive.lit && __dj.decks.A.playing));
  await p.click('.tabs [data-tab="fx"]'); await p.evaluate(() => __dj.Automix.start()); await p.waitForTimeout(400); ok('con un\'altra scheda aperta non disegna', await seen(p, 'sl-am') === n1 + 1); await p.close();

  // riduci movimento
  const q = await page({ reducedMotion: 'reduce' }); await q.goto(URL0); await q.setInputFiles('#fileInput', files); await ready(q); await q.click('#amToggle'); await q.waitForTimeout(500); ok('riduci movimento: niente animazioni', await q.evaluate(() => !SEEN['sl-logo'] && !SEEN['sl-am'] && __dj.Automix.on)); await q.close();

  // B2B: il filo c'è solo col socio dentro
  const srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] }); process.on('exit', () => srv.kill()); await new Promise(r => srv.stdout.once('data', r));
  const pc = async (name) => { const p = await page(); await p.addInitScript(([port, name]) => { localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mmProfile', JSON.stringify({ name, photo: '', dirty: true })); }, [PORT, name]); await p.goto(`http://127.0.0.1:${PORT}/app`); await p.click('.tabs [data-tab="connect"]'); await p.click('.cn-b2b summary'); await p.fill('#bbCode', '4321'); return p; };
  const H = await pc('Vega'), G = await pc('Marco'); await H.click('[data-cn=bHost]'); await H.waitForTimeout(500); ok('in attesa del socio niente filo', await H.evaluate(() => !document.querySelector('.sl-t') && !__dj.SoulLive.duo)); await G.click('[data-cn=bJoin]');
  for (const [x, n] of [[H, 'chi ospita'], [G, 'chi entra']]) ok('filo e due Soul da ' + n, await until(x, () => { const D = __dj.SoulLive.duo; return D && D.up && !D.a.hidden && !D.b.hidden && document.querySelectorAll('.bb-link .sl-t').length === 1; }, null, 15000));
  await H.evaluate(() => { for (let i = 0; i < 5; i++) __dj.Connect.render(); }); ok('riscritta la scheda, il filo resta uno', await H.evaluate(() => document.querySelectorAll('.sl-t').length === 1 && document.querySelector('.sl-t') === __dj.SoulLive.duo.t));
  ok('al socio va solo l\'aspetto', await H.evaluate(() => Object.keys(__dj.SoulLive.mine()).sort().join()) === 'den,fl,k,on,pal,r,ripe,s,sh,sz');
  ok('dati sbagliati dal socio: niente Soul, nessun errore', await H.evaluate(() => { const S = __dj.SoulLive, m = S.mine(); return !!S.clean(m) && [null, 5, {}, { ...m, pal: [1] }, { ...m, r: ['x', 0, 0, 0, 0, 0] }, { ...m, k: 99 }, { ...m, den: NaN }, { ...m, pal: m.pal.map(() => ['<b>', 0, 0]) }].every((x) => S.clean(x) === null); }));
  await H.evaluate(() => { const p = __dj.B2B.state.partner; p.soul = null; __dj.Connect.render(); }); ok('socio con un MixMafia vecchio: filo fino alla foto', await H.evaluate(() => __dj.SoulLive.duo.b.hidden && !__dj.SoulLive.duo.a.hidden));
  await G.click('[data-cn=bLeave]'); ok('uscito il socio il filo sparisce', await until(H, () => !document.querySelector('.sl-t') && !__dj.SoulLive.duo)); ok('e anche da chi esce', await until(G, () => !document.querySelector('.sl-t') && !__dj.SoulLive.duo));
  ok('nessun errore', !errs.length, errs.slice(0, 3)); await b.close(); srv.kill(); console.log(bad ? bad + ' prove fallite' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
