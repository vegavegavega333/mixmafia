// Scegliere il prossimo brano (Vega, 31/12): "suona dopo" e "in coda" da PC e telefono, Automix avviato sul brano caricato a mano,
// Play sul deck fermo = mix ora, "Lascia finire", pulsanti dei brani che cambiano con l'Automix acceso.
// uso: python3 -I test/gen_set.py /tmp/sim 7 && node build.js && node test/coda.js [cartella]
const puppeteer = require('puppeteer-core'); const path = require('path'); const fs = require('fs');
const sleep = ms => new Promise(r => setTimeout(r, ms)); const DIR = process.argv[2] || '/tmp/sim';
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x != null ? ' · ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', userDataDir: path.join(require('os').tmpdir(), 'mmcoda' + Date.now()), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.setViewport({ width: 1500, height: 950 }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + (process.env.APP || path.resolve(__dirname, '../dist/index.html')));
  const files = fs.readdirSync(DIR).filter(f => /\.wav$/.test(f)).map(f => path.join(DIR, f));
  await (await p.$('#fileInput')).uploadFile(...files);
  await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 120000 }, files.length);
  // libreria grande: copie finte con titoli e artisti diversi. Il telefono è finto: comandi veri, risposte raccolte in __ack
  await p.evaluate(() => {
    const L = __dj.lib.tracks, src = L.slice(); window.SRC = src;
    for (let i = 0; i < 90; i++) { const s = src[i % src.length], t = Object.assign({}, s, { id: 5000 + i, title: 'Finto ' + String.fromCharCode(65 + i % 26) + 'x' + i, artist: 'Artista' + i, _sp: null, _same: null, wasPlayed: false }); t.a = Object.assign({}, s.a, { lowBeats: Float32Array.from(s.a.lowBeats, (v, k) => v * (0.4 + 0.6 * Math.abs(Math.sin(k * (i + 3))))) }); L.push(t); }
    window.R = __dj.Remote; R.C = { send(ev, m) { if (ev === 'ack') window.__ack = m; }, close() { } }; window.tel = async (c, a) => { await R.onMsg('cmd', Object.assign({ c, rid: 1 }, a), 'x'); return __ack; };
    window.Q = () => R.state().q.map(t => t.id); window.AM = __dj.Automix; window.D = __dj.decks;
    window.reset = () => { __dj.Hold.set(false); AM.stop(); for (const d of [D.A, D.B]) { d.eject(); d._hT = null; } AM.played.clear(); AM.clear(); AM.fromList = null; const a = document.querySelector('#amAuto'); a.checked = true; };
    window.go = async (i, at = 32) => { await D.A.load(SRC[i], { force: true }); D.A.seek(D.A.posOfBeat(at)); D.A.play(); await AM.start(); };
  });
  const E = (f, ...a) => p.evaluate(f, ...a), next = () => E(() => AM.on && AM.plan && AM.to.track && AM.to.track.id), wf = (f, ms = 12000, ...a) => p.waitForFunction(f, { timeout: ms, polling: 60 }, ...a).then(() => true, () => false);
  const run = async (n, f) => { if (process.env.ONLY && !new RegExp(process.env.ONLY).test(n)) return; console.log('--- ' + n); await E(() => reset()); await f(); };

  await run('dal telefono, con una playlist lunga in coda', async () => {
    await E(async () => { await go(0); AM.setList(__dj.lib.tracks.slice(40, 100)); AM.queue = __dj.lib.tracks.slice(40, 100); AM.renderQueue(); });
    const r = await E(() => tel('qadd', { id: 5000 })); ok('"in coda" compare in coda sul telefono, per primo', r.ok && (await E(() => Q()))[0] === 5000, r);
    const inList = await E(() => AM.queue[45].id), r2 = await E((id) => tel('qadd', { id }), inList), q2 = await E(() => Q()); ok('un brano già in fondo alla playlist sale, subito dopo il primo', r2.ok && q2[1] === inList && await E((id) => AM.queue.filter(t => t.id === id).length === 1, inList), [r2, q2.slice(0, 3)]);
    ok('la terza volta dice che c\'è già', !(await E(() => tel('qadd', { id: 5000 }))).ok);
  });
  await run('dal telefono, "suona dopo" più volte', async () => {
    await E(() => go(0)); await wf(() => AM.plan); await sleep(300);
    const r1 = await E(() => tel('qnext', { id: 5001 })); ok('il primo è il prossimo', await wf(() => AM.plan && AM.to.track.id === 5001), [r1, await next()]);
    const r2 = await E(() => tel('qnext', { id: 5002 })), r3 = await E(() => tel('qnext', { id: 5003 })); await E(() => tel('qadd', { id: 5004 })); const r5 = await E(() => tel('qnext', { id: 5005 })); await sleep(400);
    const q = await E(() => Q()); ok('gli altri si mettono in fila, senza sostituirlo', await next() === 5001 && q.slice(0, 4).join() === '5002,5003,5005,5004', [await next(), q.slice(0, 5), r2.msg, r3.msg, r5.msg]);
    await E(async () => { const O = AM.lead; O.seek(O.posOfBeat(O.a.nBeats - 60)); AM.mixNow(); AM.mixNow(); }); ok('dopo lo switch tocca al secondo', await wf(() => AM.lead.track.id === 5001 && AM.plan && AM.to.track.id === 5002, 60000), await E(() => [AM.lead.track.id, AM.to.track.id]));
  });
  await run('"suona dopo" sul PC, anche con l\'Automix spento', async () => {
    await E(async () => { await AM.next(SRC[2]); await AM.next(SRC[3]); }); ok('in cima alla coda, in ordine', await E(() => AM.queue[0] === SRC[2] && AM.queue[1] === SRC[3]));
    await E(() => go(0)); ok('l\'Automix parte da lì', await wf(() => AM.plan && AM.to.track === SRC[2]));
    await E(() => tel('qnext', { id: SRC[3].id })); ok('richiederne uno in fila non lo raddoppia', await E(() => AM.queue.filter(t => t === SRC[3]).length === 1 && AM.to.track === SRC[2]));
  });
  await run('"sposta su" sul primo della coda', async () => {
    const up = () => p.evaluate(() => document.querySelector('#queue .qitem:not(.bye) [data-qa=up]').click());
    await E(() => go(0)); await wf(() => AM.plan && AM.queue.length > 4 && !AM._loading); await sleep(600);
    const a = await E(() => ({ n: AM.to.track.id, q: AM.queue.map(t => t.id), tt: document.querySelector('#queue [data-qa=up]').title })); await up();
    ok('il primo diventa il prossimo', a.tt === 'Metti come prossimo' && await wf((id) => AM.plan && AM.to.track.id === id, 12000, a.q[0]), [a.n, a.q.slice(0, 3)]); await sleep(1200);
    const q = await E(() => AM.queue.map(t => t.id)); ok('la coda scala di uno, il resto non cambia', a.q.slice(1).every((id, i) => q[i] === id), [a.q, q]); ok('quello sostituito esce', !q.includes(a.n));
    // anche al posto di un brano chiesto dal DJ, e due volte di fila mentre carica
    await up(); await up(); ok('due volte veloci: vale l\'ultimo', await wf((id) => AM.plan && !AM._loading && AM.to.track.id === id, 12000, q[1]), q.slice(0, 4)); await sleep(800); ok('e la coda segue', await E((id) => AM.queue[0].id === id, q[2]));
    await E(() => { AM.mixNow(); }); const w = await E(() => [AM.plan && AM.plan.mode, !!AM.trans, AM.queue[0].id]); await up();
    if (w[0] === 'now' && !w[1]) ok('con "Mixa ora" già premuto parte il brano nuovo', await wf((id) => AM.trans && AM.trans.I.track.id === id, 30000, w[2]), w); else { ok('"Mixa ora" in attesa', false, w); }
    const z = await E(() => [AM.trans.I.track.id, AM.queue[0].id]); await up(); ok('a switch partito non si tocca niente', await E((z) => !!AM.trans && AM.trans.I.track.id === z[0] && AM.queue[0].id === z[1], z));
    ok('e dopo lo switch tocca a lui', await wf((id) => !AM.trans && AM.plan && AM.to.track.id === id, 60000, z[1]));
  });
  await run('"sposta su" con l\'Automix spento', async () => {
    await E(async () => { AM.add(SRC[2]); AM.add(SRC[3]); AM.move(0, -1); }); ok('la coda resta com\'è', await E(() => AM.queue[0] === SRC[2] && AM.queue[1] === SRC[3]));
  });
  await run('durante lo switch', async () => {
    await E(async () => { await D.B.load(SRC[1], { force: true }); await go(0); AM.mixNow(); AM.mixNow(); }); await wf(() => AM.trans, 30000);
    await E(async () => { await tel('qnext', { id: 5007 }); await tel('qnext', { id: 5008 }); }); ok('si mettono in fila per dopo', await E(() => !!AM.trans && Q().slice(0, 2).join() === '5007,5008'), await E(() => Q().slice(0, 3)));
  });
  await run('Automix parziale: usa i brani che hai chiesto', async () => {
    await E(async () => { document.querySelector('#amAuto').checked = false; await go(0); await tel('qadd', { id: 5009 }); }); ok('il brano in coda diventa il prossimo', await wf(() => AM.plan && AM.to.track.id === 5009), await next());
  });

  for (const [n, f] of [
    ['caricato e fermo', async () => { await D.B.load(SRC[4]); await AM.start(); }],
    ['ascoltato in cuffia col volume giù, ancora in play', async () => { __dj.mixerSet ? 0 : 0; D.B.ch.fader.gain.value = 0; await D.B.load(SRC[4]); D.B.play(); await new Promise(r => setTimeout(r, 1500)); await AM.start(); }],
    ['ancora in caricamento quando premi Avvia', async () => { D.B.load(SRC[4]); await AM.start(); }],
    ['già suonato prima nella serata', async () => { AM.played.add(SRC[4].id); await D.B.load(SRC[4]); await AM.start(); }],
    ['avviato da una playlist', async () => { await D.B.load(SRC[4]); const all = __dj.Playlists.viewNode('all') || __dj.Playlists.viewNode(''); await __dj.Playlists.playLive(all, true, __dj.lib.tracks.slice(6, 20), D.A); }],
  ]) await run('mixi a mano, poi accendi l\'Automix: prossimo ' + n, async () => {
    await E(async () => { await D.A.load(SRC[0]); D.A.seek(D.A.posOfBeat(32)); D.A.play(); }); await E(f); await wf(() => AM.plan); await sleep(500);
    ok('resta quello che hai caricato tu', await E(() => AM.lead === D.A && AM.to.track === SRC[4]), await E(() => [AM.lead.id, AM.to.track && AM.to.track.title]));
  });
  await run('mixi a mano: il brano già uscito non torna', async () => {
    await E(async () => { await D.B.load(SRC[4]); D.B.play(); }); await sleep(7500); await E(async () => { await D.A.load(SRC[0]); D.A.play(); D.B.pause(); await AM.start(); });
    await wf(() => AM.plan); ok('ne sceglie un altro', await E(() => AM.to.track !== SRC[4]), await E(() => AM.to.track && AM.to.track.title));
  });

  await run('Play sul deck fermo con l\'Automix acceso', async () => {
    await E(async () => { await D.B.load(SRC[1]); await go(0); }); await wf(() => AM.plan);
    await p.click('#deckB .play'); ok('parte "mix ora", il brano in onda continua', await E(() => ((AM.plan && AM.plan.mode === 'now') || !!AM.trans) && D.A.playing), await E(() => AM.plan && AM.plan.mode));
    ok('e lo switch arriva davvero su B', await wf(() => AM.trans && AM.trans.I === D.B, 30000));
  });
  await run('Play mentre il prossimo si sta ancora caricando', async () => {
    await E(async () => { await go(0); }); await wf(() => AM.plan); await E(() => { D.B.load(SRC[5]); D.B.toggle(); });
    ok('appena pronto va in mix quello', await wf(() => AM.to.track === SRC[5] && ((AM.plan && AM.plan.mode === 'now') || AM.trans), 15000));
  });

  await run('Lascia finire il brano', async () => {
    await E(async () => { await D.B.load(SRC[1]); await go(0); }); await wf(() => AM.plan); const m0 = await E(() => AM.plan.m);
    await p.click('.tabs button[data-tab="automix"]'); await sleep(150); await p.click('#amState [data-whole]'); const z = await E(() => { const q = AM.plan, a = D.A.a; return { m: q.m, end: q.m + q.L * q.rO * SRC[1].a.beatLen / a.beatLen, last: a.lastSoundBeat, st: R.state().am.whole }; });
    ok('lo switch finisce insieme al brano', z.m > m0 && z.end > z.last - 9 && z.end <= z.last + 1, [m0, z]); ok('il telefono lo sa', z.st === true);
    await E(() => tel('whole', { v: false })); ok('dal telefono si toglie e torna come prima', await E(() => AM.plan.m) < z.m);
    await E(() => tel('whole', { v: true })); await E(() => { AM.mixNow(); AM.mixNow(); }); ok('"Mixa ora" vince', await wf(() => !AM.trans && AM.lead === D.B, 60000)); ok('vale solo per quel brano', await E(() => !AM.whole && !R.state().am.whole));
  });

  await run('cambi tu i brani: il percorso vira verso quel mood', async () => {
    const r = await E(async () => {
      const L = __dj.lib.tracks, SP = __dj.SetPath, old = L.splice(0), base = SRC.find(t => /house1/.test(t.name)); window.OLD = old; L.push(base);
      // due mondi allo stesso tempo e con le stesse tonalità: cambiano genere e carattere
      for (let i = 0; i < 160; i++) { const k = i % 2, t = Object.assign({}, base, { id: 7000 + i, title: 'Mood ' + i, name: 'm' + i, artist: 'Gruppo' + i, genre: k ? 'Trap' : 'House', _sp: null, _same: null }); t.a = Object.assign({}, base.a, { bpm: 122 + (i * 7) % 6, _mood: k ? [0.75, 0.2, 0.5] : [0.4, 0.5, 0.3], energy: 4 + (i >> 1) % 6, key: Object.assign({}, base.a.key, { camelotNum: 1 + (i >> 1) % 12 }), lowBeats: Float32Array.from(base.a.lowBeats, (v, j) => v * (0.4 + 0.6 * Math.abs(Math.sin(j * (i + 3))))) }); L.push(t); }
      base.genre = 'House'; base._sp = null; base.a._mood = [0.4, 0.5, 0.3];
      const calm = async () => { let x; do { x = SP.p; await x; await new Promise(r => setTimeout(r, 60)); } while (x !== SP.p); }, n = () => AM.queue.filter(t => SP.auto(t) && t.genre === 'Trap').length;
      await D.A.load(base, { force: true }); D.A.play(); await AM.start(); await calm(); const a = n(), was = AM.coming;
      await AM.next(L.find(t => t.genre === 'Trap')); await calm(); const c = n(); await AM.next(L.filter(t => t.genre === 'Trap')[5]); await calm(); const d = n(), tot = SP.ids.size, back = AM.queue.includes(was), cut = document.querySelector('.am-cut'), txt = cut && cut.textContent;
      const e1 = L.filter(t => t.genre === 'House')[9]; await AM.next(e1); await AM.next(L.filter(t => t.genre === 'House')[20]); await AM.next(L.filter(t => t.genre === 'House')[30]); await calm(); const h = SP.ids.size - n(); return { a, c, d, tot, back, txt, h, tot2: SP.ids.size };
    });
    ok('prima house; con due brani trap tuoi diventa trap', r.a <= 2 && r.d >= r.tot - 1 && r.c > r.a, r); ok('quello che hai sostituito non torna subito', !r.back); ok('se rimetti house torna house', r.h >= r.tot2 - 1);
    await E(() => { AM.stop(); const L = __dj.lib.tracks; L.splice(0); L.push(...OLD); });
  });

  await run('pulsanti dei brani', async () => {
    const vis = () => E(() => [...document.querySelectorAll('#libBody tr.trk')].slice(0, 1).flatMap(r => [...r.querySelectorAll('.rowact [data-act]')].filter(b => getComputedStyle(b).display !== 'none').map(b => b.dataset.act)).join(''));
    const off = await vis(); await E(async () => { await D.B.load(SRC[1]); await go(0); }); const on = await vis(); ok('spento A e B, acceso "dopo" e "in coda"', /^ABQ/.test(off) && /^NQ/.test(on) && !/[AB]/.test(on), [off, on]);
    await wf(() => AM.plan); await E(() => AM.next(SRC[3])); const id = await E(() => { const no = [D.A.track, D.B.track, ...AM.queue].map(t => t && t.id), r = [...document.querySelectorAll('#libBody tr.trk')].find(r => !no.includes(+r.dataset.id)); r.querySelector('[data-act=N]').click(); return +r.dataset.id; }); await sleep(300); ok('il tasto mette in fila dietro agli altri chiesti così', await E((id) => AM.to.track === SRC[1] && AM.queue[0] === SRC[3] && AM.queue[1].id === id, id));
  });

  console.log('--- cuffia'); await E(() => { __dj.Phones.IDLE = 900; __dj.Phones.open(); }); await sleep(500); await E(() => __dj.Phones.mix(0.6)); await sleep(600); ok('toccandola resta aperta', await E(() => !!__dj.Phones.box)); await p.mouse.move(700, 600); ok('lasciata stare si chiude da sola', await wf(() => !__dj.Phones.box, 3000));
  await E(() => { const P = __dj.Phones; P.open(); P.want = 'A'; }); await sleep(1500); ok('se aspetta la scelta dell\'uscita resta aperta di più', await E(() => !!__dj.Phones.box)); ok('ma poi si chiude anche lei', await wf(() => !__dj.Phones.box, 4500));
  ok('nessun errore', !errs.length, errs.slice(0, 3)); await b.close(); console.log(bad ? bad + ' falliti' : 'Tutto ok'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
