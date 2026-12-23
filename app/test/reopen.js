// L'analisi resta salvata: chiudendo e riaprendo l'app non si rianalizza niente, nemmeno con un altro intervallo BPM.
// uso: node build.js && node test/reopen.js [cartella wav di gen_set.py] [index.html]
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), os = require('os');
const DIR = process.argv[2] || '/tmp/sim', HTML = path.resolve(process.argv[3] || path.join(__dirname, '../dist/index.html')), prof = fs.mkdtempSync(path.join(os.tmpdir(), 'mmriapri'));
let bad = 0; const ok = (n, c, x) => { console.log(c ? 'ok  ' : 'NO  ', n, JSON.stringify(x)); if (!c) bad++; };
const open = async (act) => {
  const cx = await chromium.launchPersistentContext(prof), p = await cx.newPage();
  await p.addInitScript(() => { window.__n = 0; const pm = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, t) { if (m && m.mono) __n++; return pm.call(this, m, t); }; });
  await p.goto('file://' + HTML); if (act) await act(p);
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every((t) => t.status === 'pronto'), null, { timeout: 60000 }); await p.waitForTimeout(500);
  const r = await p.evaluate(() => ({ analizzati: __n, intervallo: document.querySelector('#bpmRange').value })); await cx.close(); return r;
};
(async () => {
  let r = await open((p) => p.setInputFiles('#fileInput', ['house1', 'reg1'].map((f) => path.join(DIR, f + '.wav')))); ok('prima apertura: analizza i 2 brani', r.analizzati === 2, r);
  r = await open(); ok('riapertura: nessuna rianalisi', r.analizzati === 0, r);
  r = await open(async (p) => { await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every((t) => t.a)); await p.click('#settingsBtn'); await p.click('[data-sec="live"]'); await p.click('[data-k="bpm"] [data-v="70"]'); }); ok('intervallo BPM cambiato: rianalizza una volta', r.analizzati === 2 && r.intervallo === '70', r);
  r = await open(); ok('riapertura: intervallo ricordato, nessuna rianalisi', r.analizzati === 0 && r.intervallo === '70', r);
  fs.rmSync(prof, { recursive: true, force: true }); console.log(bad ? bad + ' errori' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
