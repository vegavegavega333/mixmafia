// Registrazione: node build.js && node test/rec.js   (serve playwright)
// Un seno nell'uscita master, poi si controlla il WAV campione per campione: buchi, livello, chiusura improvvisa.
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), os = require('os');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmrec-')), page = 'file://' + path.resolve(__dirname, '../dist/index.html');
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
function wav(f) {
  const b = fs.readFileSync(f), sr = b.readUInt32LE(24), n = b.readUInt32LE(40) / 4, w = 2 * Math.PI * 441 / sr; let jump = 0, pk = 0, z = 0, p = null, st = -1;
  // un seno continuo soddisfa x[i+1] = 2cos(w)x[i] - x[i-1]: un buco o un campione perso rompe la relazione
  for (let i = 0; i < n; i++) { const x = b.readInt16LE(44 + i * 4) / 32768; pk = Math.max(pk, Math.abs(x)); if (st < 0 && Math.abs(x) > 0.2) st = i + 2000; if (st > 0 && i > st) jump = Math.max(jump, Math.abs(x - 2 * Math.cos(w) * p[1] + p[0])); p = p ? [p[1], x] : [x, x]; }
  return { sr, sec: +(n / sr).toFixed(2), jump: +jump.toFixed(5), pk: +pk.toFixed(3), size: b.length === 44 + n * 4 };
}
const launch = async () => { const c = await chromium.launchPersistentContext(dir, { acceptDownloads: true, args: ['--autoplay-policy=no-user-gesture-required'] }); const p = c.pages()[0] || await c.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); await p.goto(page); await p.waitForFunction(() => window.__dj && __dj.Rec); return [c, p]; };
const tone = (p) => p.evaluate(() => { document.dispatchEvent(new Event('pointerdown')); const c = __dj.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.value = 441; g.gain.value = 0.5 / 0.87; o.connect(g); g.connect(__dj.outBus); o.start(); });
const stop = async (p) => { const d = p.waitForEvent('download'); await p.click('#rec'); await p.click('#rec'); const x = await d, f = path.join(dir, x.suggestedFilename()); await x.saveAs(f); return f; };
(async () => {
  let [c, p] = await launch(); await tone(p);
  await p.click('#rec'); await p.waitForTimeout(2500);
  await p.evaluate(() => { const t = performance.now(); while (performance.now() - t < 2500); });   // interfaccia bloccata per 2,5 s
  await p.waitForTimeout(1500); await p.click('#rec'); await p.waitForTimeout(3800);
  ok('un solo tocco non ferma la registrazione', await p.evaluate(() => !!__dj.Rec.cur && /^\d\d:\d\d$/.test(document.querySelector('#rec .lbl').textContent)));
  let r = wav(await stop(p)); ok('WAV intero, senza buchi anche con l\'interfaccia bloccata', r.sec > 8.5 && r.jump < 0.001 && r.size && Math.abs(r.pk - 0.5) < 0.01, r);
  // compatto
  await p.evaluate(() => { __dj.Settings.s.rec = 'small'; }); await p.click('#rec'); await p.waitForTimeout(3000); const f = await stop(p); ok('formato compatto', fs.statSync(f).size > 10000 && /\.(m4a|webm)$/.test(f), [path.basename(f), fs.statSync(f).size]);
  await p.evaluate(() => { __dj.Settings.s.rec = 'wav'; });
  // disco che rifiuta: si continua in memoria
  await p.click('#rec'); await p.waitForTimeout(3000); await p.evaluate(() => { const o = __dj.Rec.tx; __dj.Rec.tx = function (s, m, f) { return m === 'readwrite' && s.length === 2 ? Promise.reject(new Error('pieno')) : o.call(this, s, m, f); }; window.__tx = o; }); await p.waitForTimeout(4500);
  r = wav(await stop(p)); ok('disco pieno a metà: file comunque intero', r.sec > 7 && r.jump < 0.001, r); await p.evaluate(() => { __dj.Rec.tx = window.__tx; });
  // chiusura improvvisa
  await p.waitForTimeout(300); await p.click('#rec'); await p.waitForTimeout(6500); ok('nessun errore', !p.errs.length, p.errs);
  const pid = require('child_process').execSync(`pgrep -f -- "--user-data-dir=${dir}" | head -1`).toString().trim(); process.kill(+pid, 'SIGKILL'); await p.waitForTimeout(500).catch(() => { }); await c.close().catch(() => { });
  fs.rmSync(path.join(dir, 'SingletonLock'), { force: true });
  [c, p] = await launch(); const t0 = Date.now(); await p.waitForSelector('.rec-back.in', { timeout: 25000 }); console.log('     proposta dopo', Math.round((Date.now() - t0) / 1000), 's:', await p.textContent('.rec-back .bb-askt'));
  await p.waitForTimeout(500); if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  const d = p.waitForEvent('download'); await p.click('.rec-back [data-a=ok]'); const x = await d, g = path.join(dir, 'rec.wav'); await x.saveAs(g); r = wav(g); ok('dopo una chiusura improvvisa si recupera (persi al massimo 2-3 s)', r.sec > 3.5 && r.jump < 0.001 && r.size, r);
  await p.waitForTimeout(300); await p.reload(); await p.waitForTimeout(1500); const left = await p.evaluate(() => __dj.Rec.tx('dati', 'readonly', (t) => t.objectStore('dati').count())); ok('salvata: al riavvio lo spazio si libera', left <= 2, left); ok('nessun errore al riavvio', !p.errs.length, p.errs);
  await c.close(); fs.rmSync(dir, { recursive: true, force: true }); console.log(bad ? bad + ' prove fallite' : 'tutte a posto'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
