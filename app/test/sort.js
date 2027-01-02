// Ordine per titolo e BPM nei due sensi, brani non analizzati in fondo, Automix nell'ordine per BPM.
// Uso: node build.js && node test/sort.js   (con playwright-core; CHROME=percorso di Chrome)
const { chromium } = require('playwright-core'), path = require('path'), assert = require('assert'), fs = require('fs'), { execFileSync } = require('child_process');
const D = path.join(require('os').tmpdir(), 'sort_t').replace(/\\/g, '/'), F = { 'Zeta.wav': 100, 'alfa.wav': 140, 'Èlite.wav': 124, 'Brano 10.wav': 90, 'Brano 2.wav': 150 }; fs.mkdirSync(D, { recursive: true });
execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', `
import wave,struct,math,json,sys
for n,hz in json.loads(sys.argv[1]).items():
    sr=11025
    with wave.open('${D}/'+n,'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes(b''.join(struct.pack('<h',int(20000*math.exp(-((i%int(sr*60/hz))/sr)*18)*math.sin(i*.05))) for i in range(sr*12)))
`, JSON.stringify(F)]);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--autoplay-policy=no-user-gesture-required'] }), p = await b.newPage({ viewport: { width: 1440, height: 900 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj);
  await p.evaluate(() => { const A = __dj.Analyzer, d = A.decode; A.max = 1; A.decode = async function (t) { await new Promise(r => setTimeout(r, 900)); return d.call(this, t); }; });
  const names = () => p.$$eval('#libBody tr', r => r.map(x => x.children[1].title.replace('.wav', ''))), th = (k) => p.locator(`th[data-sort=${k}]`), sorted = (k) => th(k).getAttribute('aria-sort');
  await p.setInputFiles('#fileInput', Object.keys(F).map(f => ({ name: f, mimeType: 'audio/wav', buffer: fs.readFileSync(path.join(D, f)) })));
  // analisi a metà: ordinando per BPM chi non ce l'ha resta in fondo, in tutti e due i sensi
  await p.waitForFunction(() => __dj.lib.tracks.filter(t => t.a).length === 2);
  const tail = () => p.evaluate(() => { const a = [...document.querySelectorAll('#libBody tr')].map(r => !!__dj.lib.tracks.find(t => t.id === +r.dataset.id).a); return a.lastIndexOf(true) < a.indexOf(false); });
  await th('bpm').click(); assert(await tail()); await th('bpm').click(); assert(await tail()); await th('bpm').click(); assert.equal(await sorted('bpm'), 'ascending');
  await p.waitForFunction(() => __dj.lib.tracks.length === 5 && __dj.lib.tracks.every(t => t.a), null, { timeout: 60000 }); await p.waitForTimeout(100);
  const up = ['Brano 10', 'Zeta', 'Èlite', 'alfa', 'Brano 2']; assert.deepEqual(await names(), up, 'a fine analisi si riordina da sola');
  await th('bpm').click(); assert.equal(await sorted('bpm'), 'descending'); assert.deepEqual(await names(), up.slice().reverse());
  const az = ['alfa', 'Brano 2', 'Brano 10', 'Èlite', 'Zeta'];
  await th('title').click(); assert.equal(await sorted('title'), 'ascending'); assert.equal(await sorted('bpm'), null); assert.deepEqual(await names(), az);
  await th('title').click(); assert.deepEqual(await names(), az.slice().reverse());
  // playlist: tasto "Per BPM", poi l'Automix parte in quell'ordine
  await p.evaluate(() => { const x = __dj.Playlists.create('Prova', __dj.lib.tracks.map(t => t.key)); document.querySelector(`#sideNav [data-pl="${x.id}"]`).click(); });
  assert.deepEqual(await names(), Object.keys(F).map(f => f.replace('.wav', '')), 'la playlist si apre nel suo ordine');
  await p.click('[data-pla=bpm]'); assert.deepEqual(await names(), up); await p.click('[data-pla=bpm]'); assert.deepEqual(await names(), up.slice().reverse());
  await p.click('[data-pla=compat]'); assert.equal(await sorted('bpm'), null); await p.click('[data-pla=bpm]'); assert.deepEqual(await names(), up, 'dopo compatibilità riparte crescente');
  await p.screenshot({ path: D + '/sort.png' });
  await p.click('[data-pla=play]'); await p.waitForFunction(() => __dj.Automix.on);
  assert.deepEqual(await p.evaluate(() => [__dj.decks.A.track, __dj.decks.B.track, ...__dj.Automix.queue].map(t => t.name.replace('.wav', ''))), up);
  // il numero del brano (#) si legge intero fino a 9999, anche nella finestra stretta
  for (const w of [1920, 1440, 1100]) { await p.setViewportSize({ width: w, height: 900 }); assert.deepEqual(await p.evaluate(() => { const c = document.querySelector('#libBody tr.trk').cells[0], o = c.textContent, r = ['788', '9999'].filter(n => { c.textContent = n; return c.scrollWidth > c.clientWidth; }); c.textContent = o; return r; }), [], 'numero tagliato a ' + w); }
  assert.deepEqual(errs, []); console.log('ok'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
