// Generi, qualità dei file e copia migliore. Libreria finta su due chiavette, con l'analisi di un brano vero.
// Uso: node build.js && node test/generi.js   (SHOT=cartella per le schermate)
const { chromium } = require('playwright-core'), path = require('path'), fs = require('fs'), assert = require('assert'), SHOT = process.env.SHOT;
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] }), ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1 }), p = await ctx.newPage(), errs = [], ok = (s) => console.log('ok  ', s);
  p.on('pageerror', e => errs.push(e.message)); await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj); const E = (f, a) => p.evaluate(f, a), shot = async (n) => { if (SHOT) { await p.waitForTimeout(600); await p.screenshot({ path: path.join(SHOT, n + '.png') }); } };
  await p.setInputFiles('#fileInput', path.join(__dirname, 't0.wav')); await p.waitForFunction(() => __dj.lib.tracks.length === 1 && __dj.lib.tracks[0].a, null, { timeout: 40000 });

  // ---------- genere di un brano ----------
  // [titolo, artista, genere nel file, cartella, bpm, genere atteso]
  const G = [
    ['Tran Tran', 'Sfera Ebbasta', 'Music', '', 140, 'trapita'], ['Cupido (feat. Quavo)', 'Sfera Ebbasta/Quavo', '', 'TRAP USA', 146, 'trapita'], ['Fuck Up Some Commas', 'Future', '', '', 130, 'trapusa'], ['One Dance', 'Drake/Wizkid/Kyla', '', '', 104, 'trapusa'],
    ['Secreto', 'Anuel AA, KAROL G', '', '', 92, 'reggaeton'], ['Suave (Remix)', 'El Alfa', '', 'LATINA', 120, 'dembow'], ['Patricinha', 'Mc Pedrinho/Ecologyk', '', '', 132, 'funk'], ['Sua amiga deu', 'MC Levin', '', '', 130, 'funk'], ['COWBOY FUNK', 'Young Madz, Mc Zudo', '', '', 130, 'funk'],
    ['Uptown Funk', 'Nessuno', '', '', 115, 'house'], ['Pezzo sconosciuto', 'Tizio', '', 'DJ SET 2k21/AFTERLIFE', 124, 'techno'], ['Senza nome', 'Caio', '', 'DJ SET 2k21/LATINA', 100, 'reggaeton'], ['Groove', 'Sempronio', 'Tech House', '', 128, 'house'], ['Peak', 'Sempronio', 'Techno (Peak Time)', '', 138, 'techno'],
    ['Come mai', 'Rapper nuovo', 'Hip-Hop', '', 90, 'trapita'], ['Money', 'New rapper', 'Hip-Hop', '', 90, 'trapusa'], ['Dub uno', 'Ignoto A', '', '2026 TECH DUB SET', 126, 'house'], ['Dub due', 'Ignoto B', '', '2026 TECH DUB SET', 140, 'techno'],
    ['Con lui', 'Amico Nuovo, Shiva', '', '', 140, 'trapita'], ['Da solo', 'Amico Nuovo', '', '', 140, 'trapita'], ['Hips', 'Shakira', '', '', 100, 'altro'],
    // segnalati da Vega l'1/1/2027: rapper italiani e "Mc Drive" finiti nel funk; un titolo brasiliano senza artista non trovava posto
    ['Body (feat. Guè)', 'Enny P, Guè', '', '', 78, 'trapita'], ["Ratchet O'Clock (feat. Artie 5ive)", 'Enny P, Artie 5ive', '', '', 150, 'trapita'], ['Mc Drive', '', '', 'HL/TRAP 2016', 136, 'trapita'], ['Come Mc Pao', 'Mc Pao, Baby Kirua', '', '', 140, 'trapita'],
    ['Jogando Pro Ladrão', '', '', '', 85, 'funk'], ['Vai Novinha', 'DJ Mai Sentito', '', '', 130, 'funk'], ['Aquecimento', 'DJ Tizio da ZL', '', '', 130, 'funk'], ['Solta', 'Caio SP', '', '', 130, 'funk'], ['Mc Ignoto - Base nova', '', '', '', 130, 'funk'],
    ['Da Funk', 'Daft Punk', '', '', 111, 'house'], ['Disco Funk', 'Purple Disco Machine', '', '', 120, 'house'], ['Baile Inolvidable', 'Bad Bunny', '', '', 100, 'reggaeton'], ['Dejala que baile', '', '', 'LATINA', 100, 'reggaeton'],
    // lo stesso brano due volte, una senza artista
    ['Giro di notte (feat. Shiva)', 'MamboLosco', '', '', 140, 'trapita'], ['Giro di notte', '', '', '', 140, 'trapita']
  ];
  const r = await E((G) => {
    const { lib, Usb, Genres, Playlists: P } = __dj, o = lib.tracks[0]; lib.tracks.length = 0; let id = 100; Usb.devs = ['UNO', 'DUE'].map((name) => ({ name, kind: 'desktop', root: name })); Usb.cur = 'UNO'; Usb.fused = false;
    window.mk = (title, artist, genre, dir, bpm, dev, x) => { const f = { size: 6e6, name: title + '.mp3', lastModified: 1, slice: o.file.slice.bind(o.file), arrayBuffer: () => o.file.arrayBuffer() }, t = Object.assign({}, o, { id: ++id, key: title + '.mp3|' + id + '|1', name: title + '.mp3', title, artist, genre, usb: dev, file: f, dirs: [dir], srcs: [{ dev, file: f, dirs: dir ? [dir] : [], key: 'k' + id }], a: Object.assign({}, o.a, { bpm, _mood: undefined, lowBeats: o.a.lowBeats && o.a.lowBeats.map((v, i) => (v + i * id) % 255) }), _same: undefined, _gk: undefined, _g: undefined, _gK: undefined, kb: 320 }, x); lib.tracks.push(t); return t; };
    G.forEach((g, i) => mk(...g.slice(0, 5), i % 2 ? 'DUE' : 'UNO')); Genres.changed(); Genres._ix = null; P.renderSide(); Usb.render(); __dj.setLibView('all'); return lib.tracks.map((t) => Genres.id(t));
  }, G);
  G.forEach((g, i) => assert.equal(r[i], g[5], g[0] + ' / ' + g[1] + ': ' + r[i])); ok(G.length + ' brani nel genere giusto');
  // le playlist del DJ comandano: tutto quello che sta in Clubhouse e Housework è house, anche in una playlist di Engine
  assert.deepEqual(await E(() => { const { Playlists: P, Genres: G, lib } = __dj, k = (s) => lib.tracks.find((t) => t.title === s); P.create('Clubhouse', [k('Hips').key]); P.create('Housework', [k('Peak').key]); G._ix = null; return [G.id(k('Hips')), G.id(k('Peak')), G.fam(k('Money')), G.fam(k('Secreto')), G.fam(k('Dub uno'))]; }), ['house', 'house', 'rap', 'reggaeton', '']); ok('playlist Clubhouse e Housework');

  // ---------- una chiavetta sola, e unite ----------
  const n = (id) => E((id) => { const x = document.querySelector(`#genBar [data-gen=${id}] small`); return x ? +x.textContent : 0; }, id), rows = () => p.$$eval('#libBody tr.trk', (r) => r.length), sum = (dev) => E(([dev]) => __dj.lib.tracks.filter((t) => __dj.Genres.id(t) === 'trapita' && (!dev || t.usb === dev)).length, [dev]);
  await E(() => { __dj.setLibView('usb:DUE'); }); const due = await sum('DUE'), tot = await sum(''); assert(due > 0 && due < tot); assert.deepEqual(await E(() => [...document.querySelectorAll('#libBody tr.trk')].slice(0, 3).map(r => r.cells[0].textContent)), ['1', '2', '3'], 'la chiavetta aperta si conta da 1'); assert.equal(await n('trapita'), due);
  await p.click('#genBar [data-gen=trapita]'); assert.equal(await rows(), due); assert.equal(await p.textContent('#plBar .plname'), 'Trap italiana'); assert.equal(await E(() => __dj.lib.view), 'gen:trapita|usb:DUE'); assert.equal(await p.locator('#sideNav [data-lv="usb:DUE"].on').count(), 1);
  await shot('chiavetta'); await p.click('[data-lv=all]'); await p.click('#usbFuse'); assert.equal(await n('trapita'), tot); await p.click('#genBar [data-gen=trapita]'); assert.equal(await rows(), tot); await shot('unite'); ok('su una chiavetta e con le chiavette unite');
  // è una playlist vera: la coda dell'Automix prende solo quelli
  assert.equal(await E(() => { const P = __dj.Playlists; return P.shown(P.viewNode(__dj.lib.view)).every((t) => __dj.Genres.id(t) === 'trapita'); }), true);
  // genere sbagliato: trascinato su un altro genere ci resta, anche dopo aver riaperto
  const box = await p.$('#libBody tr.trk'), id = +(await box.getAttribute('data-id')); await E((id) => { const t = __dj.lib.tracks.find((x) => x.id === id), d = new DataTransfer(), el = document.querySelector('#genBar [data-gen=house]'); d.setData('text/x-track', String(id)); for (const e of ['dragover', 'drop']) el.dispatchEvent(new DragEvent(e, { bubbles: true, cancelable: true, dataTransfer: d })); }, id);
  assert.equal(await rows(), tot - 1); assert.equal(await E((id) => __dj.Genres.id(__dj.lib.tracks.find((x) => x.id === id)), id), 'house'); assert.equal(await E(async (id) => (await __dj.DB.get('meta', __dj.lib.tracks.find((x) => x.id === id).key)).gm, id), 'house'); ok('correzione a mano');
  // chiavetta tolta mentre si guarda un suo genere: si torna a tutti i brani
  await E(() => { __dj.Usb.fuse(false); __dj.setLibView('gen:trapita|usb:DUE'); __dj.Usb.detach('DUE', true); }); assert.equal(await E(() => __dj.lib.view), 'all'); ok('chiavetta tolta');

  // ---------- formato e kbps ----------
  const kb = await E(async () => {
    const Q = __dj.Quality, mp3 = (br, frames, id3) => { const V = Q.V1.indexOf(br), len = Math.floor(144000 * br / 44100), o = new Uint8Array(id3 + len * 40); if (id3) { o.set([73, 68, 51, 3, 0, 0]); const s = id3 - 10; o.set([(s >> 21) & 127, (s >> 14) & 127, (s >> 7) & 127, s & 127], 6); } for (let i = 0; i < 40; i++) o.set([0xFF, 0xFB, V << 4, 0x40], id3 + i * len); if (frames) { o.set([88, 105, 110, 103, 0, 0, 0, 3], id3 + 36); new DataView(o.buffer).setUint32(id3 + 44, frames); new DataView(o.buffer).setUint32(id3 + 48, 5e6); } return new Blob([o]); };
    return [await Q.mp3(mp3(320, 0, 0)), await Q.mp3(mp3(128, 0, 300010)), await Q.mp3(mp3(192, 7000, 500))];
  });
  assert.deepEqual(kb.slice(0, 2), [320, 128]); assert(Math.abs(kb[2] - 5e6 * 8 / (7000 * 1152 / 44100) / 1000) < 1, 'VBR: la media ' + kb[2]); ok('kbps letti dal file, anche con la copertina dentro');
  await E(() => { const { lib } = __dj, L = lib.tracks; L[0].kb = 128; Object.assign(L[1], { name: 'x.opus', kb: 0, file: { size: 160 * 125 * (L[1].a.duration) } }); L[2].name = 'y.flac'; __dj.setLibView('all'); });
  const cell = (i) => E((i) => { const t = __dj.lib.tracks[i], e = document.querySelector(`#libBody tr[data-id="${t.id}"] .qc`); return [e.textContent, e.classList.contains('low')]; }, i);
  assert.deepEqual(await cell(0), ['MP3 128', true]); assert.deepEqual(await cell(1), ['Opus 160', false]); assert.match((await cell(2))[0], /^FLAC \d+/);
  await p.click('#lib th[data-sort=file]'); assert.equal(await p.locator('#libBody tr.trk .qc').first().textContent(), 'MP3 128'); await shot('qualita');
  const wide = () => E(() => document.querySelector('#libBody .qc').getBoundingClientRect().width); assert(await wide() > 50); await E(() => __dj.Settings.set('qual', 'off')); assert.equal(await wide(), 0); await E(() => __dj.Settings.set('qual', 'fmt')); assert.equal(await p.locator('#libBody .qc b').first().isVisible(), false); await E(() => __dj.Settings.set('qual', 'full')); ok('riga, ordine e impostazione');

  // ---------- la copia migliore ----------
  const best = await E(async () => {
    const { lib, Quality: Q, SetPath, Automix: A, Usb } = __dj, T = (x) => mk('Notte fonda', 'Ghali', '', '', 100, 'UNO', x), o = lib.tracks[0].a; for (const t of lib.tracks) t.usb = t.srcs[0].dev = 'UNO';
    const lo = T({ kb: 128 }), hi = T({ kb: 320 }), near = T({ kb: 310 }), short = T({ kb: 320 }), rmx = mk('Notte fonda (Rossi Remix)', 'Ghali', '', '', 100, 'UNO', { kb: 320 }); lo.a = Object.assign({}, lo.a, { duration: 180 }); hi.a = Object.assign({}, lo.a, { duration: 181 }); near.a = Object.assign({}, lo.a); short.a = Object.assign({}, lo.a, { duration: 30 }); rmx.a = Object.assign({}, rmx.a, { duration: 180 }); lo.hot = [1, null, null, null]; hi.hot = null;
    const nm = (t) => ({ [lo.id]: 'lo', [hi.id]: 'hi', [near.id]: 'near', [short.id]: 'short', [rmx.id]: 'rmx' }[t.id] || '?'), free = await SetPath.drive(SetPath.free(new Set(), new Set()));
    const out = { up: Q.up([lo, near, short, rmx]).map(nm), air: Q.up([lo], lo).map(nm), free: free.map(nm).filter((x) => x !== '?').sort(), hot: hi.hot && hi.hot[0] };
    A.queue = []; A.addMany([lo]); out.coda = A.queue.slice(0, 1).map(nm); lib.tracks.splice(lib.tracks.indexOf(hi), 1); lib.tracks.splice(lib.tracks.indexOf(near), 1); out.tolta = Q.up([lo]).map(nm); return out;
  });
  assert.deepEqual(best.up, ['hi', 'near', 'hi', 'rmx']); assert.deepEqual(best.air, ['lo'], 'il brano in onda non si cambia'); assert.deepEqual(best.free, ['hi', 'near', 'rmx']); assert.equal(best.hot, 1, 'gli hot cue seguono'); assert.deepEqual(best.coda, ['hi']); assert.deepEqual(best.tolta, ['lo'], 'la migliore non c\'è più: suona quella che c\'è'); ok('Automix sulla copia migliore');
  // la stima dal peso sbagliava (copertina grande): letti i kbps veri, la copia migliore si ricalcola
  const late = await E(async () => {
    const { Quality: Q } = __dj, w = (mb, n) => mk('Alba chiara', 'Ghali', '', '', 100, 'UNO', { file: { size: mb * 1e6, name: n + '.mp3' }, name: n + '.mp3' }), x = w(9, 'x'), y = w(3, 'y'); x.a = Object.assign({}, x.a, { duration: 200 }); y.a = Object.assign({}, x.a); delete x.kb; delete y.kb;
    const nm = (t) => t === x ? 'x' : 'y', a = nm(Q.up([y])[0]), old = Q.mp3; Q.mp3 = async (f) => f === x.file ? 96 : 320; Q.read(x); Q.read(y); await new Promise((r) => setTimeout(r, 300)); Q.mp3 = old; return [a, nm(Q.up([y])[0]), nm(Q.up([x])[0])];
  });
  assert.deepEqual(late, ['x', 'y', 'y']); ok('copia migliore dopo i kbps veri');
  // "Controlla i file" scopre un 320 finto: la copia migliore cambia appena finito il controllo
  const fin = await E(async () => {
    const { Quality: Q, FileCheck: F, lib } = __dj, w = (kb) => mk('Ombre', 'Ghali', '', '', 100, 'UNO', { kb, key: 'ombre' + kb, name: kb + '.mp3' }), x = w(320), y = w(192); x.a = Object.assign({}, x.a, { duration: 200 }); y.a = Object.assign({}, x.a); const nm = (t) => t === x ? 'x' : 'y', a = nm(Q.up([y])[0]);
    const pc = F.piece, cu = F.cutoff, po = F.pool; F.pool = () => [x]; F.piece = async () => 0; F.cutoff = () => 16; F.win = { el: null }; const pa = F.paint; F.paint = () => {}; await F.run(F.win); Object.assign(F, { piece: pc, cutoff: cu, pool: po, paint: pa, win: null }); return [a, nm(Q.up([y])[0]), nm(Q.up([x])[0])];
  });
  assert.deepEqual(fin, ['x', 'y', 'y']); ok('copia migliore dopo il controllo dei file');

  // ---------- chiavette nel browser: Windows non dice il nome della radice ----------
  const nav = await E(async () => {
    const { Usb: U, lib, Playlists: P, DB } = __dj; lib.tracks.length = 0; U.devs = []; U.saved = []; U.names = []; delete window.mmUsb; P.list = [{ id: 1, name: 'Vecchia', keys: [], src: 'engine', dev: '\\', parent: null, ord: 1 }]; P.folders = [];
    const disk = (name) => { const h = { name, kind: 'directory', isSameEntry: async (x) => x === h, getDirectoryHandle: async () => { throw new Error('no'); }, entries: async function* () { } }; return h; }, a = disk('\\'), b = disk('\\'), c = disk('VEGA');
    const put = DB.put; DB.put = async (s, k, v) => (k === '__usbHandle' ? null : put(s, k, v)); for (const h of [a, b, c]) await U.take(h);
    const one = U.devs.map((d) => d.name), pl = P.list[0] && P.list[0].dev; const ren = U.retitle('Chiavetta 2', 'Kingston D'), no = U.retitle('Chiavetta 1', 'VEGA'), two = U.devs.map((d) => d.name); U.detach('Kingston D', true); await U.open(b); return { one, pl, ren, no, two, back: U.devs.map((d) => d.name), inf: !!document.querySelector('#usbFuse') };
  });
  assert.deepEqual(nav.one, ['Chiavetta 1', 'Chiavetta 2', 'VEGA']); assert.equal(nav.pl, 'Chiavetta 1', 'le playlist salvate sotto "\\" la seguono'); assert.deepEqual([nav.ren, nav.no], [true, false]); assert.deepEqual(nav.two, ['Chiavetta 1', 'Kingston D', 'VEGA']); assert(nav.back.includes('Kingston D'), 'il nome dato resta'); assert(nav.inf, 'c\'è il tasto ∞'); 
  await p.dblclick('#usbTree [data-lv="usb:Chiavetta 1"] .nm'); await p.fill('.usbrow .plrename', 'Serata'); await p.keyboard.press('Enter'); assert.equal(await p.locator('#usbTree [data-lv="usb:Serata"]').count(), 1); ok('nomi delle chiavette nel browser');
  assert.deepEqual(errs, []); await b.close(); console.log('ok   tutto');
})().catch(e => { console.error(e); process.exit(1); });
