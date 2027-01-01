// Rap e reggaeton agli stessi BPM: ritmo, genere scritto nel file, stessi tempi di prima, voti già dati.
// uso: python3 test/gen_set.py /tmp/gen4 400 && node build.js && node test/genre.js /tmp/gen4
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), DIR = process.argv[2] || '/tmp/gen4';
(async () => {
  const b = await chromium.launch(), p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let bad = 0; const ok = (c, n, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); };
  const files = fs.readdirSync(DIR).filter((f) => /\.wav$/.test(f)).map((f) => path.join(DIR, f));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.setInputFiles('#fileInput', files);
  await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), files.length, { timeout: 120000 });

  const g = await p.evaluate(() => __dj.lib.tracks.map((t) => [t.name, Math.round(t.a.bpm), __dj.Automix.genreOf(t.a, t)]));
  for (const x of g) ok(x[2] === (/reggaeton/.test(x[0]) ? 'reggaeton' : 'rap'), 'ritmo di ' + x[0], x.slice(1));

  const tags = await p.evaluate(() => {
    const A = __dj.Automix, t = __dj.lib.tracks, rap = t.find((x) => /rap95/.test(x.name)), reg = t.find((x) => /reggaeton96/.test(x.name)), o = {};
    const of = (x, s) => { const was = x.genre; x.genre = s; const r = A.genreOf(x.a, x); x.genre = was; return r; };
    for (const s of ['Hip-Hop/Rap', 'Rap', 'R&B', 'Latin Trap', 'Hip-Hop; Trap', 'Pop', '', 'Rap; Reggaeton']) o[s || 'vuoto'] = of(reg, s);
    return { o, reg: of(rap, 'Reggaeton'), urb: of(rap, 'Urbano latino'), vuoto: of(rap, '') };
  });
  ok(['Hip-Hop/Rap', 'Rap', 'R&B', 'Hip-Hop; Trap'].every((k) => tags.o[k] === 'rap') && tags.reg === 'reggaeton' && tags.urb === 'reggaeton', 'il genere scritto nel file decide', tags);
  ok(['Pop', 'vuoto', 'Rap; Reggaeton'].every((k) => tags.o[k] === 'reggaeton') && tags.vuoto === 'rap', 'se il file non lo dice, decide il ritmo');

  // chi lo canta conta prima del ritmo: nomi noti, "feat.", titolo "Artista - Titolo", e gli altri suoi brani in libreria
  const who = await p.evaluate(() => {
    const A = __dj.Automix, L = __dj.lib.tracks, reg = L.find((x) => /reggaeton96/.test(x.name)), rap = L.find((x) => /rap95/.test(x.name)), oth = L.filter((x) => x !== reg).slice(0, 2);
    const of = (x, artist, title, genre = '') => { const w = [x.artist, x.title, x.genre]; Object.assign(x, { artist, title, genre }); const r = A.genreOf(x.a, x); [x.artist, x.title, x.genre] = w; return r; };
    const r = { noto: of(reg, 'Paky', 'Prova'), feat: of(reg, 'Nessuno Mai', 'Prova (feat. Sfera Ebbasta)'), titolo: of(reg, '', 'Baby Gang - Prova'), latino: of(rap, 'Bad Bunny', 'Prova'), ignoto: of(reg, 'Nessuno Mai', 'Prova'), file: of(reg, 'Paky', 'Prova', 'Reggaeton'), due: of(reg, 'Paky, Bad Bunny', 'Prova') };
    const was = oth.map((x) => [x.artist, x.genre]); for (const x of oth) Object.assign(x, { artist: 'Nessuno Mai', genre: 'Trap' }); A._ag = null; r.libreria = of(reg, 'Nessuno Mai', 'Prova'); oth.forEach((x, i) => ([x.artist, x.genre] = was[i])); A._ag = null; return r;
  });
  ok(who.noto === 'rap' && who.feat === 'rap' && who.titolo === 'rap' && who.latino === 'reggaeton' && who.libreria === 'rap', 'chi lo canta decide prima del ritmo', who);
  ok(who.ignoto === 'reggaeton' && who.file === 'reggaeton' && who.due === 'reggaeton', 'se non si sa chi è, o canta di tutti e due, resta il ritmo; il file vince sempre');
  const old = await p.evaluate(() => { const T = __dj.Taste; return [T.feat({ diff: 0.1, genre: 'trap' }), T.feat({ diff: 0.1, genre: 'club', g: 'rap' }), T.feat({ diff: 0.1, genre: 'pop' })].map((x) => x.g); });
  ok(old[0] === 'trap' && old[1] === 'rap' && old[2] === null, 'i primi cuori sulla trap contano come trap', old);

  const same = await p.evaluate(() => {
    const A = __dj.Automix, S = __dj.SetPath, t = __dj.lib.tracks, a = t.find((x) => /rap95/.test(x.name)), r = [];
    for (const x of t) if (x !== a) { a.genre = 'Rap'; const u = A.tempoFit(a, x, 'climb'); a.genre = 'Reggaeton'; r.push(u === A.tempoFit(a, x, 'climb')); }
    a.genre = 'Rap'; const g1 = S.feat(a).g; a.genre = 'Reggaeton'; const g2 = S.feat(a).g; a.genre = ''; return [r.every(Boolean), g1, g2];
  });
  ok(same[0] && same[1] === 'rap' && same[2] === 'reggaeton', 'i tempi del rap restano quelli di prima e il percorso segue il genere', same);

  const w = await p.evaluate(() => {
    const { Votes: V, Taste: T, lib } = __dj, a = lib.tracks.find((x) => /rap95/.test(x.name)), c = lib.tracks.find((x) => /rap89/.test(x.name)); V.from.clear();
    V.cast(a.key, c.key, { style: 'echo', diff: 0.02, g: 'reggaeton' }, 1); const r = { rap: T.w('echo', 0.02, 'rap'), trap: T.w('echo', 0.02, 'trap'), reg: T.w('echo', 0.02, 'reggaeton') };
    V.from.clear(); V.cast('altro|1|2', c.key, { style: 'echo', diff: 0.02, g: 'reggaeton' }, 1); r.fuori = T.w('echo', 0.02, 'reggaeton'); V.from.clear(); V.rev++; V.save(); return r;
  });
  ok(w.rap === w.trap && w.rap > w.reg && w.fuori === w.rap, 'un cuore vecchio su un rap, segnato reggaeton, conta per rap e trap', w);
  ok(!errs.length, 'nessun errore', errs); await b.close(); console.log('bad', bad); process.exit(bad ? 1 : 0);
})();
