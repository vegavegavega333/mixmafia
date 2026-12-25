// Voce separata salvata su disco: dopo il ricaricamento della pagina si legge invece di ricalcolarla, suona uguale,
// esce quando lo spazio è finito e quando si toglie il brano. uso: node test/voice_db.js [cartella wav]  (dopo node build.js)
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), os = require('os');
const DIR = process.argv[2] || '/tmp/sim'; let bad = 0; const ok = (n, c, x) => { console.log(c ? 'ok  ' : 'NO  ', n, x === undefined ? '' : x); if (!c) bad++; };
(async () => {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'mmvoce')), cx = await chromium.launchPersistentContext(prof, { args: ['--autoplay-policy=no-user-gesture-required'] });
  const files = fs.readdirSync(DIR).filter(f => /\.(wav|mp3)$/.test(f)).sort().slice(0, 2).map(f => path.join(DIR, f));
  const open = async (first) => {
    const p = await cx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.addInitScript(() => { window.__ops = []; const pm = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, t) { if (m && m.op) __ops.push(m.op); return pm.call(this, m, t); }; });
    await p.goto('file://' + path.join(__dirname, '../dist/index.html')); if (first) await p.setInputFiles('#fileInput', files);
    await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.a), files.length, { timeout: 120000 }); return p;
  };
  // voce del brano i sul deck A, un campione ogni 37, e quanto si canta beat per beat
  const voice = (p, i) => p.evaluate(async i => {
    const T = __dj.lib.tracks.slice().sort((a, b) => a.name < b.name ? -1 : 1), d = __dj.decks.A; await d.load(T[i], { force: true }); const r = await __dj.Stems.prepare(d); await __dj.VoiceDB.chain;
    const o = []; for (const c of [2, 3]) { const x = d.buffer.getChannelData(c); for (let k = 0; k < x.length; k += 37) o.push(x[k]); } return { r, v: o, b: [...(d.buffer._vb || [])], sep: __ops.filter(x => x === 'separate').length, un: __ops.filter(x => x === 'unpack').length };
  }, i);
  const keys = p => p.evaluate(() => __dj.VoiceDB.tx('readonly', a => a.getAllKeys()));
  let p = await open(true); const a = await voice(p, 0); ok('prima volta: calcolata', a.r && a.sep === 1 && a.un === 0); ok('salvata su disco', (await keys(p)).length === 1); const e1 = p.errs; await p.close();
  p = await open(false); const b = await voice(p, 0); ok('dopo il ricaricamento: letta, non ricalcolata', b.r && b.sep === 0 && b.un === 1);
  ok('brano già sentito: la rete non si carica nemmeno', !(await p.evaluate(() => __ops.includes('net') && !!__dj.Stems.net)));
  let s = 0, d = 0; for (let i = 0; i < a.v.length; i++) { s += a.v[i] ** 2; d += (a.v[i] - b.v[i]) ** 2; } const db = 10 * Math.log10(d / s);
  ok('stesso suono (differenza sotto i -70 dB)', s > 0 && a.v.length === b.v.length && db < -70, db.toFixed(0) + ' dB'); ok('stesse battute cantate', a.b.length > 0 && a.b.every((v, i) => Math.abs(v - b.b[i]) < 1e-4));
  const size = await p.evaluate(() => __dj.VoiceDB.tx('readonly', (a, u) => u.getAll())); await p.evaluate(m => { __dj.VoiceDB.MAX = m; }, size[0].size * 1.1);
  const c = await voice(p, 1), k2 = await keys(p), n2 = await p.evaluate(() => __dj.decks.A.track.key); ok('spazio finito: esce il brano più vecchio', c.r && k2.length <= 1 && k2.every(k => k.startsWith(n2 + '|')), k2.length);
  const before = (await keys(p)).length, gone = await p.evaluate(async () => { const k = __dj.decks.A.track.key; await __dj.VoiceDB.del(k); return k; });
  const after = await keys(p); ok('brano tolto: tolta anche la voce', after.length === before - 1 && !after.some(k => k.startsWith(gone + '|')));
  // a riposo i worker si chiudono e liberano la memoria; il brano dopo li riapre e la voce viene uguale
  await p.waitForFunction(() => !__dj.Stems.jobs.size && !__dj.Parts.jobs.size && !__dj.Stems.cb.size && !__dj.Parts.cb.size, null, { timeout: 60000 });
  await p.evaluate(() => { __dj.Stems.REST = 300; __dj.Stems.idle(); __dj.Parts.idle(); }); await p.waitForTimeout(700); ok('a riposo i worker si chiudono', await p.evaluate(() => !__dj.Stems.worker && !__dj.Parts.worker));
  await p.evaluate(async () => { __dj.Stems.REST = 300000; const T = __dj.lib.tracks; for (const t of T) await __dj.VoiceDB.del(t.key); }); await p.reload(); await p.waitForFunction(n => window.__dj && __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.a), files.length, { timeout: 60000 });
  await p.evaluate(async () => { await __dj.Stems.init(); __dj.Stems.close(); }); const r2 = await voice(p, 0); ok('riaperto da chiuso: ricalcolata uguale', r2.r && r2.sep === 1 && r2.v.length === a.v.length && r2.v.every((x, i) => Math.abs(x - a.v[i]) < 1e-4));
  ok('nessun errore', !e1.length && !p.errs.length, [...e1, ...p.errs].slice(0, 3)); await cx.close(); fs.rmSync(prof, { recursive: true, force: true });
  console.log(bad ? bad + ' errori' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
