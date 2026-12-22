// La lista "Per compatibilità" sta ferma: nessun ridisegno mentre i brani si analizzano, uno solo alla fine, niente dopo.
// Uso: node build.js && node test/compat_still.js   (con playwright)
const { chromium } = require('playwright'), path = require('path'), assert = require('assert'), fs = require('fs'), { execFileSync } = require('child_process');
const D = '/tmp/compat_still'; fs.mkdirSync(D, { recursive: true });
execFileSync('python3', ['-c', `
import wave,struct,math
for n in range(40):
    hz=[96,140,124,100,142,128,90,150][n%8]; sr=11025
    with wave.open('${D}/b%02d.wav'%n,'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(b''.join(struct.pack('<h',int(20000*math.exp(-((i%int(sr*60/hz))/sr)*18)*math.sin(i*(.04+n*.002)))) for i in range(sr*12)))
`]);
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj);
  // analisi rallentate, come una libreria vera che si rianalizza
  await p.evaluate(() => { const A = __dj.Analyzer, d = A.decode; A.max = 1; A.decode = async function (t) { await new Promise(r => setTimeout(r, 350)); return d.call(this, t); }; });
  await p.setInputFiles('#fileInput', fs.readdirSync(D).sort().map(f => path.join(D, f)));
  await p.waitForFunction(() => __dj.lib.tracks.filter(t => t.a).length >= 6);
  await p.evaluate(() => { const P = __dj.Playlists; const x = P.create('Prova', __dj.lib.tracks.slice(0, 30).map(t => t.key)); P.create('Altra', []); document.querySelector(`#sideNav [data-pl="${x.id}"]`).click(); });
  await p.click('[data-pla=compat]');
  await p.evaluate(() => { window.__n = 0; window.__bar = 0;
    new MutationObserver(m => { if (m.some(x => [...x.addedNodes].some(n => n.nodeName === 'TR'))) __n++; }).observe(document.querySelector('#libBody'), { childList: true });
    new MutationObserver(m => { if (m.some(x => x.target.id === 'plBar')) __bar++; }).observe(document.querySelector('#plBar'), { childList: true, subtree: true });
    document.querySelector('#lib').scrollTop = 200; });
  const st = () => p.evaluate(() => { const pl = __dj.Playlists.atView(__dj.lib.view); return { n: __n, bar: __bar, top: document.querySelector('#lib').scrollTop, left: __dj.Playlists.tracks(pl).filter(t => !t.a).length, all: __dj.lib.tracks.filter(t => !t.a).length, ids: [...document.querySelectorAll('#libBody tr')].map(r => +r.dataset.id).join() }; });
  const s0 = await st(); assert(s0.left > 10); console.log('inizio', s0.left, 'in analisi');
  await p.waitForTimeout(5000); const s1 = await st(); console.log('durante', { ...s1, ids: 0 });
  assert(s1.left > 0 && s1.left < s0.left); assert.equal(s1.n, 0, 'lista ridisegnata durante l\'analisi: ' + s1.n); assert.equal(s1.bar, 0); assert.equal(s1.ids, s0.ids);
  await p.waitForFunction(() => __dj.Playlists.tracks(__dj.Playlists.atView(__dj.lib.view)).every(t => t.a), null, { timeout: 60000 });
  await p.waitForTimeout(200); const s2 = await st(); console.log('playlist finita', { ...s2, ids: 0 }); assert.equal(s2.n, 1, 'un solo riordino'); assert.notEqual(s2.ids, s0.ids); assert.equal(s2.top, s0.top);
  assert(s2.all > 0, 'altri brani ancora in analisi'); assert(await p.locator('#plBar .wait').isHidden());
  await p.waitForFunction(() => __dj.lib.tracks.every(t => t.a), null, { timeout: 60000 }); await p.waitForTimeout(3000);
  const s3 = await st(); console.log('tutto finito', { ...s3, ids: 0 }); assert.equal(s3.n, 1); assert.equal(s3.ids, s2.ids);
  // l'Automix parte nell'ordine che si vede e, mentre suona, la lista non cambia
  await p.click('[data-pla=play]'); await p.waitForFunction(() => __dj.Automix.on && __dj.decks.A.playing); await p.waitForTimeout(2500);
  const q = await p.evaluate(() => [__dj.decks.A.track, __dj.decks.B.track, ...__dj.Automix.queue].map(t => t.id).join()); assert.equal(q, s2.ids);
  assert.equal((await st()).ids, s2.ids); assert.deepEqual(errs, []); console.log('ok'); await b.close();
})().catch(e => { console.error(e.message); process.exit(1); });
