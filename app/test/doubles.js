// La stessa canzone in due file diversi non passa mai due volte: riconoscimento, avvio con le due copie sui deck, percorso, serata lunga, playlist, coda.
// uso: node doubles.js [cartella di gen_set.py]
const puppeteer = require('puppeteer-core'); const path = require('path'); const fs = require('fs');
const DIR = process.argv[2] || '/tmp/sim'; let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', m, x === undefined ? '' : JSON.stringify(x)); };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmdb' + Date.now(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 1000 }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); const E = (f, ...a) => p.evaluate(f, ...a);

  // --- riconoscimento: [titolo, artista, titolo, artista, stessa canzone?, stesso pezzo (non un'altra versione)?]
  const W = 'Mike WiLL Made-It', C = [
    ['23', W + ', Miley Cyrus, Wiz Khalifa, Juicy J', '23', W + '/Miley Cyrus/Wiz Khalifa/Juicy J', 1, 1],
    ['23', W, '23 (feat. Miley Cyrus, Wiz Khalifa & Juicy J) [Official Video]', 'MikeWiLLMadeIt', 1, 1],
    ['23', W, W + ' - 23 ft. Miley Cyrus', '', 1, 1], ['23', 'Miley Cyrus', '23 ft. Miley Cyrus', W, 1, 1], ['01 - Opps', 'Vince Staples', 'Opps', 'Vince Staples; Yugen Blakrok', 1, 1],
    ['Così Così', 'Artista', 'COSI COSI (Extended Mix)', 'artista', 1, 1], ['Bambola - Radio Edit', 'Betta', 'Bambola (1)', 'Betta', 1, 1], ['Bambola', 'Betta', 'Bambola', '', 1, 1], ['Vogue', 'Madonna', 'Vogue - Remastered 2009', 'Madonna', 1, 1],
    ['TOMMI E PRESS - Prod. Bo', 'MI RICHIAMI', 'Tommi e Press', 'Mi richiami', 1, 1], ['Bambola', 'Betta', 'Bambola (Rossi Remix)', 'Betta', 1, 0], ['Bambola', 'Betta', 'Bambola - Rossi Remix', 'Betta', 1, 0],
    ['Angelina Jolie', 'Uno', 'Angelina Jolie', 'Due', 0, 0], ['Gallo - Party Mix', '', 'Gallo - Night Mix', '', 0, 0], ['Gallo - Party Mix', 'Gallo', 'Gallo - Night Mix', 'Gallo', 0, 0], ['Gallo - Notte - Rossi Remix', '', 'Notte', 'Gallo', 1, 0], ['Intro', 'Uno', 'Intro', '', 0, 0], ['23', W, '24', W, 0, 0], ['7 rings', 'Ariana Grande', '7 years', 'Lukas Graham', 0, 0], ['Bad Bad Bad', 'Young Thug', 'Bad and Boujee', 'Migos', 0, 0], ['FERRARI MIX', '', 'FARE FINTA MIX', '', 0, 0], ['Family Ties', 'Baby Keem', 'Family', 'Baby Keem', 0, 0]];
  const r = await E(C => C.map(([a, b, c, d]) => { const x = { title: a, artist: b }, y = { title: c, artist: d }; return [__dj.Same.song(x, y), __dj.Same.song(y, x), __dj.Same.copy(x, y), __dj.Same.group([x]).has(y)]; }), C);
  C.forEach((c, i) => { const [s, s2, k, g] = r[i]; ok(s === !!c[4] && s2 === s && g === s && k === !!c[5], `${c[0]} / ${c[1] || '?'}  ${c[4] ? '=' : '≠'}  ${c[2]} / ${c[3] || '?'}`, s === !!c[4] && k === !!c[5] ? undefined : r[i]); });

  const files = fs.readdirSync(DIR).filter(f => /\.wav$/.test(f)).slice(0, 8).map(f => path.join(DIR, f));
  await (await p.$('#fileInput')).uploadFile(...files);
  await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 120000 }, files.length);
  // 60 canzoni diverse, ognuna in due file con gli artisti scritti in due modi. Stesso audio di partenza, ma bassi rimescolati: contano solo le scritte
  await E(() => {
    const { lib, SetPath, Automix } = __dj, B = lib.tracks.slice(); let id = 1000, s = 9; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const mk = (o, title, artist, a, n) => { const t = Object.assign({}, o, { id: ++id, key: 'c' + id, title, artist, a, hot: [], n, _sp: undefined, _same: undefined }); lib.tracks.push(t); return t; };
    lib.tracks.length = 0; window.P = [];
    for (let i = 0; i < 60; i++) { const o = B[i % B.length], a = Object.assign({}, o.a, { energy: 3 + Math.floor(R() * 7), lowBeats: o.a.lowBeats.map(() => R() * 255), key: Object.assign({}, o.a.key, { camelotNum: 1 + Math.floor(R() * 12), camelotLetter: 'A' }) }), w = i ? 'Canzone ' + i : '23', x = i ? 'Tizio ' + i : 'Mike WiLL Made-It';
      P.push([mk(o, w, x + ', Miley Cyrus, Wiz', a, i), mk(o, w, x + '/Miley Cyrus/Wiz', Object.assign({}, a, { lowBeats: a.lowBeats.map(() => R() * 255) }), i)]); }
    window.settle = async () => { let x; do { x = SetPath.p; await x; await new Promise(r => setTimeout(r, 30)); } while (x !== SetPath.p); };
    window.all = () => [Automix.lead.track, Automix.lead.other.track, ...Automix.queue].map(t => t.n); window.rep = l => l.length - new Set(l).size;
  });
  const s1 = await E(async () => { const [x, y] = P[0], { decks, Automix } = __dj; await decks.A.load(x, { force: true }); await decks.B.load(y, { force: true }); decks.A.play(); await Automix.start(); await settle(); return { on: Automix.lead.track === x, plan: !!Automix.plan, l: all(), r: rep(all()) }; });
  ok(s1.on && s1.plan && s1.l.length === 12 && !s1.r, 'la foto: "23" in onda e l\'altra copia sul deck B, all\'avvio ne sceglie un\'altra', s1.l);
  const s2 = await E(async () => { const { decks, Automix } = __dj; Automix.stop(); decks.A.stop(); decks.B.stop(); Automix.played.clear(); await decks.A.load(P[1][0], { force: true }); await decks.B.load(P[1][1], { force: true }); await Automix.start(); await settle(); return all(); });
  ok(s2[0] !== s2[1] && new Set(s2).size === 12, 'lo stesso con la musica ferma', s2);
  const s3 = await E(async () => { const { Automix } = __dj; await Automix.lead.other.load(P[1][1], { force: true }); await new Promise(r => setTimeout(r, 1200)); await settle(); return { l: all(), plan: !!Automix.plan }; });
  ok(s3.plan && new Set(s3.l).size === s3.l.length, 'copia caricata a mano sull\'altro deck: sostituita', s3.l);
  // serata lunga: 45 canzoni già passate (molte più delle 12 che il percorso guardava), sempre dalla prima copia
  const s4 = await E(async () => { const { Automix, SetPath } = __dj; for (let i = 0; i < 45; i++) Automix.played.add(P[i][0].id); Automix.queue = []; SetPath.reset(); await SetPath.sync(true); await settle(); const l = Automix.queue.map(t => t.n), k = []; for (let i = 0; i < 60; i++) { const t = Automix.pickFresh(Automix.lead.track); k.push(t.n); } return { l, k: Math.min(...k), r: rep(l) }; });
  ok(s4.l.length >= 9 && s4.l.every(n => n >= 45) && !s4.r && s4.k >= 45, 'serata lunga: non torna nessuna canzone già suonata', s4);
  const s5 = await E(async () => { const { Automix } = __dj, was = Automix.queue.length, t = P[50][0]; const a = Automix.add(P[Automix.lead.track.n][1]), c = Automix.add(t), d = Automix.add(P[50][1]); await settle(); return { a, c, d, n: Automix.queue.filter(x => x.n === 50).length + (Automix.lead.other.track.n === 50) }; });
  ok(s5.a === false && s5.d === false && s5.n === 1, 'in coda a mano: la copia di quella in onda e il doppione non entrano', s5);
  const s6 = await E(async () => { const { Playlists, Automix, decks } = __dj; const L = [0, 1, 2, 3, 4, 5].flatMap(i => P[i]); Automix.stop(); for (const d of [decks.A, decks.B]) d.stop(); await Playlists.play({ name: 'Doppia', fixed: L }, true); await settle(); return all(); });
  ok(s6.slice(0, 6).join() === '0,1,2,3,4,5' && new Set(s6).size === s6.length, 'playlist con ogni canzone due volte: ne suona una', s6);
  const s7 = await E(async () => { const { Playlists } = __dj; await Playlists.play({ name: 'Doppia 2', fixed: [0, 6, 7, 8].flatMap(i => [P[i][1], P[i][0]]) }, true); await settle(); return all(); });
  ok(s7.slice(0, 4).join() === '0,6,7,8' && new Set(s7).size === s7.length, 'cambio di playlist a musica accesa', s7);
  // l'impronta del suono: scritte che non c'entrano, stessa registrazione
  const s8 = await E(() => { const { Same } = __dj, [x, y] = [P[20][0], P[21][0]], t = Object.assign({}, x, { title: 'traccia scaricata', artist: 'boh', _same: null, a: Object.assign({}, x.a, { lowBeats: x.a.lowBeats.map((v, i) => x.a.lowBeats[Math.max(0, i - 1)] * 0.96) }) }); return [Same.copy(x, t), Same.copy(y, t), Same.group([x]).has(t)]; });
  ok(s8[0] && !s8[1] && s8[2], 'stesso suono con un altro nome: riconosciuto', s8);
  // due giri veri, fino in fondo allo switch
  const seen = [await E(() => __dj.Automix.lead.track.n)]; for (let i = 0; i < 2; i++) { const nx = await E(() => { const A = __dj.Automix, O = A.lead; O.seek(O.posOfBeat(A.prepBeat(A.plan) - 6)); return O.other.track.id; }); await p.waitForFunction(id => __dj.Automix.lead.track.id === id && __dj.Automix.plan, { timeout: 90000 }, nx); seen.push(await E(() => __dj.Automix.lead.track.n)); }
  seen.push(await E(() => __dj.Automix.lead.other.track.n)); ok(new Set(seen).size === 4, 'due switch veri: quattro canzoni diverse', seen);
  console.log('ERRS', errs); console.log('bad', bad + errs.length); await b.close(); process.exit(bad + errs.length ? 1 : 0);
})();
