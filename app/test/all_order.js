// "Tutti i brani" come una playlist: automatico, per compatibilità, per BPM; Automix nell'ordine scelto; niente blocchi con 2000 brani.
// Uso: node build.js && node test/all_order.js   (con playwright, da solo: misura i tempi)
const { chromium } = require('playwright'), path = require('path'), assert = require('assert'), fs = require('fs'), { execFileSync } = require('child_process');
const D = '/tmp/all_order', HZ = [100, 140, 124, 90, 150, 96]; fs.mkdirSync(D, { recursive: true });
execFileSync('python3', ['-c', `
import wave,struct,math
for n,hz in enumerate(${JSON.stringify(HZ)}):
    sr=11025
    with wave.open('${D}/v%d.wav'%n,'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(b''.join(struct.pack('<h',int(20000*math.exp(-((i%int(sr*60/hz))/sr)*18)*math.sin(i*.05))) for i in range(sr*40)))
`]);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1536, height: 800 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj);
  const seg = (a) => p.click(`#plBar [data-pla=${a}]`), on = () => p.$eval('#plBar .seg .on', e => e.dataset.pla), order = () => p.evaluate(() => { const P = __dj.Playlists; return P.shown(P.viewNode(__dj.lib.view)).map(t => t.name); });
  const set = () => p.evaluate(() => [__dj.decks.A.track, __dj.decks.B.track, ...__dj.Automix.queue].map(t => t.name)), stop = () => p.evaluate(() => { __dj.Automix.stop(); for (const d of [__dj.decks.A, __dj.decks.B]) d.stop(); __dj.Automix.queue = []; });
  assert(await p.locator('#plBar').isHidden(), 'libreria vuota: niente barra');
  await p.setInputFiles('#fileInput', fs.readdirSync(D).sort().map(f => path.join(D, f))); await p.waitForFunction(() => __dj.lib.tracks.length === 6 && __dj.lib.tracks.every(t => t.a), null, { timeout: 60000 });
  assert.equal(await on(), 'pl'); assert.equal(await p.locator('#plBar [data-pla=queue],#plBar [data-pla=copy],#plBar [data-pla=del]').count(), 0);
  assert.match(await p.$eval('#plBar', e => e.innerText), /Tutti i brani\s*6[\s\S]*Automatico/);
  // automatico: nessuna scaletta, sceglie da solo
  await seg('play'); await p.waitForFunction(() => __dj.Automix.on); assert.equal(await p.evaluate(() => __dj.SetPath.fixed()), 0); // in coda solo il percorso, niente scaletta del DJ
  // a set in corso: per BPM, il brano in onda resta e dopo viene la scala
  await seg('bpm'); const up = await order(); assert.deepEqual(up, ['v3', 'v5', 'v0', 'v2', 'v1', 'v4'].map(x => x + '.wav'));
  const cur = await p.evaluate(() => __dj.Automix.lead.track.name); await seg('play'); await p.waitForTimeout(1500);
  assert.equal(await p.evaluate(() => __dj.Automix.lead.track.name), cur, 'il brano in onda non cambia'); assert(await p.evaluate(() => __dj.Automix.on && __dj.Automix.lead.playing));
  const q = await p.evaluate(() => [__dj.Automix.lead.other.track, ...__dj.Automix.queue].map(t => t.name)), i = up.indexOf(cur), want = [...up.slice(i + 1), ...up.slice(0, i)]; assert.deepEqual(q.slice(-want.length + 1), want.slice(1));
  // di nuovo automatico: via la scaletta, resta quello messo a mano
  await p.evaluate(() => { const P = __dj.Automix; const t = { ...__dj.lib.tracks[0] }; __dj.__m = t; P.add(t); }); await seg('pl'); await seg('play'); await p.waitForTimeout(500);
  assert(await p.evaluate(() => __dj.Automix.queue.slice(0, __dj.SetPath.fixed()).every(t => t === __dj.__m) && __dj.SetPath.fixed() === 1 && __dj.Automix.on)); await stop();
  // da fermo parte dal primo; ordine per titolo compreso; si ricorda la scelta quando si torna
  await seg('bpm'); await seg('play'); await p.waitForFunction(() => __dj.Automix.on); assert.deepEqual(await set(), up); await stop();
  await seg('compat'); await p.evaluate(() => { const P = __dj.Playlists; P.create('Uno', __dj.lib.tracks.slice(0, 3).map(t => t.key)); __dj.setLibView('pl:' + P.list[0].id); }); assert.equal(await on(), 'pl', 'la playlist si apre nel suo ordine');
  await p.evaluate(() => __dj.setLibView('all')); assert.equal(await on(), 'compat'); const co = await order(); await seg('play'); await p.waitForFunction(() => __dj.Automix.on); assert.deepEqual(await set(), co); await stop(); console.log('ok ordine e Automix');
  // 2000 brani: stesso risultato del conto tutto d'un fiato, senza fermare lo schermo
  await seg('pl');
  await p.evaluate(() => { const L = __dj.lib, w = (n) => Uint8Array.from({ length: 3000 }, (_, i) => (i * n) % 251), f = L.tracks[0].file; let id = 1e4;
    for (let i = 0; i < 2000; i++) L.tracks.push({ id: id++, key: 'k' + i, file: f, name: 'x' + i, title: 'Brano ' + i, artist: 'A', status: 'pronto', bpmMult: 1, hot: null, usb: null, dirs: [], cover: null, a: { ...L.tracks[0].a, bpm: 80 + i * 7.31 % 79, energy: 1 + i % 9, key: { camelotNum: 1 + i * 5 % 12, camelotLetter: 'AB'[i % 2], name: 'x' }, _mood: undefined, _genre: undefined, wave: { fps: 100, low: w(i % 97 + 1), mid: w(i % 89 + 3), high: w(i % 83 + 5) } } });
    L.tracks.push({ ...L.tracks[1], id: id++, key: 'lazy', name: 'mai aperto', a: null, lazy: true, status: 'da analizzare' }); __dj.setLibView('all'); });
  assert.match(await p.$eval('#plBar .crumbs .hint', e => e.innerText), /2007/);
  await p.evaluate(() => { window.__lt = []; new PerformanceObserver(l => { for (const e of l.getEntries()) __lt.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); }); await p.waitForTimeout(500);
  for (const k of ['bpm', 'bpm', 'pl', 'compat']) {
    await p.evaluate(() => { __lt.length = 0; }); const t0 = Date.now(); await seg(k); if (k === 'compat') { assert.match(await p.$eval('#plBar', e => e.innerText), /Ordino/); await p.waitForFunction(() => !__dj.Playlists._job); }
    const ms = Date.now() - t0; await p.waitForTimeout(500); const lt = await p.evaluate(() => __lt); console.log(k.padEnd(7), 'pronto in', ms, 'ms, blocco più lungo', Math.max(0, ...lt), 'ms'); assert(Math.max(0, ...lt) <= 120, 'schermo fermo: ' + lt);
  }
  assert.equal(await p.locator('#plBar .wait').count(), 0, 'i brani della chiavetta mai aperti non si aspettano');
  assert(await p.evaluate(() => { const P = __dj.Playlists, a = P.shown(P.ALL).map(t => t.id).join(), T = __dj.lib.tracks, r = __dj.Automix.orderByCompat(T, null).map(t => t.id).join(); return a === r; }), 'stesso ordine');
  // Automix premuto mentre sta ancora ordinando: aspetta l'ordine giusto
  await seg('pl'); await p.evaluate(() => { __lt.length = 0; }); await seg('compat'); await seg('play'); await p.waitForFunction(() => __dj.Automix.queue.length > 1000, null, { timeout: 20000 });
  assert(await p.evaluate(() => { const P = __dj.Playlists, A = __dj.Automix, w = P._fix.arr.filter(t => !t.lazy).slice(2).map(t => t.id).join(); return A.queue.map(t => t.id).join() === w && document.querySelectorAll('#queue .qitem:not(.bye)').length === 150; }));
  console.log('avvio con 2000 in coda, blocco più lungo', Math.max(0, ...await p.evaluate(() => __lt)), 'ms');
  assert.deepEqual(errs, []); console.log('ok tutto'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
