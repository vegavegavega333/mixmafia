// Un brano rimasto solo in onda torna al suo BPM: mix col SYNC, taglio secco, Automix acceso dopo, Automix spento a metà rincorsa.
// Il pitch mosso a mano invece resta dov'è. E a BPM lontani il vecchio che canta continua sopra l'intro del nuovo (carryOn).
// uso: python3 -I test/gen_set.py /tmp/sim 7 && node build.js && node test/tempo_home.js [cartella]
const puppeteer = require('puppeteer-core'), path = require('path'), sleep = ms => new Promise(r => setTimeout(r, ms)), DIR = process.argv[2] || '/tmp/sim';
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x != null ? ' · ' + JSON.stringify(x) : '')); };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const open = async () => {
    const p = await (await b.createBrowserContext()).newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
    await (await p.$('#fileInput')).uploadFile(path.join(DIR, 'trap1.wav'), path.join(DIR, 'trap2.wav'));
    await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 90000 });
    await p.evaluate(async () => { const k = x => __dj.lib.tracks.find(t => t.name.startsWith(x)); await __dj.decks.A.load(k('trap1')); await __dj.decks.B.load(k('trap2')); });
    return p;
  };
  const rate = (p, id = 'B') => p.evaluate(id => +__dj.decks[id].rate.toFixed(4), id), sync = (p) => p.evaluate(() => { __dj.decks.A.play(); __dj.decks.B.sync(); });
  // le pagine girano insieme: ognuna aspetta soltanto
  const cut = async () => { const p = await open(); await sync(p); await sleep(400); await p.evaluate(() => { __dj.decks.B.play(); __dj.decks.A.pause(); }); const r = await rate(p); await sleep(9000); const z = await rate(p); ok('taglio secco dopo il SYNC: torna al suo BPM', r !== 1 && z === 1, [r, z]); await p.close(); };
  const later = async () => { const p = await open(); await sync(p); await p.evaluate(() => __dj.decks.B.play()); await sleep(800); await p.evaluate(async () => { __dj.decks.A.pause(); await __dj.Automix.start(); }); const r = await rate(p); await sleep(9000); const z = await rate(p); ok('Automix acceso dopo un mix a mano: torna al suo BPM', r !== 1 && z === 1, [r, z]); await p.close(); };
  const hand = async () => { const p = await open(); await sync(p); await p.evaluate(() => { __dj.decks.B.play(); const s = __dj.decks.B.el.querySelector('.pitchSl'); s.value = -0.5; s.oninput(); }); await sleep(600); await p.evaluate(() => __dj.decks.A.pause()); const r = await rate(p); await sleep(6000); const z = await rate(p); ok('pitch mosso a mano: resta dov\'è', r !== 1 && z === r, [r, z]); await p.close(); };
  const half = async () => {
    const p = await open(); await p.evaluate(async () => { __dj.decks.A.play(); await __dj.Automix.start(); __dj.Automix.mixNow(); }); await p.waitForFunction(() => Math.abs(__dj.decks.A.rate - 1) > 0.004, { timeout: 30000 }); await p.evaluate(() => __dj.Automix.stop());
    const r = await rate(p, 'A'); await sleep(6000); const z = await rate(p, 'A'); ok('Automix spento a metà rincorsa: torna al suo BPM', r !== 1 && z === 1, [r, z]); await p.close();
  };
  // il vecchio che canta: regole di scelta, con una voce finta
  const carry = async () => {
    const p = await open(); const r = await p.evaluate(() => {
      const O = __dj.decks.A, AM = __dj.Automix, S = __dj.Stems, rd = S.ready, vi = S.voiceIn; S.ready = () => true; S.voiceIn = () => 1; O.a.sec = [{ beat: 100, from: 'strofa', to: 'strofa', w: 1 }, { beat: 132, from: 'strofa', to: 'ritornello', w: 1 }];
      const q = (o) => Object.assign({ m: 132, room: 4, L: 24, D: 32, rO: 0.85, style: 'silence', sel: 'random', ent: 'auto', again: null, H: null, no: new Set(), oBeats: n => n / 2, minStart: 64, last: 200, endBeat: 200, free: true, now: false }, o), f = (o) => AM.carryOn(O, q(o));
      const x = { rit: f({}), lontano: f({ m: 100 }), fine: f({ m: 100, endBeat: 120 }), cuore: f({ H: { style: 'echo' } }), rifatto: f({ again: { cont: true, L: 28 } }), vecchio: f({ again: { L: 16 } }), giu: f({ no: new Set(['echo']) }), mano: f({ sel: 'brake' }) }; S.voiceIn = () => 0; x.zitto = f({}); S.ready = rd; S.voiceIn = vi; return x;
    });
    ok('prima del ritornello continua, e così se il brano sta finendo', r.rit && r.rit.L === 32 && r.fine && r.fine.m + r.fine.room <= 120, [r.rit, r.fine]);
    ok('altrove, senza voce, con un effetto scelto a mano o con un cuore: tutto come prima', !r.lontano && !r.zitto && !r.mano && !r.cuore && !r.vecchio);
    ok('cuore su questo switch: rifatto uguale; pollice giù sull\'echo: riverbero', r.rifatto && r.rifatto.L === 28 && r.giu && r.giu.style === 'reverb', [r.rifatto, r.giu]); await p.close();
  };
  // al massimo due per volta, per non falsare i tempi
  await Promise.all([cut(), later()]); await Promise.all([hand(), half()]); await carry();
  ok('nessun errore', !errs.length, errs); console.log(bad ? bad + ' errori' : 'TUTTO OK'); await b.close(); process.exit(bad ? 1 : 0);
})();
