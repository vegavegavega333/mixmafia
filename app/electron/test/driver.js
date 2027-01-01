// Scaricamento dei driver delle console (driver.js). uso: node test/driver.js        prove con una rete finta
//      node test/driver.js siti   chiede ai siti dei produttori se i file dell'elenco ci sono ancora e, su Windows, controlla la firma di due. Non installa niente.
const fs = require('fs'), os = require('os'), path = require('path'), D = require('../driver.js'), win = process.platform === 'win32';
let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', m, c || x === undefined ? '' : JSON.stringify(x)); };
const dir = path.join(os.tmpdir(), 'mm-driver-prova'), no = (p) => p.then(() => '', (e) => e.message);
const src = fs.readFileSync(path.join(__dirname, '../../src/drivers.js'), 'utf8').split('// la scheda di una console')[0], DRIVERS = new Function(src + ';return DRIVERS')(), files = DRIVERS.filter((d) => d.driver);
(async () => {
  if (process.argv[2] === 'siti') {
    for (const d of files) { const r = await fetch(d.driver, { method: 'HEAD' }).catch((e) => ({ status: e.message })); ok(r.status === 200, `${d.name}: ${r.status}, ${r.headers ? Math.round(r.headers.get('content-length') / 1e5) / 10 + ' MB' : ''}`); }
    const p2 = /driver: '(https:[^']*PRIME-2[^']*)'/.exec(fs.readFileSync(path.join(__dirname, '../../src/midi.js'), 'utf8'))[1];
    if (win) for (const u of [p2, files.find((d) => d.name === 'MC7000').driver]) { let n = 0; const r = await D.prepare(u, dir, fetch, () => { n++; }).catch((e) => e); ok(r.exe && n > 1, `scaricato e pronto: ${r.exe ? path.basename(r.exe) + ', firma ' + r.sig : r.message}`); }
    process.exit(bad ? 1 : 0);
  }
  ok(files.length > 8 && files.every((d) => D.allowed(d.driver)), 'tutti i file dell\'elenco sono permessi', files.filter((d) => !D.allowed(d.driver)).map((d) => d.driver));
  const U = files[0].driver, K = 'https://cdn.inmusicbrands.com/';
  ok(![K + 'a.pdf', K + 'a.bat', 'http://cdn.inmusicbrands.com/a.exe', 'https://cdn.inmusicbrands.com.evil.it/a.exe', 'https://evil.it/a.exe?x=cdn.inmusicbrands.com', 'https://x@cdn.inmusicbrands.com/a.exe', 'https://cdn.inmusicbrands.com:8443/a.exe', 'file:///C:/a.exe', ''].some(D.allowed), 'altri siti e altri file no');
  const net = (parts, h = {}, x = {}) => async () => ({ ok: true, status: 200, url: U, headers: new Headers(h), body: (async function* () { for (const p of parts) yield Buffer.from(p); })(), ...x });
  const seen = [], f = await D.download(U, dir, net(['MZ12', '3456', '78'], { 'content-length': '10' }), (p) => seen.push(p.done));
  ok(fs.readFileSync(f, 'latin1') === 'MZ12345678' && seen.join() === '4,8,10', 'scarica a pezzi e dice a che punto è', seen);
  ok(/permesso/.test(await no(D.download('https://evil.it/a.exe', dir, net(['MZ'])))), 'indirizzo estraneo rifiutato');
  ok(/altro sito/.test(await no(D.download(U, dir, net(['MZ'], {}, { url: 'https://evil.it/a.exe' })))), 'rimando a un altro sito rifiutato');
  ok(/incompleto/.test(await no(D.download(U, dir, net(['MZ1'], { 'content-length': '10' })))), 'file a metà rifiutato');
  ok(/non è un driver/.test(await no(D.download(U, dir, net(['<html>'])))), 'pagina di errore al posto del file rifiutata');
  ok(/404/.test(await no(D.download(U, dir, net([''], {}, { ok: false, status: 404 })))), 'file sparito: errore');
  if (win) {
    const sys = path.join(process.env.SystemRoot, 'System32', 'notepad.exe'), z = path.join(dir, 'p'), { spawnSync } = require('child_process'); fs.mkdirSync(path.join(z, 'dentro'), { recursive: true }); fs.copyFileSync(process.execPath, path.join(z, 'dentro', 'Install X.exe'));
    spawnSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-a', '-cf', path.join(dir, 'driver.zip'), '-C', z, 'dentro'], { stdio: 'inherit' }); const e = await D.installer(path.join(dir, 'driver.zip')); ok(/Install X\.exe$/.test(e), 'trova l\'installatore nello zip', e);
    ok(await D.signature(e) === 'Valid' && /Valid|NotSigned/.test(await D.signature(sys)), 'legge la firma');
    const b = fs.readFileSync(e); b[5000] ^= 255; fs.writeFileSync(e, b); ok(await D.signature(e) === 'HashMismatch', 'file cambiato dopo la firma: riconosciuto', await D.signature(e));
  }
  fs.rmSync(dir, { recursive: true, force: true }); console.log(bad ? bad + ' problemi' : 'driver: tutto a posto'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
