// Cuore e pollice giù: una sola direzione, scelta dello switch, domanda a fine switch, storico, telefono, riapertura.
// uso: node votes.js [cartella di gen_set.py] [cartella screenshot]
const puppeteer = require('puppeteer-core'); const path = require('path'); const fs = require('fs'); const { spawn } = require('child_process'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const DIR = process.argv[2] || '/tmp/sim', SHOT = process.argv[3], PORT = 8890 + Math.floor(Math.random() * 90); let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', m, x === undefined ? '' : JSON.stringify(x)); };
(async () => {
  const srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise(r => srv.stdout.once('data', r));
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmvt' + Date.now(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const errs = [], init = p => p.evaluateOnNewDocument(port => { if (location.protocol !== 'http:') return; localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mm_site', `http://127.0.0.1:${port}`); }, PORT);
  const p = await b.newPage(); await init(p); await p.setViewport({ width: 1440, height: 1000, deviceScaleFactor: SHOT ? 2 : 1 }); p.on('pageerror', e => errs.push('pc ' + e.message)); p.on('dialog', d => d.accept());
  const files = fs.readdirSync(DIR).filter(f => /\.wav$/.test(f)).slice(0, 6).map(f => path.join(DIR, f));
  const open = async () => { await p.goto(`http://127.0.0.1:${PORT}/app`); await (await p.$('#fileInput')).uploadFile(...files); await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 120000 }, files.length); await p.evaluate(() => { window.T = __dj.lib.tracks; window.V = __dj.Votes; }); };
  const E = (f, ...a) => p.evaluate(f, ...a); await open();

  // --- regole, senza musica ---
  const r1 = await E(() => { const [a, b2] = T; V.cast(a.key, b2.key, { style: 'echo', L: 32 }, 1); const x = [__dj.SetPath.vote(a, b2), __dj.SetPath.vote(b2, a), V.of(b2.key, a.key, 'echo')]; V.cast(a.key, b2.key, { style: 'echo' }, 0); return [...x, V.from.size]; });
  ok(r1[0] === 1 && r1[1] === 0 && r1[2] === 0 && r1[3] === 0, 'il voto vale da A a B e non da B ad A; tolto, non resta niente', r1);
  const r2 = await E(() => { const [a, b2] = T, v = () => __dj.SetPath.vote(a, b2), o = []; V.cast(a.key, b2.key, { style: 'echo' }, -1); o.push(v()); V.cast(a.key, b2.key, { style: 'roll' }, -1); o.push(v()); V.cast(a.key, b2.key, { style: 'slam' }, 1); o.push(v()); V.cast(a.key, b2.key, { style: 'slam' }, -1); o.push(v(), V.plan(a, b2).how); V.from.clear(); return o; });
  ok(r2.join() === '-0.4,-1,1,-1,', 'un pollice giù pesa poco, due tipi diversi evitano la coppia, un cuore vince', r2);
  const r3 = await E(async () => {
    const [a, b2] = T, A = __dj.Automix, D = __dj.decks; await D.A.load(a, { force: true }); await D.B.load(b2, { force: true }); D.A.pausedPos = 0; const mk = () => A.makePlan(D.A, D.B, 'smart'), base = Array.from({ length: 60 }, mk), used = [...new Set(base.map(x => x.style))];
    const keep = used[0]; for (const s of used.slice(1)) V.cast(a.key, b2.key, { style: s }, -1); const not = Array.from({ length: 60 }, mk).filter(x => used.slice(1).includes(x.style)).length;
    V.from.clear(); const p0 = base.find(x => x.style === keep), p1 = Object.assign({}, p0, { m: p0.m - 8 }); V.cast(a.key, b2.key, V.how(D.A, D.B, p1), 1); const same = Array.from({ length: 30 }, mk);
    const back = await (async () => { await D.A.load(b2, { force: true }); await D.B.load(a, { force: true }); return Array.from({ length: 40 }, () => A.makePlan(D.A, D.B, 'smart')).filter(x => x.liked).length; })();
    const sel = document.querySelector('#amSwitch'); await D.A.load(a, { force: true }); await D.B.load(b2, { force: true }); sel.value = keep === 'slam' ? 'roll' : 'slam'; const forced = mk().style === sel.value; sel.value = 'random'; V.from.clear(); V.save();
    return { used: used.length, not, same: same.every(x => x.style === keep && x.m === p1.m && x.L === p1.L && x.liked), back, forced, where: same[0].where };
  });
  ok(r3.used > 3 && r3.not === 0, 'i tipi col pollice giù non tornano', r3); ok(r3.same, 'col cuore rifà lo stesso switch, nello stesso punto e con la stessa durata'); ok(r3.back === 0, 'al contrario sceglie da capo'); ok(r3.forced, 'lo switch scelto a mano nel menu vince sempre');

  // quanto spesso il percorso rimette b subito dopo a, prima e dopo il voto (coppia normale, libreria di 300 brani)
  const r4 = await E(async () => {
    const { SetPath: S, Automix: A } = __dj; let s = 5, id = 9000; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, L = [];
    for (let i = 0; i < 300; i++) { const o = T[i % T.length], n = 1 + Math.floor(R() * 12), l = R() < 0.7 ? 'A' : 'B', a = Object.assign({}, o.a, { bpm: 122 + R() * 10, energy: 3 + Math.floor(R() * 7), _genre: 'club', _mood: [R() * .3 + .3, R() * .3 + .3, R() * .3 + .3], key: Object.assign({}, o.a.key, { camelotNum: n, camelotLetter: l }) }); L.push(Object.assign({}, o, { id: ++id, key: 'x' + id, title: 'x' + id, artist: 'y' + i % 90, bpmMult: 1, a, _sp: undefined, _vid: undefined })); }
    const res = { cuore: 0, giu: 0, inv: 0, base: 0, n: 0 };
    for (let k = 0; k < 6; k++) {
      const a = L[k], run = async (seed, ref) => { const p = await S.drive(S.search([a], ref || L.filter(x => x !== a), 10, { mode: 'climb', seed })); return p.map(x => x.t); };
      const first = (await run(1))[0]; const cand = L.filter(x => x !== a && x !== first).map(b => ({ b, q: S.pair(S.feat(a), S.feat(b), 1) })).filter(x => Math.abs(x.q.step) < 0.015).sort((x, y) => y.q.s - x.q.s)[6].b;
      for (let sd = 2; sd < 7; sd++) { res.n++; V.from.clear(); res.base += (await run(sd))[0] === cand; V.put(a.key, cand.key, { s: { echo: 1 } }); res.cuore += (await run(sd))[0] === cand; V.from.clear(); V.put(cand.key, a.key, { s: { echo: 1 } }); res.inv += (await run(sd))[0] === cand; V.from.clear(); const f = (await run(sd))[0]; V.put(a.key, f.key, { s: { echo: -1, roll: -1 } }); res.giu += (await run(sd))[0] === f; }
    } V.from.clear(); return res;
  });
  ok(r4.cuore >= r4.n / 3 && r4.cuore > r4.base + 5 && r4.inv === r4.base && r4.giu === 0, 'percorso: col cuore la coppia torna spesso, al contrario non cambia, bocciata sparisce', r4);

  // --- telefono collegato e switch vero ---
  await E(() => __dj.Remote.start(false)); const ph = await b.newPage(); ph.on('pageerror', e => errs.push('tel ' + e.message)); await init(ph); await ph.emulate(puppeteer.KnownDevices['iPhone 13']); await ph.goto(await E(() => __dj.Remote.url()));
  await ph.waitForFunction(() => window.__remote && __remote.S, { timeout: 15000 }); await p.bringToFront();
  const go = async () => { // porta il brano in onda a pochi beat dallo switch e aspetta che finisca
    await p.waitForFunction(() => __dj.Automix.on && __dj.Automix.plan && !__dj.Automix.trans, { timeout: 30000 });
    await E(() => { const O = __dj.Automix.lead; O.seek(O.posOfBeat(__dj.Automix.prepBeat(__dj.Automix.plan) - 8)); });
    await p.waitForFunction(() => __dj.Automix.trans, { timeout: 30000 }); const s = await E(() => ({ a: __dj.Automix.trans.O.track.title, b: __dj.Automix.trans.I.track.title, st: __dj.Automix.trans.style, el: !!document.querySelector('.am-vote') }));
    await p.waitForFunction(() => !__dj.Automix.trans, { timeout: 60000, polling: 50 }); return s;
  };
  await E(async () => { __dj.SetHistory.MIN = 2; __dj.decks.B.stop(); await __dj.Automix.start(); });
  const s1 = await go(); await p.waitForSelector('.am-vote', { timeout: 4000 }); const v1 = await E(() => { const c = V.cur, i = [...document.querySelectorAll('.am-vote .av-t i')].map(x => x.textContent); return { a: c.a.title, b: c.b.title, i, how: c.how }; });
  ok(!s1.el && v1.a === s1.a && v1.b === s1.b && v1.i.join() === [s1.a, s1.b].join(), 'finito lo switch compaiono i tasti con i due nomi, nel verso giusto', v1.i);
  ok(v1.how.style === s1.st && v1.how.L > 0 && v1.how.gO.length === 2 && v1.how.inBeat != null, 'il voto ricorda com\'era fatto lo switch', v1.how);
  await sleep(700); if (SHOT) await p.screenshot({ path: SHOT + '/pc-domanda.png' });
  ok(await ph.waitForFunction(() => document.querySelector('.vote'), { timeout: 3000, polling: 50 }).then(() => 1, () => 0), 'anche sul telefono');
  if (SHOT) await ph.screenshot({ path: SHOT + '/tel-domanda.png' });
  await ph.evaluate(() => document.querySelector('.vote .up').click());
  ok(await ph.evaluate(() => document.querySelector('.vote .up').getAttribute('aria-pressed') === 'true'), 'telefono: il cuore si accende subito');
  ok(await p.waitForFunction(() => V.cur && V.cur.v === 1 && document.querySelector('.am-vote .up').getAttribute('aria-pressed') === 'true', { timeout: 2000, polling: 20 }).then(() => 1, () => 0), 'e si accende anche sul computer');
  await sleep(250); if (SHOT) { await p.screenshot({ path: SHOT + '/pc-cuore.png' }); await ph.screenshot({ path: SHOT + '/tel-cuore.png' }); }
  await E(() => { V.cur.end = Date.now() + 9000; V.wait(); }); // le foto sono lente: il riquadro non deve andarsene prima del clic
  await p.click('.am-vote .up'); await sleep(60); const v2 = await E(() => ({ v: V.cur.v, n: V.from.size, an: document.querySelector('.am-vote .up').getAnimations({ subtree: true }).length })); ok(v2.v === 0 && v2.n === 0 && v2.an > 0, 'ripremuto: il voto si toglie, con l\'animazione', v2);
  await p.click('.am-vote .dn'); ok(await ph.waitForFunction(() => document.querySelector('.vote .dn').getAttribute('aria-pressed') === 'true', { timeout: 2000, polling: 20 }).then(() => 1, () => 0), 'pollice giù dal computer: arriva sul telefono');
  await p.click('.am-vote .up'); await sleep(200); await p.mouse.move(400, 500);
  ok(await p.waitForFunction(() => !V.cur && !document.querySelector('.am-vote'), { timeout: 6000 }).then(() => 1, () => 0) && await ph.bringToFront().then(() => ph.waitForFunction(() => !document.querySelector('.vote'), { timeout: 3000, polling: 50 })).then(() => 1, () => 0), 'dopo il voto spariscono da soli, su tutti e due');
  await p.bringToFront(); ok(await E(() => __dj.Automix.on && __dj.Automix.lead.playing), 'la musica va avanti');
  // senza toccare niente
  const s2 = await go(); await p.waitForSelector('.am-vote', { timeout: 4000 }); await sleep(300); const n2 = await E(() => V.from.size); await E(() => { V.cur.end = Date.now() + 300; V.wait(); }); await sleep(1500); ok(await E(() => !document.querySelector('.am-vote') && V.from.size) === n2, 'se non tocchi niente non cambia niente', s2);
  // --- storico ---
  await p.waitForFunction(() => { const s = __dj.SetHistory.data[0]; return s && s.items.length >= 3; }, { timeout: 15000 }); await p.click('#histBtn'); await sleep(900);
  const h1 = await E(() => [...document.querySelectorAll('[data-hv]')].map(h => [h.title, __dj.VoteUI.val(h.firstChild)])); ok(h1.length === 2 && h1[0][1] === 1 && h1[1][1] === 0 && h1[0][0].startsWith(`Da ${s1.a} a ${s1.b}`), 'storico: un voto per ogni passaggio, il cuore di prima c\'è', h1);
  await p.click('[data-hv="2"] .dn'); await sleep(250); if (SHOT) await p.screenshot({ path: SHOT + '/pc-storico.png' });
  ok(await E(() => { const s = __dj.SetHistory.data[0].items; return __dj.SetPath.vote({ key: s[1].key }, { key: s[2].key }) === -0.4 && __dj.SetPath.vote({ key: s[2].key }, { key: s[1].key }) === 0; }), 'voto dallo storico: vale, in un solo verso');
  // --- riapertura ---
  const was = await E(async () => { const o = JSON.stringify([...V.from].map(([a, m]) => [a, [...m]])); __dj.Automix.stop(); await new Promise(r => setTimeout(r, 300)); return o; }); await open(); ok(await E(async () => { await V.ready; return JSON.stringify([...V.from].map(([a, m]) => [a, [...m]])); }) === was, 'chiudo e riapro: i voti restano');
  await p.click('#histBtn'); await sleep(600); ok(await E(() => __dj.VoteUI.val(document.querySelector('[data-hv="1"]').firstChild)) === 1, 'e si vedono ancora nello storico');
  // set segnati prima di questa versione: si vota la coppia, senza tipo
  ok(await E(() => { const s = __dj.SetHistory.data[0]; delete s.items[1].sw; V.from.clear(); __dj.SetHistory.render(); document.querySelector('[data-hv="1"] .up').click(); return __dj.SetPath.vote({ key: s.items[0].key }, { key: s.items[1].key }); }) === 1, 'set vecchi: cuore alla coppia anche senza sapere il tipo');
  console.log('ERRS', errs); console.log('bad', bad + errs.length); await b.close(); srv.kill(); process.exit(bad + errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
