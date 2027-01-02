// Due chiavette insieme: ognuna con le sue playlist, separate o unite (∞) per Tutti i brani, ricerca, Automix e abbinamenti.
// Uso: node build.js && node test/usb_due.js   (con playwright; CHROME=percorso di Chrome)
const { chromium } = require('playwright-core'), path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert'), { execFileSync } = require('child_process');
const D = path.join(os.tmpdir(), 'mm-due').replace(/\\/g, '/'), py = process.platform === 'win32' ? 'python' : 'python3', MK = path.join(__dirname, 'mktree.py');
for (const n of ['UNO', 'DUE']) execFileSync(py, [MK, D + '/' + n]);
// la seconda ha gli stessi nomi di file (brani diversi), un brano solo suo e una copia identica di uno della prima
execFileSync(py, ['-c', `
import wave,struct,math,shutil,sys
D=sys.argv[1]
def wav(p,hz,secs):
    sr=11025
    with wave.open(p,'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(b''.join(struct.pack('<h',int(20000*math.exp(-((i%int(sr*60/hz))/sr)*18)*math.sin(i*.05))) for i in range(sr*secs)))
wav(D+'/DUE/Musica/Trap/a.wav',138,14); wav(D+'/DUE/Musica/Trap/ITA/b.wav',139,15); wav(D+'/DUE/Musica/Reggaeton/a.wav',97,16); wav(D+'/DUE/Fuori/solo due.wav',126,12)
shutil.copy2(D+'/UNO/Musica/Reggaeton/c.wav',D+'/DUE/Musica/Reggaeton/c.wav'); shutil.copy2(D+'/UNO/Fuori/solo cartella.wav',D+'/DUE/Fuori/solo cartella.wav')
# copiato in un altro momento: su una chiavetta la data del file cambia quasi sempre, il brano è lo stesso
import os; s=os.stat(D+'/DUE/Musica/Reggaeton/c.wav'); os.utime(D+'/DUE/Musica/Reggaeton/c.wav',(s.st_atime,s.st_mtime+2))
`, D]);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] }), p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') console.log('C', m.text()); });
  const R = (r, rel) => path.join(D, r, String(rel || ''));
  await p.exposeFunction('__ul', (r, rel) => fs.readdirSync(R(r, rel), { withFileTypes: true }).map(d => { const st = fs.statSync(path.join(R(r, rel), d.name)); return d.isDirectory() ? { name: d.name, dir: true } : { name: d.name, dir: false, size: st.size, mtime: st.mtimeMs }; }));
  await p.exposeFunction('__us', (r, rel) => { const st = fs.statSync(R(r, rel)); return { size: st.size, mtime: st.mtimeMs }; });
  await p.exposeFunction('__ur', (r, rel, s, e) => { const f = fs.readFileSync(R(r, rel)); return (s == null ? f : f.subarray(s, e)).toString('base64'); });
  await p.addInitScript(() => { const d = (x) => Uint8Array.from(atob(x), c => c.charCodeAt(0)); window.mmUsb = { drives: async () => [], list: (r, x) => __ul(r, x), stat: (r, x) => __us(r, x), read: async (r, x, s, e) => d(await __ur(r, x, s, e)), onChange: (cb) => { window.__usbCb = cb; } }; });
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj && window.__usbCb);
  const E = (f, a) => p.evaluate(f, a), U = { root: 'UNO', name: 'DENON', letter: 'D' }, V = { root: 'DUE', name: 'DENON', letter: 'E' };
  const plug = async (...l) => { await E((l) => { __usbCb(l); }, l); await p.waitForFunction(() => !__dj.Usb.busy, null, { timeout: 60000 }); await p.waitForFunction(() => __dj.lib.tracks.every(t => t.a || t.lazy), null, { timeout: 60000 }); };
  const where = () => E(() => __dj.lib.tracks.map(t => t.name + ':' + (t.srcs || []).map(s => s.dev).join('+')).sort());
  const shown = () => p.$$eval("#libBody tr.trk", r => r.map(x => +x.dataset.id).map(i => __dj.lib.tracks.find(t => t.id === i)).map(t => t.name + ':' + t.srcs.map(s => s.dev).join('+')).sort());
  const ONE = ['a.wav:DENON', 'a.wav:DENON', 'b.wav:DENON'], TWO = ['a.wav:DENON E', 'a.wav:DENON E', 'b.wav:DENON E', 'solo due.wav:DENON E'], BOTH = ['c.wav:DENON+DENON E', 'solo cartella.wav:DENON+DENON E'], ALL = [...ONE, ...TWO, ...BOTH].sort();
  // playlist salvate quando la chiavetta si chiamava come la lettera
  await E(() => { const P = __dj.Playlists; P.list = [{ id: 1, name: 'Warmup', keys: [], src: 'engine', dev: 'D', parent: null, ord: 1 }]; P.seq = 2; P.migrate && P.migrate(); });
  await plug(U, V); assert.deepEqual(await where(), ALL); assert.equal(await E(() => __dj.Playlists.byId(1).dev), 'DENON', 'dalla lettera al nome');
  assert.equal(await p.locator('#usbTree .usbrow').count(), 2);
  // le playlist stanno già aperte sotto il nome della loro chiavetta, senza passare da "Engine DJ"; i file in una sezione sola
  const sotto = (n) => p.$$eval('#usbTree .stick', (L, n) => { const x = L.find(e => e.querySelector('.nm').textContent === n); return [...x.querySelectorAll('.stin .tnm')].map(e => e.textContent); }, n);
  for (const n of ['DENON', 'DENON E']) { const L = await sotto(n); assert(L.includes('Warmup') && !L.includes('Engine DJ') && !L.includes('Cartelle'), n + ': ' + L); }
  assert.deepEqual(await p.$$eval('#dirTree .tg .tnm', r => r.map(e => e.textContent)), ['DENON', 'DENON E']); assert.equal(await p.locator('#usbTree .stnote').count(), 0);
  await E(() => { const P = __dj.Playlists; __dj.setLibView('pl:' + P.list.find(x => x.dev === 'DENON E' && x.name === 'Warmup').id); }); assert.equal(await p.textContent('#plBar .ondev'), 'DENON E'); await E(() => { __dj.setLibView('all'); __dj.Usb.use('DENON'); });
  // ogni playlist trova i brani della sua chiavetta, anche con file dallo stesso nome
  const pls = (dev) => E((dev) => __dj.Playlists.list.filter(x => x.dev === dev).map(x => [x.src, x.name, __dj.Playlists.tracks(x).every(t => t.srcs.some(s => s.dev === dev)) && x.keys.every(k => !k.startsWith('rb-missing'))]), dev);
  const a = await pls('DENON'), z = await pls('DENON E'); assert(a.length > 6); assert.deepEqual(a.map(x => x[1]).sort(), z.map(x => x[1]).sort()); assert([...a, ...z].every(x => x[2]), JSON.stringify([a, z]));
  // una mia playlist salvata con la copia di un'altra data trova il brano, e i cue restano salvati per tutte e due le copie
  assert.deepEqual(await E(async () => { const P = __dj.Playlists, t = __dj.lib.tracks.find(t => t.name === 'c.wav'), K = t.srcs.map(s => s.key), p = P.create('Mia', [K.find(k => k !== t.key)]); return [new Set(K).size, P.tracks(p)[0] === t, P.missing(p), P.has(p, t)]; }), [2, true, 0, true]);
  console.log('ok due alberi');
  // separate: vale la chiavetta su cui si sta
  const row = (n) => p.locator(`#usbTree [data-lv="usb:${n}"]`), all = () => p.click('[data-lv=all]');
  await all(); assert.deepEqual(await shown(), [...ONE, ...BOTH].sort()); assert.equal(await p.locator('.plbar .only').textContent(), 'DENON');
  await row('DENON E').click(); assert.deepEqual(await shown(), [...TWO, ...BOTH].sort()); await all(); assert.deepEqual(await shown(), [...TWO, ...BOTH].sort());
  await p.fill('#search', 'a'); assert(!(await shown()).some(x => x === 'a.wav:DENON')); await p.fill('#search', '');
  await p.screenshot({ path: D + '/separate.png' });

  // unite: una libreria sola, anche dopo il riavvio
  await p.click('#usbFuse'); assert.deepEqual(await shown(), ALL, 'unite'); assert.equal(await p.locator('.plbar .only').count(), 0); assert.equal(await p.locator('#usbFuse').getAttribute('aria-pressed'), 'true');
  await p.fill('#search', 'b.wav'); assert.equal((await shown()).length, 2, 'la ricerca le trova in tutte e due'); await p.fill('#search', '');
  await p.waitForTimeout(700); await p.screenshot({ path: D + '/unite.png' });
  const seen = async () => { await E(() => __dj.Automix.start()); await p.waitForFunction(() => __dj.Automix.on && __dj.Automix.plan && __dj.Automix.queue.length > 1, null, { timeout: 30000 }); const r = await E(() => { const A = __dj.Automix, s = new Set([__dj.decks.A.track, __dj.decks.B.track, ...A.queue].filter(Boolean).map(t => t.srcs.length > 1 ? '' : t.usb)); s.delete(''); A.stop(); for (const d of [__dj.decks.A, __dj.decks.B]) d.eject(); return [...s].sort(); }); return r; };
  // brani tra cui l'Automix sceglie (quale esce è a caso, e di due copie della stessa canzone ne suona una)
  const pick = () => E(async () => [...new Set((await __dj.SetPath.drive(__dj.SetPath.free(new Set(), new Set()))).filter(t => t.srcs.length < 2).map(t => t.usb))].filter(Boolean).sort());
  assert.deepEqual(await pick(), ['DENON', 'DENON E'], 'Automix da tutte e due'); await seen();
  // separo a set fermo: l'Automix resta sulla chiavetta in uso
  await E(() => { __dj.Automix.clear(); __dj.Automix.played.clear(); __dj.lib.sel = null; }); await p.click('#usbFuse'); assert.deepEqual(await pick(), ['DENON E']); assert.deepEqual(await seen(), ['DENON E'], 'Automix solo da quella in uso');
  console.log('ok separate e unite');
  // ne tolgo una: i brani copiati su tutte e due si leggono dall'altra, le playlist restano in grigio
  await plug(V); assert.deepEqual(await where(), [...TWO, 'c.wav:DENON E', 'solo cartella.wav:DENON E'].sort()); assert.equal(await p.locator('.tgr.off').count(), 1);
  assert.equal(await E(async () => { const t = __dj.lib.tracks.find(t => t.name === 'c.wav'); return (await t.file.arrayBuffer()).byteLength === t.file.size; }), true);
  assert.equal(await p.locator('#usbFuse').count(), 0); assert.equal(await p.locator('#usbTree .usbrow').count(), 1);
  // tasto Scollega: resta fuori finché è inserita, torna togliendola e rimettendola
  await plug(U, V); await p.locator('[data-usboff="DENON"]').click(); await plug(U, V); assert.equal(await E(() => __dj.Usb.devs.length), 1); await plug(V); await plug(U, V); assert.equal(await E(() => __dj.Usb.devs.length), 2);
  // tolta mentre la si legge: non resta niente
  await plug(V); await E((l) => { __usbCb(l[0]); setTimeout(() => __usbCb(l[1]), 30); }, [[U, V], [V]]); await p.waitForTimeout(100); await p.waitForFunction(() => !__dj.Usb.busy); assert(!(await where()).some(x => /DENON(\+|$)/.test(x)), 'niente brani della chiavetta tolta');
  // chiavetta nella console in Computer Mode: i primi tentativi non rispondono, poi i brani si vedono prima del database, che è lento, e infine le playlist
  await plug(); await E(() => { const u = window.mmUsb, l = u.list, r = u.read; window.__no = 3; window.__db = 0; u.list = async (a, x) => { if (window.__no > 0) { window.__no--; throw new Error('non pronta'); } return l(a, x); }; u.read = async (a, x, s, e) => { if (/m\.db$/.test(x)) { if (!window.__db++) throw new Error('errore di lettura'); await new Promise(ok => setTimeout(ok, 1200)); } return r(a, x, s, e); }; });
  const X = { ...U, engine: true, pioneer: true, serato: true }; await E((l) => { __usbCb(l); }, [X]); await p.waitForFunction(() => __dj.Usb.count('DENON') === 5 && __dj.Usb.busy, null, { timeout: 15000 }); assert(await p.locator('#libBody tr.trk').count() >= 5, 'brani subito');
  await p.waitForFunction(() => !__dj.Usb.busy, null, { timeout: 30000 }); assert((await pls('DENON')).length > 6 && (await pls('DENON')).every(x => x[2]), 'playlist al secondo tentativo');
  // la console prepara il database un attimo dopo aver mostrato la chiavetta: quando compare si rilegge da sola
  await plug(); await E(() => { __dj.Playlists.list = []; __dj.Playlists.folders = []; }); await plug({ ...U, engine: false, pioneer: false, serato: false }); await plug(X); assert.equal(await E(() => __dj.Usb.devs.length), 1); assert((await pls('DENON')).length > 6, 'database arrivato dopo'); console.log('ok chiavetta nella console');
  // letta solo in parte: una cartella lenta, una che non risponde mai (i suoi brani del database si trovano lo stesso), i brani copiati da Engine in "Engine Library/Music"
  await plug(); fs.mkdirSync(D + '/UNO/Engine Library/Music/Tizio', { recursive: true }); fs.copyFileSync(D + '/UNO/Fuori/solo cartella.wav', D + '/UNO/Engine Library/Music/Tizio/copiato.wav');
  const part = await E(async () => { const u = window.mmUsb, l = u.list; let n = 0; u.list = async (a, x) => { if (/Reggaeton$/.test(x)) throw new Error('mai'); if (/Fuori$/.test(x) && n++ < 2) throw new Error('lenta'); return l(a, x); }; const T = []; new MutationObserver(() => T.push(document.body.innerText.match(/letta solo in parte[^\n]*/))).observe(document.body, { childList: true, subtree: true, characterData: true }); window.__T = T; });
  await plug(X); const nm = await E(() => __dj.lib.tracks.filter(t => __dj.Usb.on(t, 'DENON')).map(t => t.name).sort());
  assert.deepEqual(nm, ['a.wav', 'a.wav', 'b.wav', 'c.wav', 'copiato.wav', 'solo cartella.wav'], 'tutti i brani'); assert(await E(() => __T.some(Boolean)), 'lo dice'); assert((await pls('DENON')).every(x => x[2]), 'playlist complete'); console.log('ok chiavetta letta a metà');
  // la seconda mostra le playlist mentre la prima sta ancora preparando i brani
  await plug(); await E(() => { const E = __dj.Usb; window.__ord = []; const t = E.turn; E.turn = function (fs) { if (fs.done) return; __ord.push('nomi'); return t.call(this, fs).then(() => { __ord.push('resto'); }); }; });
  await plug(U, V); assert.deepEqual(await E(() => __ord), ['nomi', 'nomi', 'resto', 'resto']); console.log('ok playlist di tutte prima del resto');
  // una chiavetta senza playlist o col database illeggibile lo dice sotto il suo nome, e si rilegge da lì
  const nota = () => p.textContent('#usbTree .stnote span'), DB = path.join(D, 'DUE/Engine Library/Database2/m.db'), sano = fs.readFileSync(DB), via = () => E(() => { __dj.Playlists.list = []; __dj.Playlists.folders = []; });
  await plug(); await via(); await E(() => { mmUsb.list = (r, x) => __ul(r, x); }); for (const d of ['PIONEER', '_Serato_']) fs.rmSync(path.join(D, 'DUE', d), { recursive: true, force: true });
  fs.writeFileSync(DB, 'rovinato'); await plug(V); assert.match(await nota(), /Playlist di Engine DJ non lette/);
  fs.writeFileSync(DB, sano); await p.click('[data-usbagain]'); await p.waitForFunction(() => !__dj.Usb.busy && __dj.Playlists.list.length, null, { timeout: 20000 }); assert.equal(await p.locator('.stnote').count(), 0);
  await plug(); await via(); fs.rmSync(path.join(D, 'DUE/Engine Library'), { recursive: true }); await plug(V); assert.match(await nota(), /Nessuna playlist/); console.log('ok chiavetta senza playlist');
  // nomi di Windows con la lettera: la chiavetta si riconosce dal numero di serie, non da lei
  const S = (root, letter, id, label = 'SanDisk') => ({ root, letter, id, label, name: `${label} (${letter}:)` }), devs = () => E(() => __dj.Usb.devs.map(d => d.name).sort()), sets = () => E(() => [...new Set(__dj.Playlists.nodes().map(n => n.dev))].sort()), ids = () => E(() => __dj.Playlists.nodes().map(n => n.dev + n.id).sort());
  await plug(); await via(); await E(() => { __dj.Usb.known = {}; __dj.Playlists.list = [{ id: 1, name: 'Warmup', keys: [], src: 'engine', dev: 'SanDisk', parent: null, ord: 1 }]; });
  await plug(S('UNO', 'D', 'AA')); assert.deepEqual([await devs(), await sets()], [['SanDisk (D:)'], ['SanDisk (D:)']], 'dal nome senza lettera');
  await E(() => __dj.Playlists.turn('usb:SanDisk (D:)', false)); await plug(); await plug({ ...S('UNO', 'F', 'AA') }); assert.deepEqual([await devs(), await sets()], [['SanDisk (F:)'], ['SanDisk (F:)']], 'lettera cambiata: niente doppioni'); assert.equal(await E(() => __dj.Playlists.isOpen('usb:SanDisk (F:)')), false, 'resta chiusa'); await E(() => __dj.Playlists.turn('usb:SanDisk (F:)', true));
  // un'altra con la stessa etichetta prende la sua lettera: le playlist non si mescolano, e quando torna la prima ritrova le sue
  await plug(); await plug(S('DUE', 'F', 'BB')); assert.deepEqual(await devs(), ['SanDisk (F:)']); assert((await sets()).includes('SanDisk (F:) 2')); await plug(S('DUE', 'F', 'BB'), S('UNO', 'D', 'AA')); assert.deepEqual(await devs(), ['SanDisk (D:)', 'SanDisk (F:)']); assert(!(await sets()).includes('SanDisk (F:) 2')); console.log('ok nome di Windows');
  // doppio clic: il nome del DJ vince, anche con un'altra lettera e dopo il riavvio; vuoto = torna quello di Windows
  const name = async (da, a) => { await p.locator(`#usbTree [data-lv="usb:${da}"] .nm`).dblclick(); await p.fill('#usbTree .plrename', a); await p.keyboard.press('Enter'); };
  await name('SanDisk (D:)', 'Serate'); assert.deepEqual(await devs(), ['SanDisk (F:)', 'Serate']); await name('SanDisk (F:)', 'Serate'); assert((await devs()).includes('SanDisk (F:)'), 'nome già usato');
  await plug(); await plug(S('UNO', 'G', 'AA')); assert.deepEqual(await devs(), ['Serate']); assert((await pls('Serate')).length > 6);
  assert.deepEqual(await E(() => JSON.parse(localStorage.getItem('mmUsbKnown'))['v:AA']), { n: 'Serate', own: 1 });
  // Windows dice il numero in ritardo
  await plug(); await plug({ ...S('UNO', 'H', ''), name: 'Unità USB (H:)', label: '' }); assert.deepEqual(await devs(), ['Unità USB (H:)']); await plug(S('UNO', 'H', 'AA')); assert.deepEqual(await devs(), ['Serate']); assert.deepEqual((await sets()).filter(x => !/F:/.test(x)), ['Serate']); { const L = (await pls('Serate')).map(x => x[0] + x[1]); assert.equal(new Set(L).size, L.length, 'niente doppioni'); }
  await name('Serate', ''); assert.deepEqual(await devs(), ['SanDisk (H:)']); assert.equal(await p.textContent('#libViewLabel'), 'SanDisk (H:)'); await p.screenshot({ path: D + '/nomi.png' }); console.log('ok nome del DJ');
  assert.deepEqual(errs, []); console.log('ok tutto'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
