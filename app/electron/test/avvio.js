// Apre MixMafia già impacchettata e controlla che parta e che sia chiusa come deve. Non pubblica niente.
// uso: node test/avvio.js <percorso dell'eseguibile>   (serve playwright-core; su Linux senza schermo: xvfb-run)
const { chromium } = require('playwright-core'), { spawn, spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const exe = path.resolve(process.argv[2]), PORT = 9333, W = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', m, c ? '' : JSON.stringify(x)); };
(async () => {
  // "esegui come Node" spento: con quella variabile un altro programma potrebbe usare MixMafia per far girare codice suo
  const mark = path.join(os.tmpdir(), 'mm-node-' + Date.now()), js = mark + '.js'; fs.writeFileSync(js, `require('fs').writeFileSync(${JSON.stringify(mark)}, '1')`);
  spawnSync(exe, [js, '--no-sandbox'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, timeout: 8000 });
  ok(!fs.existsSync(mark), 'non si può usare come motore per script di altri');
  const c = spawn(exe, ['--remote-debugging-port=' + PORT, '--user-data-dir=' + fs.mkdtempSync(path.join(os.tmpdir(), 'mm-dati-')), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])], { stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; c.stdout.on('data', (d) => { log += d; }); c.stderr.on('data', (d) => { log += d; });
  let b; for (let i = 0; i < 60 && !b; i++) { await W(500); b = await chromium.connectOverCDP('http://127.0.0.1:' + PORT).catch(() => null); }
  if (!b) { console.log(log.slice(-2000)); throw new Error('l\'app non si apre'); }
  try {
    const x = b.contexts()[0]; let p; for (let i = 0; i < 40 && !p; i++) { p = x.pages().find((q) => q.url().startsWith('file:')); if (!p) await W(250); }
    const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    await p.reload(); await p.waitForFunction(() => window.__dj && window.mmUsb, null, { timeout: 20000 }); await W(1500);
    ok(true, 'si apre: ' + await p.evaluate(() => navigator.userAgent.match(/Electron\/[\d.]+/)[0]));
    ok(Array.isArray(await p.evaluate(() => mmUsb.drives())), 'legge le chiavette');
    ok(await p.evaluate(() => mmUsb.list('C:\\', '').then(() => false, () => true)), 'non legge altre cartelle');
    ok(await p.evaluate(() => typeof require === 'undefined' && typeof process === 'undefined'), 'la pagina non vede il computer');
    const m = await p.evaluate(async () => { const r = {}; for (const [k, f] of Object.entries({ midi: () => navigator.requestMIDIAccess({ sysex: true }), voce: () => new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'voice-net.js'; s.onload = () => ok(window.MM_VOICE_NET ? 1 : ko('vuota')); s.onerror = ko; document.head.append(s); }),
      worklet: () => new OfflineAudioContext(1, 128, 44100).audioWorklet.addModule(URL.createObjectURL(new Blob(['registerProcessor("x",class extends AudioWorkletProcessor{process(){return false}})'], { type: 'text/javascript' }))) })) try { await f(); r[k] = true; } catch (e) { r[k] = String(e && e.message || e.type || e); } return r; });
    ok(m.midi === true || /not supported|platform/i.test(m.midi), 'MIDI permesso', m); ok(m.voce === true, 'rete della voce caricata', m); ok(m.worklet === true, 'motori audio permessi', m);
    ok(await p.evaluate(async () => { window.__xss = 0; const d = document.createElement('div'); d.innerHTML = '<img src=x onerror="window.__xss=1">'; document.body.append(d); await new Promise((r) => setTimeout(r, 400)); d.remove(); return window.__xss === 0; }), 'script infilato bloccato');
    ok(await p.evaluate(() => { const w = window.open('http://127.0.0.1:9/'); return !w; }), 'indirizzi non sicuri non si aprono');
    const other = path.join(os.tmpdir(), 'mm-altra.html'); fs.writeFileSync(other, '<title>altra</title>'); const here = p.url();
    await p.evaluate((u) => { location.href = u; }, require('url').pathToFileURL(other).href).catch(() => {}); await W(800);
    ok(p.url() === here, 'un altro file del computer non prende il posto dell\'app', p.url());
    const real = errs.filter((e) => !/x:0|ERR_FILE_NOT_FOUND|Content Security Policy|Failed to load resource|ERR_/.test(e)); ok(!real.length, 'nessun errore all\'avvio', real);
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  } finally { c.kill(); }
  console.log(bad ? bad + ' problemi' : 'tutto a posto'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
