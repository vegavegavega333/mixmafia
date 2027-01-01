// Driver delle console: scarica il file ufficiale dal sito del produttore, lo controlla e lo passa a Windows. MixMafia non contiene nessun driver.
// La pagina può chiedere solo file .exe o .zip di questi due siti; tutto il resto è rifiutato, anche se ci si arriva con un rimando.
const fs = require('fs'), path = require('path'), { execFile } = require('child_process');
const HOSTS = ['cdn.inmusicbrands.com', 'www.numark.com'], MAX = 400e6, STALL = 30e3;
const host = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && !u.username && !u.port && HOSTS.includes(u.hostname); } catch { return false; } };
const allowed = (url) => host(url) && /\.(exe|zip)$/i.test(new URL(url).pathname);

// scarica in dir e dà il percorso. fetch e onProgress arrivano da fuori
async function download(url, dir, fetch, onProgress = () => { }) {
  if (!allowed(url)) throw new Error('indirizzo non permesso');
  await fs.promises.rm(dir, { recursive: true, force: true }); await fs.promises.mkdir(dir, { recursive: true });
  const stop = new AbortController(); let t; const beat = () => { clearTimeout(t); t = setTimeout(() => stop.abort(), STALL); }; // rete ferma: non si aspetta per sempre
  const file = path.join(dir, 'driver' + path.extname(new URL(url).pathname).toLowerCase()); let fh;
  try {
    beat(); const r = await fetch(url, { signal: stop.signal });
    if (!r.ok || !r.body) throw new Error('risposta ' + r.status); if (r.url && !host(r.url)) throw new Error('rimando a un altro sito');
    const total = +r.headers.get('content-length') || 0; if (total > MAX) throw new Error('file troppo grande');
    fh = await fs.promises.open(file, 'w'); let done = 0;
    for await (const c of r.body) { beat(); done += c.length; if (done > MAX) throw new Error('file troppo grande'); await fh.writeFile(c); onProgress({ done, total }); }
    if (total && done !== total) throw new Error('file incompleto');
  } finally { clearTimeout(t); if (fh) await fh.close(); }
  const head = Buffer.alloc(2), f = await fs.promises.open(file, 'r'); try { await f.read(head, 0, 2, 0); } finally { await f.close(); }
  if (head.toString('latin1') !== (file.endsWith('.zip') ? 'PK' : 'MZ')) throw new Error('non è un driver'); // una pagina di errore al posto del file
  return file;
}

// comandi fissi: i percorsi passano come variabili, mai dentro il testo del comando
function ps(cmd, env) {
  const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const e = { ...process.env, ...env }; for (const k of Object.keys(e)) if (k.toLowerCase() === 'psmodulepath') delete e[k]; // sennò da PowerShell 7 i moduli non si caricano
  return new Promise((ok, ko) => execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', cmd], { timeout: 90e3, windowsHide: true, env: e }, (err, out) => (err ? ko(err) : ok(String(out).trim()))));
}
// il programma di installazione: il file stesso, o quello dentro lo zip
async function installer(file) {
  if (!file.endsWith('.zip')) return file;
  const to = path.join(path.dirname(file), 'zip'); await ps("$ErrorActionPreference='Stop'; Expand-Archive -LiteralPath $env:MM_A -DestinationPath $env:MM_B -Force", { MM_A: file, MM_B: to });
  const all = []; const walk = async (d) => { for (const x of await fs.promises.readdir(d, { withFileTypes: true })) { const p = path.join(d, x.name); if (x.isDirectory()) { if (x.name !== '__MACOSX') await walk(p); } else if (/\.exe$/i.test(x.name)) all.push(p); } };
  await walk(to); const e = all.find((p) => /install|setup/i.test(path.basename(p))) || all[0]; if (!e) throw new Error('nessun installatore nello zip'); return e;
}
// firma del produttore: Valid, NotSigned... Un file cambiato dopo la firma, o firmato da chi non è fidato, non si apre
const signature = (file) => ps('(Get-AuthenticodeSignature -LiteralPath $env:MM_A).Status.ToString()', { MM_A: file });
async function prepare(url, dir, fetch, onProgress) {
  const exe = await installer(await download(url, dir, fetch, onProgress)), sig = await signature(exe);
  if (sig !== 'Valid' && sig !== 'NotSigned') throw new Error('firma non valida: ' + sig);
  // come un file scaricato dal browser: così anche Windows fa i suoi controlli prima di aprirlo
  await fs.promises.writeFile(exe + ':Zone.Identifier', '[ZoneTransfer]\r\nZoneId=3\r\n').catch(() => { });
  return { exe, sig };
}
module.exports = { allowed, download, installer, signature, prepare };
