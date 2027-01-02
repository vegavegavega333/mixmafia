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
    if (process.platform === 'win32') { // due chiavette finte (lettere in prestito a due cartelle): si vedono tutte e due, con il nome dell'unità
      const L = ['Y:', 'Z:'], sub = (...a) => spawnSync('subst', a); try {
        for (const l of L) { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-usb-')); fs.mkdirSync(path.join(d, 'Engine Library', 'Database2'), { recursive: true }); fs.writeFileSync(path.join(d, 'Engine Library', 'Database2', 'm.db'), ''); fs.writeFileSync(path.join(d, l[0] + '.txt'), ''); sub(l, d); }
        let u = []; for (let i = 0; i < 40 && u.length < 2; i++) { await W(500); u = (await p.evaluate(() => mmUsb.drives())).filter((d) => L.includes(d.letter + ':')); }
        ok(u.length === 2, 'vede due chiavette insieme', u); console.log('     nomi:', u.map((d) => d.root + ' ' + d.name).join(', '));
        ok(u.every((d) => d.name.endsWith(` (${d.letter}:)`)), 'nome dell\'unità con la lettera, come in Esplora file', u); console.log('     numeri:', u.map((d) => d.id || 'nessuno').join(', '));
        // il comando vero, sul disco del sistema: deve dare numero di serie e modello
        const cmd = fs.readFileSync(path.join(__dirname, '../main.js'), 'utf8').match(/const cmd = "(.*Win32_LogicalDisk.*)";/)[1], out = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { encoding: 'utf8', timeout: 60000 }).stdout;
        ok(/^C:\|id\|[0-9A-F]+\r?$/m.test(out) && /^C:\|hw\|\S/m.test(out), 'numero di serie e modello da Windows', out); console.log('     ' + out.trim().split(/\r?\n/).join('\n     '));
        const f = []; for (const d of u) f.push((await p.evaluate((r) => mmUsb.list(r, ''), d.root)).map((x) => x.name).join()); ok(/Y\.txt/.test(f[0]) && /Z\.txt/.test(f[1]), 'legge i file di tutte e due', f);
        await p.waitForFunction(() => __dj.Usb.devs.length >= 2 && !__dj.Usb.busy, null, { timeout: 20000 }); ok(await p.evaluate(() => new Set(__dj.Usb.devs.map((d) => d.name)).size === __dj.Usb.devs.length), 'due righe con nomi diversi', await p.evaluate(() => __dj.Usb.devs.map((d) => d.name)));
      } finally { for (const l of L) sub(l, '/d'); }
    }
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
