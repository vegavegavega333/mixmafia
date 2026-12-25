// Navigatore: cartelle dentro cartelle da Engine, rekordbox, Serato e cartelle vere; ordine; vecchi dati; ordine per compatibilità.
// Uso: node build.js && node test/tree.js   (con playwright)
const { chromium } = require('playwright-core'), path = require('path'), fs = require('fs'), assert = require('assert'), { execFileSync } = require('child_process');
const U = '/tmp/tree/MIXKEY'; execFileSync('python3', [path.join(__dirname, 'mktree.py'), U]);
const R = (rel) => path.join(U, String(rel || ''));
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] }), cx = await b.newContext({ viewport: { width: 1440, height: 900 } }), p = await cx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') console.log('C', m.text()); });
  await p.exposeFunction('__ul', (r, rel) => fs.readdirSync(R(rel), { withFileTypes: true }).map(d => { const st = fs.statSync(path.join(R(rel), d.name)); return d.isDirectory() ? { name: d.name, dir: true } : { name: d.name, dir: false, size: st.size, mtime: st.mtimeMs }; }));
  await p.exposeFunction('__us', (r, rel) => { const st = fs.statSync(R(rel)); return { size: st.size, mtime: st.mtimeMs }; });
  await p.exposeFunction('__ur', (r, rel, s, e) => { const f = fs.readFileSync(R(rel)); return (s == null ? f : f.subarray(s, e)).toString('base64'); });
  await p.addInitScript(() => { const d = (x) => Uint8Array.from(atob(x), c => c.charCodeAt(0)); window.mmUsb = { drives: async () => [], list: (r, x) => __ul(r, x), stat: (r, x) => __us(r, x), read: async (r, x, s, e) => d(await __ur(r, x, s, e)), onChange: (cb) => { window.__usbCb = cb; } }; });
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj && window.__usbCb);
  // dati di una versione vecchia: cartella scritta nel nome, presa da un file m.db importato a mano
  await p.evaluate(() => { const P = __dj.Playlists; P.list = [{ id: 1, name: 'Serate / Alfa', keys: ['rb-missing|a.wav'], src: 'engine' }, { id: 2, name: 'Mia / con barra', keys: [], src: '' }]; P.seq = 3; P.migrate(); });
  assert.deepEqual(await p.evaluate(() => __dj.Playlists.trail(__dj.Playlists.byId(1)).map(x => x.name)), ['Serate', 'Alfa']);
  assert.equal(await p.evaluate(() => __dj.Playlists.byId(2).name), 'Mia / con barra');
  const plug = async (on) => { await p.evaluate((on) => __usbCb(on ? [{ root: 'X', name: 'MIXKEY' }] : []), on); if (on) await p.waitForFunction(() => __dj.Usb.dev && !__dj.Usb.busy); };
  await plug(true);
  const tree = (g) => p.evaluate((g) => { const P = __dj.Playlists, w = (n) => { const k = P.kids(n).map(w), own = (n.keys || []).map(x => { const t = __dj.lib.tracks.find(t => t.key === x); return t ? t.dirs[0] + '/' + t.name : '?' + x; }); return [n.name, own.join(','), ...(k.length ? [k] : [])]; }; return P.roots(g).map(w); }, g);
  const M = 'Musica/';
  assert.deepEqual(await tree('engine|MIXKEY'), [['Trap / Drill', M + 'Reggaeton/a.wav'], ['Warmup', M + 'Trap/a.wav,' + M + 'Reggaeton/a.wav'], ['Serate', '', [['Zeta', M + 'Trap/ITA/b.wav'], ['Estate / Beta', M + 'Trap/ITA/b.wav', [['Notte', M + 'Reggaeton/c.wav']]], ['Alfa', M + 'Reggaeton/c.wav,' + M + 'Trap/a.wav']]]]);
  assert.deepEqual(await tree('rekordbox|MIXKEY'), [['Prima', M + 'Trap/a.wav'], ['Club', '', [['2026', '', [['Dicembre', M + 'Reggaeton/a.wav,' + M + 'Trap/a.wav']]]]]]);
  assert.deepEqual(await tree('serato|MIXKEY'), [['Trap', M + 'Trap/a.wav', [['Ita', '', [['Nuove', M + 'Trap/ITA/b.wav']]]]]]);
  assert.deepEqual(await tree('engine|'), [], 'le playlist vecchie senza chiavetta non restano doppie');
  assert.equal(await p.evaluate(() => __dj.Playlists.byId(1).name), 'Alfa', 'stesso id dopo il passaggio alla chiavetta');
  console.log('ok struttura');
  // interfaccia: apro Serate > Alfa con i clic
  const row = (t) => p.locator('#sideNav .tn:visible', { has: p.locator(`.tnm:text-is("${t}")`) });
  await row('Serate').click(); await row('Estate / Beta').locator('[data-tw]').click(); await row('Notte').waitFor();
  await p.screenshot({ path: path.join(__dirname, 'tree1.png') });
  assert.equal(await p.locator('#libBody tr').count(), 3);
  await p.click('[data-pla=subs]'); await p.locator('.am-menu button', { hasText: 'Alfa' }).click();
  const names = () => p.$$eval('#libBody tr', r => r.map(x => x.children[0].textContent + x.children[1].title));
  assert.deepEqual(await names(), ['1c.wav', '2a.wav']);
  assert.equal(await p.locator('[data-pla=del],[data-act=up]').count(), 0, 'chiavetta in sola lettura');
  // cartelle vere: il brano fuori dalle playlist si analizza solo aprendo la cartella
  const lazy = () => p.evaluate(() => __dj.lib.tracks.find(t => t.name === 'solo cartella.wav').lazy);
  assert.equal(await lazy(), true); await row('Cartelle').click(); await row('Fuori').click(); await p.waitForFunction(() => __dj.lib.tracks.every(t => t.a), null, { timeout: 60000 });
  await row('Musica').click(); assert.equal(await p.locator('#libBody tr').count(), 4); await row('Musica').click(); assert.equal(await row('Reggaeton').count(), 0, 'secondo clic chiude');
  console.log('ok interfaccia');
  // compatibilità: la lista si vede prima, e l'Automix parte proprio in quell'ordine
  await p.click('[data-pla=compat]'); const want = (await names()).map(x => x.slice(1));
  await p.screenshot({ path: path.join(__dirname, 'tree2.png') });
  await p.click('[data-pla=play]'); await p.waitForFunction(() => __dj.Automix.on);
  assert.deepEqual((await p.evaluate(() => [__dj.decks.A.track, __dj.decks.B.track, ...__dj.Automix.queue].map(t => t.name))).slice(0, want.length), want); // dopo, il percorso continua da solo
  await p.evaluate(() => { __dj.Automix.stop(); __dj.decks.A.stop(); __dj.decks.B.stop(); }); console.log('ok compatibilità', want.join(' > '));
  // mie cartelle: creo, sposto, copio, elimino
  await p.evaluate(() => document.querySelector('#fdNew').click()); await p.keyboard.type('Capodanno'); await p.keyboard.press('Enter'); await p.evaluate(() => document.querySelector('#plNew').click()); await p.keyboard.type('Apertura'); await p.keyboard.press('Enter');
  const P = (f) => p.evaluate(f); assert.deepEqual(await P(() => __dj.Playlists.trail(__dj.Playlists.atView(__dj.lib.view)).map(x => x.name)), ['Capodanno', 'Apertura']);
  await row('Mia / con barra').dragTo(row('Capodanno')); assert.equal((await tree('')).find(x => x[0] === 'Capodanno')[2].length, 2);
  assert.equal(await P(() => { const L = __dj.Playlists, a = L.folders.find(f => f.name === 'Capodanno'), z = L.createFolder('Sotto', a.id); L.moveTo(a, z); return a.parent; }), null, 'una cartella non entra in se stessa');
  await P(() => { const L = __dj.Playlists; L.copyToOwn(L.folders.find(f => f.name === 'Serate')); }); assert.deepEqual((await tree('')).find(x => x[0] === 'Serate')[2].map(x => x[0]), ['Zeta', 'Estate / Beta', 'Alfa']);
  await P(() => { const L = __dj.Playlists; L.remove(L.folders.find(f => f.name === 'Capodanno')); }); assert((await tree('')).some(x => x[0] === 'Apertura'), 'le playlist dentro restano');
  // seconda lettura: nessun doppione; scollegata: resta in grigio; dopo il riavvio c'è ancora tutto
  const before = await P(() => __dj.Playlists.nodes().map(n => n.id).sort().join()); await plug(false); assert.equal(await p.locator('.tgr.off').count(), 1); await plug(true);
  assert.equal(await P(() => __dj.Playlists.nodes().map(n => n.id).sort().join()), before); await p.waitForTimeout(300);
  await p.reload(); await p.waitForFunction(() => window.__dj && __dj.Playlists.list.length); assert.equal(await P(() => __dj.Playlists.nodes().map(n => n.id).sort().join()), before);
  assert.deepEqual(errs, []); console.log('ok tutto'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
