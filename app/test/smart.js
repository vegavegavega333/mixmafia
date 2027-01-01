// Playlist intelligenti: genere letto dai file, regole, finestra, aggiornamento da sola, riapertura dell'app.
// Uso: node build.js && node test/smart.js   (con playwright e ffmpeg). SHOT=cartella salva le schermate.
const { chromium } = require('playwright'), path = require('path'), assert = require('assert'), fs = require('fs'), { execFileSync } = require('child_process');
const D = '/tmp/smart_t', SHOT = process.env.SHOT; fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D, { recursive: true });
const F = [['a.mp3', 'Reggaeton', 96], ['b.flac', 'House', 124], ['c.m4a', 'hip hop', 140], ['d.wav', 'Hip-Hop; Trap', 142], ['e.wav', '', 126]];
for (const [f, g, bpm] of F) execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `aevalsrc='0.7*sin(2*PI*60*t)*exp(-14*mod(t,60/${bpm}))+0.1*sin(2*PI*2000*t)*exp(-60*mod(t,30/${bpm}))':s=44100:d=24`, ...(g && f !== 'd.wav' ? ['-metadata', 'genre=' + g] : []), ...(/m4a/.test(f) ? ['-c:a', 'aac'] : []), path.join(D, f)]);
// tag ID3 in fondo al WAV, come li scrivono rekordbox e Mp3tag (ffmpeg non lo fa)
{ const f = path.join(D, 'd.wav'), w = fs.readFileSync(f), v = Buffer.from('\0' + 'Hip-Hop; Trap', 'latin1'), u = (n) => { const x = Buffer.alloc(4); x.writeUInt32BE(n); return x; }, fr = Buffer.concat([Buffer.from('TCON'), u(v.length), Buffer.alloc(2), v]), tag = Buffer.concat([Buffer.from([73, 68, 51, 3, 0, 0, 0, 0, 0, fr.length + 10]), fr, Buffer.alloc(10)]), l = Buffer.alloc(4); l.writeUInt32LE(tag.length); const o = Buffer.concat([w, Buffer.from('id3 '), l, tag]); o.writeUInt32LE(o.length - 8, 4); fs.writeFileSync(f, o); }
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1 }), errs = [];
  const boot = async () => { const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message)); await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj); return p; };
  let p = await boot(); const ok = (s) => console.log('ok', s), shot = async (n) => { if (SHOT) { await p.waitForTimeout(900); await p.screenshot({ path: path.join(SHOT, n + '.png') }); } };
  const nuova = async () => { await p.click('#plHead [aria-label="Nuova playlist"]'); await p.getByText('Playlist intelligente', { exact: true }).click(); await p.waitForSelector('.sm'); };
  // libreria vuota: la finestra si apre lo stesso
  await nuova(); assert(await p.locator('.sm .primary').isDisabled()); assert.match(await p.innerText('.sm-gen'), /Aggiungi dei brani/); await p.keyboard.press('Escape'); await p.waitForFunction(() => !document.querySelector('.sm'));
  await p.setInputFiles('#fileInput', F.map(([f]) => path.join(D, f))); await p.waitForFunction(() => __dj.lib.tracks.length === 5 && __dj.lib.tracks.every(t => t.a), null, { timeout: 40000 });
  const g = await p.evaluate(() => Object.fromEntries(__dj.lib.tracks.map(t => [t.name, t.genre || ''])));
  assert.deepEqual(g, { 'a.mp3': 'Reggaeton', 'b.flac': 'House', 'c.m4a': 'hip hop', 'd.wav': 'Hip-Hop; Trap', 'e.wav': '' }); ok('genere da MP3, FLAC, M4A e WAV');
  assert.deepEqual(await p.evaluate(() => ['(17)', '18', '(4)Disco', 'House / Techno', 'Other', 'Drum & Bass'].map(x => __dj.Smart.clean(x))), ['Rock', 'Techno', 'Disco', 'House; Techno', '', 'Drum & Bass']);
  // backup: le regole tornano uguali, quelle rovinate si raddrizzano
  assert.deepEqual(await p.evaluate(async () => {
    const { Playlists: P, Backup: B } = __dj, s = { genres: ['Hip-Hop', 'R&B'], bpm: [90, null], rest: -1, fresh: 30 }, q = P.create('Prova', []); q.smart = s; await P.save();
    const c = await B.check(await B.make()), back = c.meta.get('__playlists').list.find((x) => x.name === 'Prova').smart; P.list.splice(P.list.indexOf(q), 1); await P.save(); P.renderSide();
    return [back, B.okMeta('__playlists', { list: [{ id: 1, name: 'x', smart: { genres: 'no', bpm: ['1', 100], rest: 5 } }] }).list[0].smart];
  }), [{ genres: ['Hip-Hop', 'R&B'], bpm: [90, null], rest: -1, fresh: 30 }, { genres: [], bpm: [null, 100], rest: 0, fresh: 0 }]); ok('backup e ripristino delle regole');
  // regole
  const q = (r) => p.evaluate(r => { const S = __dj.Smart, x = { genres: [], bpm: [null, null], rest: 0, fresh: 0, ...r }; return S.match(x).map(t => t.name[0]).sort().join(''); }, r);
  assert.equal(await q({ genres: ['Hip-Hop'] }), 'cd'); assert.equal(await q({ genres: ['house', 'trap'] }), 'bde', 'e.wav non ha il genere scritto: vale quello stimato, come nella colonna Genere'); assert.equal(await q({ bpm: [120, 130] }), 'be'); assert.equal(await q({ bpm: [130, null] }), 'cd'); assert.equal(await q({ bpm: [null, 100] }), 'a'); assert.equal(await q({ genres: ['House'], bpm: [130, null] }), '');
  await p.evaluate(() => { const T = __dj.lib.tracks, n = Date.now(), k = (c) => T.find(t => t.name[0] === c).key; __dj.SetHistory.data = [{ id: 'x', start: n - 40 * 864e5, end: n - 40 * 864e5, rec: [], items: [{ at: n - 40 * 864e5, key: k('a') }] }, { id: 'y', start: n - 864e5 * 4, end: n - 864e5 * 4, rec: [], items: [{ at: n - 864e5 * 4, key: k('b') }] }]; T.find(t => t.name[0] === 'c').added = n - 60 * 864e5; });
  assert.equal(await q({ rest: 7 }), 'acde'); assert.equal(await q({ rest: 90 }), 'cde'); assert.equal(await q({ rest: -1 }), 'cde'); assert.equal(await q({ fresh: 30 }), 'abde'); ok('regole');
  // finestra: scelta con i clic, conteggio dal vivo, tasti che non toccano i deck
  await p.evaluate(() => __dj.decks.A.load(__dj.lib.tracks[0], { force: true }));
  await nuova(); assert.match(await p.innerText('.sm-n'), /Scegli almeno una regola/);
  assert.deepEqual(await p.$$eval('.sm-g', e => e.map(x => x.innerText.replace(/\s+/g, ' '))).then(x => x.length), 5); // con Trap americana, stimata
  await p.click('.sm-g[data-g=hiphop]'); await p.waitForFunction(() => /^2 brani/.test(document.querySelector('.sm-n').innerText)); assert.match(await p.getAttribute('.sm-name', 'placeholder'), /hip.hop/i);
  await p.locator('.sm-rng input').nth(0).focus(); for (let i = 0; i < 48; i++) await p.keyboard.press('ArrowRight'); assert.match(await p.innerText('.sm-n'), /^1 brano/); assert.match(await p.innerText('.sm-v'), /^da 14/);
  await p.focus('.sm-g[data-g=house]'); await p.keyboard.press('Space'); assert.equal(await p.evaluate(() => __dj.decks.A.playing), false, 'lo spazio non fa partire il deck'); await p.click('.sm-g[data-g=house]');
  // clic sul grafico: si muove il cursore più vicino
  const box = await p.locator('.sm-hist').boundingBox(); await p.mouse.click(box.x + 2, box.y + 30); assert.equal(await p.innerText('.sm-v'), 'Tutti');
  await p.click('.sm-row [data-v="-1"]'); assert.match(await p.innerText('.sm-n'), /^2 brani/); await p.click('.sm footer .primary'); await p.waitForFunction(() => !document.querySelector('.sm'));
  const st = () => p.evaluate(() => { const P = __dj.Playlists, x = P.list.find(y => y.smart); return { name: x.name, view: __dj.lib.view === 'pl:' + x.id, rows: [...document.querySelectorAll('#libBody tr.trk')].map(r => r.children[1].title[0]).sort().join(''), side: document.querySelector(`#plList [data-node="${x.id}"] .cnt`).textContent, ed: P.editable(x), keys: x.keys.length }; });
  let s = await st(); assert(/^hip.hop$/i.test(s.name), s.name); assert.deepEqual({ ...s, name: 0 }, { name: 0, view: true, rows: 'cd', side: '2', ed: false, keys: 0 }); ok('finestra e playlist creata');
  // non si riempie a mano; una playlist normale sì
  await p.evaluate(() => { const P = __dj.Playlists; P.addTrack(P.list.find(y => y.smart), __dj.lib.tracks[0]); }); assert.equal((await st()).rows, 'cd'); assert.match(await p.innerText('.toast'), /si riempie da sola/);
  // si aggiorna da sola quando un brano va in onda
  await p.evaluate(() => { const S = __dj.SetHistory, t = __dj.lib.tracks.find(t => t.name[0] === 'c'); S.log({ track: t, id: 'A' }, Date.now()); }); await p.waitForFunction(() => document.querySelectorAll('#libBody tr.trk').length === 1, null, { timeout: 4000 }); s = await st(); assert.equal(s.rows + s.side, 'd1'); ok('si aggiorna da sola');
  // cambio regole: nome automatico che segue, annulla che non tocca niente
  await p.click('#plBar [data-pla=rules]'); assert.equal(await p.inputValue('.sm-name'), ''); await p.click('.sm-g[data-g=house]'); await p.keyboard.press('Escape'); assert.equal((await st()).rows, 'd');
  await p.click('#plBar [data-pla=rules]'); await p.click('[data-k=rest] [data-v="0"]'); await p.fill('.sm-name', 'Le <b>mie'); await p.keyboard.press('Enter'); s = await st(); assert.equal(s.name, 'Le <b>mie'); assert.equal(s.rows, 'cd');
  await p.click('#plBar [data-pla=copy]'); assert.deepEqual(await p.evaluate(() => { const x = __dj.Playlists.atView(__dj.lib.view); return [x.name, x.keys.length, !!x.smart]; }), ['Le <b>mie (copia)', 2, false]); ok('modifica e copia fissa');
  // cartella che la contiene
  assert.equal(await p.evaluate(() => { const P = __dj.Playlists, f = P.createFolder('Serate'); P.moveTo(P.list.find(y => y.smart), f); return P.keysOf(f).length; }), 2);
  // chiudo e riapro: regole, generi e date restano
  await p.waitForTimeout(300); await p.close(); p = await boot(); await p.waitForFunction(() => __dj.lib.tracks.length === 5 && __dj.lib.tracks.every(t => t.a), null, { timeout: 60000 });
  await p.waitForFunction(() => { const P = __dj.Playlists, x = P.list.find(y => y.smart); return x && P.tracks(x).length === 2; }, null, { timeout: 5000 }); assert(await p.evaluate(() => __dj.lib.tracks.every(t => t.added > 1e12))); ok('riapertura');
  // libreria grande: niente blocchi mentre si muovono i cursori, e schermate
  await p.evaluate(() => {
    const L = __dj.lib, big = !window.SMALL, G = [['Reggaeton', 88, 104], ['Trap', 132, 150], ['House', 120, 128], ['Tech House', 124, 130], ['Techno', 130, 142], ['Hip-Hop', 82, 100], ['Dembow', 110, 124], ['Afro House', 118, 124], ['Dancehall', 92, 108], ['Latin', 94, 106], ['Drill', 138, 146], ['Pop', 96, 128], ['Baile Funk', 128, 136], ['R&B', 80, 98], ['Moombahton', 106, 112], ['', 90, 140]];
    const W1 = ['Notte', 'Zona', 'Fumo', 'Bajo', 'Otra', 'Late', 'Glass', 'Sette', 'Calle', 'Vetro'], W2 = ['piena', 'nord', 'e neon', 'cero', 'vuelta', 'checkout', 'room', 'ore', 'sola', 'rotto'], A = ['Kaido', 'Reva', 'La Mira', 'Nando Rey', 'Mono Drive', 'Ilse Vann', 'Sette'];
    const P = [['#10131c', '#3fa2ff', '#dfe9ff'], ['#1b0d08', '#ff7a3d', '#ffe3cf'], ['#120a1e', '#a78bfa', '#f1eaff'], ['#07170f', '#3ddc97', '#dffbee'], ['#17140a', '#ffc94d', '#fff3d0'], ['#e9e4da', '#1a1a1a', '#ff2d4d'], ['#d9d9de', '#2440ff', '#0b0b0f']];
    const cov = [...Array(35)].map((_, s) => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), k = P[s % 7]; g.fillStyle = k[0]; g.fillRect(0, 0, 128, 128); g.fillStyle = k[1]; if (s % 5 < 2) { g.beginPath(); g.arc(64, 64 + s, 44, 0, 7); g.fill(); g.fillStyle = k[2]; g.beginPath(); g.arc(50, 50, 12 + s % 9, 0, 7); g.fill(); } else for (let i = 0; i < 9; i++) { g.fillStyle = i % 3 ? k[1] : k[2]; const h = 20 + (i * s * 37) % 90; g.fillRect(8 + i * 13, 64 - h / 2, 7, h); } return c.toDataURL('image/jpeg', .8); });
    let r = 7; const R = () => (r = r * 16807 % 2147483647) / 2147483647, base = L.tracks[0]; let id = 1e4;
    for (let i = 0; i < 2000; i++) { const g = G[Math.floor(R() * R() * G.length)], bpm = g[1] + (g[2] - g[1]) * (R() + R()) / 2; L.tracks.push({ id: id++, key: 'k' + i, file: base.file, name: 'x' + i, title: W1[i % 10] + ' ' + W2[Math.floor(R() * 10)], artist: A[i % 7], genre: g[0], added: Date.now() - R() * 200 * 864e5, status: 'pronto', bpmMult: 1, hot: null, usb: null, dirs: [], cover: cov[Math.floor(R() * 35)], a: { ...base.a, bpm, energy: 3 + i % 7, key: { camelotNum: 1 + i * 5 % 12, camelotLetter: 'AB'[i % 2], name: 'x', camelot: '1A' }, _genre: null, _drop: null } }); }
    __dj.setLibView('all'); window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __lt.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });
  });
  await p.waitForTimeout(1500); await nuova(); await shot('1-vuota'); assert(await p.locator('.sm-g.more').count());
  await p.evaluate(() => { __lt.length = 0; }); await p.click('.sm-g[data-g=reggaeton]'); await p.click('.sm-g[data-g=dancehall]').catch(() => { });
  const h = await p.locator('.sm-hist').boundingBox(); await p.mouse.move(h.x + 4, h.y + 30); await p.mouse.down(); await p.mouse.move(h.x + h.width * .2, h.y + 30, { steps: 25 }); await p.mouse.up(); await p.mouse.move(h.x + h.width - 4, h.y + 30); await p.mouse.down(); await p.mouse.move(h.x + h.width * .33, h.y + 30, { steps: 25 }); await p.mouse.up();
  await p.click('[data-k=rest] [data-v="30"]'); await p.waitForTimeout(500); const lt = Math.max(0, ...await p.evaluate(() => __lt)); console.log('2000 brani, blocco più lungo', lt, 'ms'); assert(lt < 120); await shot('2-regole');
  await p.click('.sm-g.more'); await shot('2b-tutti-i-generi');
  await p.click('.sm footer .primary'); await shot('3-creata');
  // finestra bassa e telefono: tutto dentro lo schermo
  for (const [vw, vh] of [[1366, 600], [1100, 700], [390, 780]]) { await p.setViewportSize({ width: vw, height: vh }); await p.evaluate(() => __dj.Smart.open(__dj.Playlists.atView(__dj.lib.view))); await p.waitForTimeout(500); const r = await p.evaluate(() => { const q = document.querySelector('.sm').getBoundingClientRect(), f = document.querySelector('.sm .primary').getBoundingClientRect(), o = [...document.querySelectorAll('.sm *')].filter(e => { const c = getComputedStyle(e); return e.scrollWidth > e.clientWidth + 1 && e.clientWidth && c.overflowX !== 'visible' && !e.matches('small,input'); }).map(e => e.className); return { in: q.left >= 0 && q.right <= innerWidth && q.top >= 0 && q.bottom <= innerHeight && f.bottom <= q.bottom, o }; }); await shot(`4-${vw}x${vh}`); assert(r.in && !r.o.length, vw + ' ' + JSON.stringify(r)); await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
  assert.deepEqual(errs, []); console.log('ok tutto'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
