// Percorso del set nell'app vera: coda che si riempie, scorre, si corregge; il DJ vince sempre. Serve una cartella di gen_set.py.
// uso: node path.js [cartella] [cartella screenshot]
const puppeteer = require('puppeteer-core'); const path = require('path'); const fs = require('fs'); const sleep = ms => new Promise(r => setTimeout(r, ms));
const DIR = process.argv[2] || '/tmp/sim', SHOT = process.argv[3]; let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', m, x === undefined ? '' : JSON.stringify(x)); };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', userDataDir: require('path').join(require('os').tmpdir(), 'mmpt' + Date.now()), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 1000, deviceScaleFactor: SHOT ? 2 : 1 }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.evaluateOnNewDocument(() => { window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __lt.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); });
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  const files = fs.readdirSync(DIR).filter(f => /\.wav$/.test(f)).slice(0, 8).map(f => path.join(DIR, f));
  await (await p.$('#fileInput')).uploadFile(...files);
  await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 120000 }, files.length);
  // libreria grande: copie degli stessi file con BPM, tonalità, energia, nome e artista diversi
  await p.evaluate(() => { const { lib, SetPath, Automix } = __dj, B = lib.tracks.slice(); let id = Math.max(...B.map(t => t.id)), s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    window.B0 = B; for (let i = 0; i < 400; i++) { const o = B[i % B.length], n = 1 + Math.floor(R() * 12), l = R() < 0.7 ? 'A' : 'B', a = Object.assign({}, o.a, { energy: 3 + Math.floor(R() * 7), key: Object.assign({}, o.a.key, { camelotNum: n, camelotLetter: l, camelot: n + l }) }); a.loudDb = (a.energy - 3) * 3 - 30 + R(); delete a._mood;
      lib.tracks.push(Object.assign({}, o, { id: ++id, key: 'c' + i, title: 'Brano ' + (i + 1), artist: 'Artista ' + Math.floor(R() * 70), a, hot: [], _sp: undefined })); }
    window.q = () => Automix.queue.map(t => t.id); window.settle = async () => { let x; do { x = SetPath.p; await x; await new Promise(r => setTimeout(r, 30)); } while (x !== SetPath.p); }; });
  const E = (f, ...a) => p.evaluate(f, ...a), start = async () => E(async () => { await __dj.decks.A.load(B0[0], { force: true }); await __dj.Automix.start(); await settle(); });
  await start();
  const s1 = await E(() => ({ q: q(), auto: __dj.SetPath.ids.size, next: __dj.decks.B.track.id, roles: [...__dj.SetPath.roles.values()] }));
  ok(s1.q.length === 10 && s1.auto === 10 && !s1.q.includes(s1.next) && new Set(s1.q).size === 10, 'avvio: prossimo sul deck e 10 brani in coda', s1.roles);
  if (SHOT) { await sleep(900); await p.screenshot({ path: SHOT + '/percorso.png' }); }
  const s2 = await E(async () => { const a = q(); __dj.Automix.remove(3); await settle(); const c = q(); return { gone: !c.includes(a[3]), n: c.length, head: a.slice(0, 3).join() === c.slice(0, 3).join(), same: a.filter(x => c.includes(x)).length }; });
  ok(s2.gone && s2.n === 10 && s2.head, 'togliere: non torna, chi stava prima non si muove', s2);
  const s3 = await E(async () => { const a = q(); __dj.Automix.move(5, -1); await settle(); const c = q(); return { pin: c[4] === a[5], head: a.slice(0, 4).join() === c.slice(0, 4).join(), n: c.length, fixed: __dj.SetPath.fixed() }; });
  ok(s3.pin && s3.head && s3.n === 10 && s3.fixed === 5, 'spostare: resta dove l\'ho messo', s3);
  const s4 = await E(async () => { const t = __dj.lib.tracks.find(t => !q().includes(t.id) && t.id > 50); __dj.Automix.add(t); await settle(); return { at: q().indexOf(t.id), n: q().length }; });
  ok(s4.at === 0 && s4.n === 10, '+Q: primo in coda, davanti al percorso', s4);
  if (SHOT) { await sleep(500); await E(() => { document.querySelector('.am-cut').scrollIntoView({ block: 'center' }); }); await sleep(300); await p.screenshot({ path: SHOT + '/miei-e-percorso.png' }); }
  // un cambio vero: entra il brano che era sul deck, poi si carica il primo della coda e in fondo ne arriva uno nuovo
  const a5 = await E(() => { const O = __dj.Automix.lead; O.seek(O.posOfBeat(__dj.Automix.prepBeat(__dj.Automix.plan) - 6)); return { q: q(), next: O.other.track.id }; });
  await p.waitForFunction(id => __dj.Automix.lead.track.id === id && __dj.Automix.plan, { timeout: 60000 }, a5.next); const s5 = await E(async () => { await settle(); return { q: q(), next: __dj.Automix.lead.other.track.id }; });
  ok(s5.next === a5.q[0] && s5.q.length === 10 && s5.q.slice(0, 9).join() === a5.q.slice(1).join(), 'dopo lo switch: scorre di uno, il resto è identico');
  await sleep(400); ok(await E(() => !document.querySelector('.qitem.bye') && document.querySelectorAll('#queue .qitem').length === q().length), 'chi esce dalla coda sparisce anche dallo schermo');
  const s6 = await E(async () => { const c = document.querySelector('#amAuto'); c.checked = false; c.dispatchEvent(new Event('change')); const n = q().length, mine = [...document.querySelectorAll('#queue .qitem')].length; c.checked = true; c.dispatchEvent(new Event('change')); await settle(); return { n, mine, back: q().length }; });
  ok(s6.n === 5 && s6.back === 10, 'parziale: resta solo la mia coda; completo: torna il percorso', s6);
  const s7 = await E(async () => { __dj.Automix.clear(); await settle(); const a = q(); const s = document.querySelector('#amEnergy'); s.value = 'down'; s.dispatchEvent(new Event('change')); await settle(); const d = __dj.Automix.queue.map(t => t.a.energy); s.value = 'climb'; s.dispatchEvent(new Event('change')); await settle(); return { n: a.length, d, n2: q().length }; });
  ok(s7.n === 10 && s7.n2 === 10, 'svuota e cambio di Energia: percorso nuovo', s7);
  // ordine scelto dal DJ: la playlist resta com'è, il percorso arriva solo quando sta per finire
  const s8 = await E(async () => { const { Playlists: P, lib, Automix } = __dj, L = lib.tracks.filter(t => t.id > 50); const long = L.slice(0, 14), short = L.slice(20, 25);
    await P.play({ name: 'Lunga', fixed: long }, true); await settle(); const now = Automix.lead.other.track.id, a = [now, ...q()], ord = long.map(t => t.id); 
    await P.play({ name: 'Corta', fixed: short }, true); await settle(); const b = [Automix.lead.other.track.id, ...q()]; return { long: a.join() === ord.join(), n: a.length, auto: 0, short: b.slice(0, 5).join() === short.map(t => t.id).join(), tot: b.length }; });
  ok(s8.long && s8.short && s8.tot === 11, 'playlist in ordine: rispettata fino in fondo, poi il percorso', s8);
  const s9 = await E(async () => { const pr = __dj.SetPath.sync(true); __dj.Automix.stop(); const a = q().join(); await pr; await settle(); return q().join() === a; }); ok(s9, 'Automix spento a metà ricerca: la coda non cambia');
  // libreria enorme: niente scatti
  const s10 = await E(async () => { const { lib, SetPath } = __dj, L = lib.tracks.slice(); let id = Math.max(...L.map(t => t.id)); while (lib.tracks.length < 5000) { const o = L[lib.tracks.length % L.length]; lib.tracks.push(Object.assign({}, o, { id: ++id, key: 'z' + id, title: 'Altro ' + id, artist: 'Z' + id % 300, a: Object.assign({}, o.a, { _mood: undefined }), _sp: undefined })); }
    await new Promise(r => setTimeout(r, 500)); __lt.length = 0; const t0 = performance.now(); await __dj.Automix.fill(); await new Promise(r => setTimeout(r, 200)); return { ms: Math.round(performance.now() - t0 - 200), lunghi: __lt.slice(), n: q().length }; });
  ok(s10.n === 10 && !s10.lunghi.some(x => x > 60), '5000 brani: nessuno scatto oltre 60 ms', s10);
  console.log('ERRS', errs); console.log('bad', bad + errs.length); await b.close(); process.exit(bad + errs.length ? 1 : 0);
})();
