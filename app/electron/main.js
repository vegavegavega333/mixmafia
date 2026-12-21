// Guscio desktop: apre la web app in una finestra nativa (Windows / macOS / Linux).
const { app, BrowserWindow, session, shell, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const SITE_HOSTS = ['mixmafia.vercel.app'];
// aggiornamenti automatici dai Release GitHub: scarica in background e installa alla chiusura
let autoUpdater = null;
try { ({ autoUpdater } = require('electron-updater')); } catch { /* in sviluppo senza dipendenze */ }
function createWindow() {
  const win = new BrowserWindow({
    width: 1500, height: 950, minWidth: 1100, minHeight: 720, backgroundColor: '#0b0d12',
    title: 'MixMafia ' + app.getVersion(), autoHideMenuBar: true, icon: path.join(__dirname, 'icon.png'),
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'preload.js') }
  });
  // i link esterni (sito MixMafia, collegamento account) si aprono nel browser predefinito
  // le pagine MixMafia (accesso, collegamento, pagamento) si aprono in una finestra dentro l'app;
  // gli altri link esterni nel browser predefinito
  win.webContents.setWindowOpenHandler(({ url }) => {
    let host = '';
    try { host = new URL(url).hostname; } catch {}
    if (SITE_HOSTS.includes(host)) {
      return { action: 'allow', overrideBrowserWindowOptions: { parent: win, modal: true, width: 560, height: 820, autoHideMenuBar: true, backgroundColor: '#0b0d12', title: 'MixMafia', icon: path.join(__dirname, 'icon.png') } };
    }
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // finestra chiusa per sbaglio mentre la musica suona: si chiede conferma (senza questo la X non farebbe niente)
  win.webContents.on('will-prevent-unload', (e) => {
    const r = dialog.showMessageBoxSync(win, { type: 'warning', buttons: ['Continua a suonare', 'Chiudi'], defaultId: 0, cancelId: 0, title: 'MixMafia', message: 'C\'è musica in onda.', detail: 'Se chiudi MixMafia la musica si ferma.' });
    if (r === 1) e.preventDefault();
  });
  win.loadFile(path.join(__dirname, 'index.html'));
  // il titolo della pagina non deve coprire il numero di versione (serve per capire se l'app è aggiornata)
  win.on('page-title-updated', (e) => e.preventDefault());
}
// l'audio deve partire anche senza clic iniziale e non rallentare in background
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// ---------- chiavette: come sulle console, si vedono appena inserite ----------
// Si considerano solo le unità con "Engine Library" o "PIONEER" e si leggono soltanto, mai scritte.
let drives = [], picked = null;
function candidates() {
  if (process.platform === 'win32') { const out = []; for (let c = 68; c <= 90; c++) out.push(String.fromCharCode(c) + ':\\'); return out; }
  const dirs = process.platform === 'darwin' ? ['/Volumes'] : ['/media/' + os.userInfo().username, '/run/media/' + os.userInfo().username, '/media', '/mnt'];
  const out = [];
  for (const d of dirs) { try { for (const n of fs.readdirSync(d)) out.push(path.join(d, n)); } catch { } }
  return out;
}
const driveName = (r) => path.basename(r) || r.replace(/[\\/:]+$/, '');
function scanDrives() {
  const list = [];
  // cartella o chiavetta scelta a mano: resta finché esiste
  if (picked && !fs.existsSync(picked)) picked = null;
  for (const r of candidates()) {
    try {
      const engine = fs.existsSync(path.join(r, 'Engine Library', 'Database2', 'm.db')), pioneer = fs.existsSync(path.join(r, 'PIONEER', 'rekordbox', 'export.pdb')), serato = fs.existsSync(path.join(r, '_Serato_', 'Subcrates'));
      if (engine || pioneer || serato) list.push({ root: r, name: driveName(r), engine, pioneer, serato });
    } catch { }
  }
  if (picked && !list.some(d => d.root === picked)) list.unshift({ root: picked, name: driveName(picked) });
  return list;
}
function inside(root, rel) {
  if (!drives.some(d => d.root === root)) throw new Error('unità non collegata');
  // path.relative e non un confronto di prefissi: la radice di un'unità Windows ("D:\\") finisce già con la barra
  const p = path.resolve(root, String(rel || '').replace(/^[\\/]+/, '')), out = path.relative(path.resolve(root), p);
  if (out === '..' || out.startsWith('..' + path.sep) || path.isAbsolute(out)) throw new Error('percorso non valido');
  return p;
}
ipcMain.handle('usb:drives', () => drives);
ipcMain.handle('usb:pick', async (e) => {
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Scegli la chiavetta o la cartella con i brani', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  picked = r.filePaths[0]; drives = scanDrives();
  return drives.find(d => d.root === picked);
});
ipcMain.handle('usb:list', async (e, root, rel) => {
  const dir = inside(root, rel), out = [];
  for (const d of await fs.promises.readdir(dir, { withFileTypes: true })) {
    if (d.isDirectory()) out.push({ name: d.name, dir: true });
    else if (d.isFile()) { try { const st = await fs.promises.stat(path.join(dir, d.name)); out.push({ name: d.name, dir: false, size: st.size, mtime: st.mtimeMs }); } catch { } }
  }
  return out;
});
ipcMain.handle('usb:stat', async (e, root, rel) => { const st = await fs.promises.stat(inside(root, rel)); return { size: st.size, mtime: st.mtimeMs }; });
ipcMain.handle('usb:read', async (e, root, rel, start, end) => {
  const p = inside(root, rel);
  if (start == null) return fs.promises.readFile(p);
  const fh = await fs.promises.open(p, 'r');
  try { const n = Math.max(0, end - start), buf = Buffer.alloc(n); const { bytesRead } = await fh.read(buf, 0, n, start); return buf.subarray(0, bytesRead); } finally { await fh.close(); }
});
function pollDrives() {
  const list = scanDrives();
  if (JSON.stringify(list) !== JSON.stringify(drives)) { drives = list; for (const w of BrowserWindow.getAllWindows()) w.webContents.send('usb:changed', drives); }
}

app.whenReady().then(() => {
  drives = scanDrives(); setInterval(pollDrives, 3000);
  // console DJ: consente l'accesso MIDI senza chiedere ogni volta
  const allow = new Set(['midi', 'midiSysex']);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(allow.has(perm)));
  session.defaultSession.setPermissionCheckHandler((wc, perm) => allow.has(perm));
  createWindow();
  setupUpdates();
});
// Aggiornamenti: controlla all'avvio e ogni 30 minuti; quando la nuova versione è scaricata chiede se riavviare subito
// (altrimenti si installa da sola alla chiusura).
function setupUpdates() {
  if (!autoUpdater || !app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  let asked = false;
  autoUpdater.on('update-downloaded', async (info) => {
    if (asked) return; asked = true;
    const win = BrowserWindow.getAllWindows()[0];
    const { response } = await dialog.showMessageBox(win, {
      type: 'info', buttons: ['Riavvia e aggiorna', 'Più tardi'], defaultId: 0, cancelId: 1,
      title: 'Aggiornamento MixMafia', message: `È pronta MixMafia ${info.version}`,
      detail: 'Riavvia ora per usarla. Se scegli "Più tardi", si installa da sola quando chiudi MixMafia.',
    });
    if (response === 0) setImmediate(() => autoUpdater.quitAndInstall(true, true));
  });
  autoUpdater.on('error', (e) => console.error('aggiornamento', e?.message || e));
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  check();
  setInterval(check, 30 * 60e3);
}
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
