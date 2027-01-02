// Guscio desktop: apre la web app in una finestra nativa (Windows / macOS / Linux).
const { app, BrowserWindow, session, shell, ipcMain, dialog, powerSaveBlocker } = require('electron');
const path = require('path');
const { fileURLToPath } = require('url');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const SITE_HOSTS = ['mixmafia.vercel.app'];
// aggiornamenti dai Release GitHub: li scarica e li installa l'app quando premi Aggiorna (vedi setupUpdates)
let autoUpdater = null;
try { ({ autoUpdater } = require('electron-updater')); } catch { /* in sviluppo senza dipendenze */ }
let mainWin = null;
// solo la pagina dell'app può usare le chiavette e i permessi: un altro file del computer aperto per sbaglio no
const APP_FILE = path.join(__dirname, 'index.html').toLowerCase();   // percorsi e non indirizzi: accenti e apostrofi nel nome utente si scrivono in più modi
const isApp = (url) => { try { return new URL(url).protocol === 'file:' && path.normalize(fileURLToPath(url)).toLowerCase() === APP_FILE; } catch { return false; } };
const isLocal = (wc) => !!wc && isApp(wc.getURL());
const isSite = (url) => { try { const u = new URL(url); return u.protocol === 'https:' && SITE_HOSTS.includes(u.hostname); } catch { return false; } };
const outside = (url) => { try { if (new URL(url).protocol === 'https:') shell.openExternal(url); } catch { } };
// Vale per ogni finestra, anche quelle aperte dal sito: niente webview, niente file del computer, e i link esterni vanno nel browser.
app.on('web-contents-created', (_e, wc) => {
  wc.on('will-attach-webview', (e) => e.preventDefault());
  const guard = (e, url) => { if (!isLocal(wc) && !/^https:/i.test(url)) e.preventDefault(); };   // la finestra del sito resta sul web (accesso Google, banca)
  wc.on('will-navigate', guard); wc.on('will-redirect', guard);
  wc.setWindowOpenHandler(({ url }) => {
    if (isSite(url)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { preload: undefined, contextIsolation: true, sandbox: true, nodeIntegration: false } } };
    outside(url); return { action: 'deny' };
  });
});
// Una sola MixMafia aperta: la seconda troverebbe la libreria occupata e la mostrerebbe vuota. Si porta davanti quella che c'è già
const first = app.requestSingleInstanceLock();
if (!first) app.quit();
app.on('second-instance', () => { if (!mainWin || mainWin.isDestroyed()) return; if (mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); });
function createWindow() {
  const win = mainWin = new BrowserWindow({
    width: 1500, height: 950, minWidth: 1100, minHeight: 720, backgroundColor: '#0b0d12',
    title: 'MixMafia ' + app.getVersion(), autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') }
  });
  win.on('closed', () => { if (mainWin === win) mainWin = null; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!isApp(url)) e.preventDefault();
  });
  // la pagina si è chiusa per un errore: si riapre da sola invece di restare bianca (una registrazione in corso si recupera all'apertura)
  let gone = 0;
  win.webContents.on('render-process-gone', async (e, d) => {
    if (d.reason === 'clean-exit' || win.isDestroyed()) return;
    console.error('pagina chiusa', d.reason, d.exitCode);
    const again = Date.now() - gone < 60e3; gone = Date.now();
    if (again) {
      const { response } = await dialog.showMessageBox(win, { type: 'error', buttons: ['Riapri', 'Chiudi'], defaultId: 0, cancelId: 1, title: 'MixMafia', message: 'MixMafia si è fermata di nuovo.', detail: 'La libreria e le registrazioni sono al sicuro.' });
      if (response === 1) return app.quit();
    }
    if (!win.isDestroyed()) win.loadFile(path.join(__dirname, 'index.html'));
  });
  // le pagine MixMafia (accesso, collegamento, pagamento) si aprono in una finestra dentro l'app senza preload privilegiato;
  // gli altri link esterni nel browser predefinito
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSite(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          parent: win, modal: true, width: 560, height: 820, autoHideMenuBar: true, backgroundColor: '#0b0d12', title: 'MixMafia', icon: path.join(__dirname, 'icon.png'),
          webPreferences: { preload: undefined, contextIsolation: true, sandbox: true, nodeIntegration: false }
        }
      };
    }
    outside(url);
    return { action: 'deny' };
  });
  // finestra chiusa per sbaglio mentre la musica suona: si chiede conferma (senza questo la X non farebbe niente)
  win.webContents.on('will-prevent-unload', (e) => {
    const r = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Continua a suonare', 'Chiudi'], defaultId: 0, cancelId: 0, title: 'MixMafia', message: 'C\'è musica in onda.', detail: 'Se chiudi MixMafia la musica si ferma.' });
    if (r === 1) e.preventDefault(); else if (upd.state === 'installing') setUpd({ state: 'ready' });   // si resta a suonare: niente riavvio
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  // il titolo della pagina non deve coprire il numero di versione (serve per capire se l'app è aggiornata)
  win.on('page-title-updated', (e) => e.preventDefault());
}
// l'audio deve partire anche senza clic iniziale e non rallentare in background
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// ---------- chiavette: come sulle console, si vedono appena inserite ----------
// Si considerano solo le unità con "Engine Library" o "PIONEER" e si leggono soltanto, mai scritte.
let drives = [], picked = [];
function candidates() {
  if (process.platform === 'win32') { const out = []; for (let c = 68; c <= 90; c++) out.push(String.fromCharCode(c) + ':\\'); return out; }
  const dirs = process.platform === 'darwin' ? ['/Volumes'] : ['/media/' + os.userInfo().username, '/run/media/' + os.userInfo().username, '/media', '/mnt'];
  const out = [];
  for (const d of dirs) { try { for (const n of fs.readdirSync(d)) out.push(path.join(d, n)); } catch { } }
  return out;
}
// Windows: la radice "E:\\" non ha un nome. Si chiedono a Windows etichetta e tipo di ogni unità (con tre chiavette D, E ed F non dicono quale
// è quale) e si tengono finché l'unità resta collegata. Comando fisso, senza niente che venga da fuori. Scrive un'unità alla volta: se una non
// risponde e il tempo scade, valgono i nomi già arrivati.
const letterOf = (r) => (path.basename(r) ? '' : r.replace(/[\\/:]+$/, ''));
const labels = new Map(), tries = new Map(); let asking = null;
function readLabels() {
  return new Promise((done) => {
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const cmd = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [IO.DriveInfo]::GetDrives() | ? { $_.IsReady } | % { $_.Name + '|' + [int]$_.DriveType + '|' + $_.VolumeLabel }";
    execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', cmd], { timeout: 8000, windowsHide: true }, (err, out) => {
      const m = new Map(); for (const l of String(out || '').split(/\r?\n/)) { const x = /^([A-Z]:\\)\|(\d)\|(.*)$/i.exec(l); if (x) m.set(x[1].toUpperCase(), { type: +x[2], name: x[3].replace(/[\\/|]+/g, ' ').trim() }); }
      done(m);
    });
  });
}
// numero di serie del volume (la lettera può cambiare da una volta all'altra, lui no) e marca, per chi non ha un'etichetta. A parte, perché è più lento dei nomi
const facts = new Map(), asks = new Map(); let digging = null;
function readFacts() {
  return new Promise((done) => {
    const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const cmd = "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2 or DriveType=3' | % { $_.DeviceID + '|id|' + $_.VolumeSerialNumber }; Get-CimInstance Win32_DiskDrive | % { $m = $_.Model; Get-CimAssociatedInstance -InputObject $_ -ResultClassName Win32_DiskPartition | % { Get-CimAssociatedInstance -InputObject $_ -ResultClassName Win32_LogicalDisk } | % { $_.DeviceID + '|hw|' + $m } }";
    execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', cmd], { timeout: 12000, windowsHide: true }, (err, out) => {
      const m = new Map(); for (const l of String(out || '').split(/\r?\n/)) { const x = /^([A-Z]:)\|(id|hw)\|(.*)$/i.exec(l); if (x && x[3].trim()) { const r = x[1].toUpperCase() + '\\'; m.set(r, { ...m.get(r), [x[2]]: x[3].trim() }); } }
      done(m);
    });
  });
}
// "SanDisk Ultra USB Device" è una SanDisk; chi scrive solo "USB Disk" o "Generic" non dice la marca
const brand = (hw) => { const w = String(hw || '').split(/[\s_]+/)[0].replace(/[\\/|]/g, ''); return /^(usb|generic|general|mass|flash|storage|multi|disk|disco|vendor|removable|msft|unknown)/i.test(w) || w.length < 2 ? '' : w; };
// i nomi non fermano la lettura: se tardano, la chiavetta compare come "Unità USB (E:)" e prende il suo nome appena arriva
async function askLabels(roots) {
  if (process.platform !== 'win32') return;
  const dig = roots.filter((r) => letterOf(r) && !(facts.get(r) || {}).id && (asks.get(r) || 0) < 3);
  if (dig.length && !digging) digging = readFacts().then((m) => { for (const r of dig) { const v = m.get(r.toUpperCase()); if (v) facts.set(r, v); if (!v || !v.id) asks.set(r, (asks.get(r) || 0) + 1); } }).finally(() => { digging = null; });
  const need = roots.filter((r) => letterOf(r) && !labels.has(r) && (tries.get(r) || 0) < 4);
  if (need.length && !asking) asking = readLabels().then((m) => { for (const r of need) { const v = m.get(r.toUpperCase()); if (v) labels.set(r, v); else tries.set(r, (tries.get(r) || 0) + 1); } }).finally(() => { asking = null; });
  if (asking || digging) await within(Promise.all([asking, digging]), 2500);
}
// come in Esplora file e quando la si espelle: "SanDisk (D:)"
const nameOf = (r) => { const L = letterOf(r), n = (labels.get(r) || {}).name; return L ? `${n || brand((facts.get(r) || {}).hw) || 'Unità USB'} (${L}:)` : path.basename(r) || 'Chiavetta'; };
// Asincrona: un disco lento, addormentato o di rete non deve bloccare la finestra (prima si aspettavano tutti prima di aprirla).
const exists = (p) => fs.promises.access(p).then(() => true, () => false);
const within = (p, ms) => { let t; return Promise.race([p, new Promise((ok) => { t = setTimeout(ok, ms); })]).finally(() => clearTimeout(t)); };
// ogni unità si guarda per conto suo: una che non risponde (lettore vuoto, disco di rete, console che si sta collegando) non ferma le altre
const looks = new Map(), known = new Map();
async function look(r) {
  if (!(await exists(r))) return null;
  const [engine, pioneer, serato] = await Promise.all([exists(path.join(r, 'Engine Library', 'Database2', 'm.db')), exists(path.join(r, 'PIONEER', 'rekordbox', 'export.pdb')), exists(path.join(r, '_Serato_', 'Subcrates'))]);
  return { root: r, engine, pioneer, serato };
}
async function probe(r) {
  let l = looks.get(r);
  if (!l) { l = { at: Date.now() }; l.p = look(r).catch(() => null).then((d) => { known.set(r, d); looks.delete(r); }); looks.set(r, l); }
  const left = 4000 - (Date.now() - l.at); if (left > 0) await within(l.p, left);
  return known.get(r) || null;
}
async function scanDrives() {
  // cartelle o chiavette scelte a mano: restano finché esistono
  for (const p of picked.slice()) if (!(await exists(p))) picked = picked.filter((x) => x !== p);
  const all = (await Promise.all(candidates().map(probe))).filter(Boolean);
  for (const m of [labels, tries, facts, asks]) for (const r of m.keys()) if (!all.some((d) => d.root === r)) m.delete(r);
  await askLabels(all.map((d) => d.root));
  // con un database da DJ sempre; senza, solo le unità rimovibili (tipo 2 per Windows): sono chiavette con dei brani, non dischi del PC
  const list = all.filter((d) => d.engine || d.pioneer || d.serato || (labels.get(d.root) || {}).type === 2);
  list.sort((a, b) => (a.root < b.root ? -1 : 1));
  for (const p of picked) if (!list.some(d => d.root === p)) list.push({ root: p });
  return list.map((d) => ({ ...d, letter: letterOf(d.root), name: nameOf(d.root), label: (labels.get(d.root) || {}).name || '', id: (facts.get(d.root) || {}).id || '' }));
}
function assertLocal(e) { if (!isLocal(e.sender)) throw new Error('accesso negato'); }
function inside(root, rel) {
  if (!drives.some(d => d.root === root)) throw new Error('unità non collegata');
  // path.relative e non un confronto di prefissi: la radice di un'unità Windows ("D:\\") finisce già con la barra
  const base = path.resolve(root), p = path.resolve(root, String(rel || '').replace(/^[\\/]+/, '')), out = path.relative(base, p);
  if (out === '..' || out.startsWith('..' + path.sep) || path.isAbsolute(out)) throw new Error('percorso non valido');
  // controlla anche i symlink: il percorso reale non deve uscire dalla radice dell'unità
  try {
    const rBase = fs.realpathSync(base), rTarget = fs.realpathSync(p), rOut = path.relative(rBase, rTarget);
    if (rOut === '..' || rOut.startsWith('..' + path.sep) || path.isAbsolute(rOut)) throw new Error('percorso non valido');
    return rTarget;
  } catch (err) {
    if (err && err.message === 'percorso non valido') throw err;
    return p;
  }
}
ipcMain.handle('sound:panel', (e) => { assertLocal(e); if (process.platform === 'win32') require('child_process').execFile('control.exe', ['mmsys.cpl,,0'], () => { }); }); // comando fisso, niente arriva dalla pagina
// ---------- driver delle console ----------
// La pagina indica quale; da dove si può scaricare lo decide driver.js. Si apre il programma del produttore, e il permesso lo chiede Windows.
const driver = require('./driver.js'); let drvExe = '', drvBusy = false;
ipcMain.handle('driver:get', async (e, url) => {
  assertLocal(e); if (process.platform !== 'win32' || drvBusy || !driver.allowed(String(url))) return; drvBusy = true; drvExe = '';
  const say = (s) => { if (!e.sender.isDestroyed()) e.sender.send('driver:state', s); }; let last = 0;
  try {
    const r = await driver.prepare(String(url), path.join(app.getPath('temp'), 'mixmafia-driver'), (u, o) => require('electron').net.fetch(u, o), (p) => { const n = Date.now(); if (p.done === p.total) say({ state: 'check', ...p }); else if (n - last > 120) { last = n; say({ state: 'down', ...p }); } });
    drvExe = r.exe; say({ state: 'ready' });
  } catch (err) { console.error('driver', err?.message || err); say({ state: 'error', at: 'get' }); } finally { drvBusy = false; }
});
ipcMain.handle('driver:open', async (e) => {
  assertLocal(e); if (!drvExe) return; const err = await shell.openPath(drvExe); if (err) console.error('driver', err);
  if (!e.sender.isDestroyed()) e.sender.send('driver:state', err ? { state: 'error', at: 'open' } : { state: 'open' });
});
ipcMain.handle('usb:drives', async (e) => { assertLocal(e); await firstScan; return drives; });
ipcMain.handle('usb:pick', async (e) => {
  assertLocal(e);
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Scegli la chiavetta o la cartella con i brani', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const root = r.filePaths[0]; await polling; if (!picked.includes(root)) picked.push(root); await pollDrives(true);
  return drives.find(d => d.root === root);
});
ipcMain.handle('usb:list', async (e, root, rel) => {
  assertLocal(e);
  const dir = inside(root, rel), out = [];
  for (const d of await fs.promises.readdir(dir, { withFileTypes: true })) {
    if (d.isDirectory()) out.push({ name: d.name, dir: true });
    else if (d.isFile()) { try { const st = await fs.promises.stat(path.join(dir, d.name)); out.push({ name: d.name, dir: false, size: st.size, mtime: st.mtimeMs }); } catch { out.push({ name: d.name, dir: false }); } } // senza risposta: l'app lo richiede da sola, non deve sparire
  }
  return out;
});
ipcMain.handle('usb:stat', async (e, root, rel) => { assertLocal(e); const st = await fs.promises.stat(inside(root, rel)); return { size: st.size, mtime: st.mtimeMs }; });
ipcMain.handle('usb:read', async (e, root, rel, start, end) => {
  assertLocal(e);
  const p = inside(root, rel);
  if (start == null) return fs.promises.readFile(p);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start) throw new Error('intervallo di lettura non valido');
  const fh = await fs.promises.open(p, 'r');
  try { const n = Math.max(0, Math.min(end, (await fh.stat()).size) - start), buf = Buffer.alloc(n);   // mai più del file: un WAV lungo passa i 64 MB
    const { bytesRead } = await fh.read(buf, 0, n, start); return buf.subarray(0, bytesRead); } finally { await fh.close(); }
});
// Un controllo alla volta. quiet = senza avvisare l'app, che in quei casi legge già il risultato da sola (avvio e scelta a mano).
let polling = null, firstScan = null;
function pollDrives(quiet) {
  if (polling) return polling;
  polling = scanDrives().then((list) => {
    if (JSON.stringify(list) === JSON.stringify(drives)) return;
    drives = list; if (!quiet) for (const w of BrowserWindow.getAllWindows()) if (isLocal(w.webContents)) w.webContents.send('usb:changed', drives);
  }).finally(() => { polling = null; });
  return polling;
}

app.whenReady().then(() => {
  if (!first) return;
  // console DJ: consente l'accesso MIDI senza chiedere ogni volta (e i pulsanti "Copia": codice della jam, link, scaletta)
  // 'fileSystem' serve a scrivere il backup nel file appena scelto dall'utente: solo per l'app, non per le pagine del sito
  // rete locale: telefono e socio B2B collegati diretti; persistent-storage: la libreria non va cancellata per fare spazio
  const allow = new Set(['midi', 'midiSysex', 'clipboard-sanitized-write', 'local-network', 'local-network-access', 'persistent-storage']);
  // cuffia: scegliere un'uscita audio e leggerne il nome (il browser lo lega al permesso audio), solo per l'app e mai per la videocamera
  const okPerm = (wc, perm, d, origin) => {
    const local = isLocal(wc) && (!origin || /^file:/.test(origin));
    if (!local) return false;
    return allow.has(perm) || perm === 'fileSystem' || perm === 'speaker-selection' || (perm === 'media' && (Array.isArray(d.mediaTypes) ? d.mediaTypes.length > 0 && d.mediaTypes.every((x) => x === 'audio') : d.mediaType === 'audio'));
  };
  // com'è finito ogni salvataggio chiesto dall'app: se la finestra "Salva con nome" si annulla, la registrazione non va buttata
  session.defaultSession.on('will-download', (_e, item, wc) => {
    if (!isLocal(wc)) return; const url = item.getURL();
    item.once('done', (_x, state) => { if (!wc.isDestroyed()) wc.send('save:done', url, state); });
  });
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb, d) => cb(okPerm(wc, perm, d || {})));
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin, d) => okPerm(wc, perm, d || {}, origin));
  firstScan = pollDrives(true); setInterval(pollDrives, 3000);
  createWindow();
  setInterval(listen, 5000);
  setupUpdates();
});
// ---------- musica in onda ----------
// Finché si sente qualcosa (e per un minuto dopo) lo schermo resta acceso e non compaiono finestre sopra il set.
let heard = 0, awake = null;
const live = () => Date.now() - heard < 60e3;
function listen() {
  if (mainWin && !mainWin.isDestroyed() && mainWin.webContents.isCurrentlyAudible()) heard = Date.now();
  if (live() === (awake != null)) return;
  if (awake == null) awake = powerSaveBlocker.start('prevent-display-sleep'); else { powerSaveBlocker.stop(awake); awake = null; }
}
// ---------- aggiornamenti ----------
// Controlla all'avvio e ogni 30 minuti e lo dice alla pagina (src/update.js). Si scarica solo quando si preme Aggiorna, con l'avanzamento, e si installa
// quando si preme Riavvia. Chi rimanda dopo averla scaricata la trova installata alla prossima apertura.
let upd = { state: 'none' };   // none, new, down, ready, installing, error
function setUpd(x) { upd = { ...upd, ...x }; if (mainWin && !mainWin.isDestroyed() && isLocal(mainWin.webContents)) mainWin.webContents.send('update:state', upd); }
const updater = () => (autoUpdater && app.isPackaged ? autoUpdater : null);
function setupUpdates() {
  const u = updater(); if (!u) return;
  u.autoDownload = false;
  u.autoInstallOnAppQuit = true;
  u.on('update-available', (i) => { const f = (i.files || []).find((x) => /\.exe$/i.test(x.url || '')); setUpd({ state: 'new', version: i.version, size: (f && f.size) || 0 }); });
  u.on('download-progress', (p) => { if (upd.state === 'down') setUpd({ percent: p.percent, done: p.transferred, total: p.total, speed: p.bytesPerSecond }); });
  u.on('update-downloaded', () => setUpd({ state: 'ready', percent: 100 }));
  u.on('error', (e) => { console.error('aggiornamento', e?.message || e); if (upd.state === 'down') setUpd({ state: 'error' }); });
  // mentre scarica o quando è già pronta un altro controllo la farebbe ripartire da capo
  const check = () => { if (['none', 'new', 'error'].includes(upd.state)) u.checkForUpdates().catch(() => {}); };
  check();
  setInterval(check, 30 * 60e3);
}
ipcMain.handle('update:get', (e) => { assertLocal(e); return { ...upd, current: app.getVersion() }; });
ipcMain.handle('update:download', async (e) => {
  assertLocal(e); const u = updater(); if (!u || (upd.state !== 'new' && upd.state !== 'error')) return;
  setUpd({ state: 'down', percent: 0, done: 0, total: 0, speed: 0 });
  try { await u.downloadUpdate(); } catch (err) { console.error('aggiornamento', err?.message || err); if (upd.state !== 'ready') setUpd({ state: 'error' }); }
});
// Prima si chiude la finestra, così la pagina può ancora dire di no se c'è musica; l'installatore parte solo a finestra chiusa.
ipcMain.handle('update:install', (e) => { assertLocal(e); if (!updater() || upd.state !== 'ready' || !mainWin) return; setUpd({ state: 'installing' }); setTimeout(() => { if (mainWin && !mainWin.isDestroyed()) mainWin.close(); }, 900); });
app.on('window-all-closed', () => {
  if (upd.state === 'installing') { updater().quitAndInstall(true, true); setTimeout(() => app.quit(), 5000); return; }   // se l'installatore non parte si chiude e basta
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
