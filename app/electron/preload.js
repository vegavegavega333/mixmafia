// Ponte minimo e in sola lettura verso le chiavette con Engine Library, PIONEER o _Serato_, o verso la cartella scelta a mano (vedi main.js).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('mmUsb', {
  drives: () => ipcRenderer.invoke('usb:drives'),
  list: (root, rel) => ipcRenderer.invoke('usb:list', root, rel),
  stat: (root, rel) => ipcRenderer.invoke('usb:stat', root, rel),
  read: (root, rel, start, end) => ipcRenderer.invoke('usb:read', root, rel, start, end),
  // scelta a mano (chiavetta senza database o non vista): finestra di sistema, poi si legge soltanto quella cartella
  pick: () => ipcRenderer.invoke('usb:pick'),
  onChange: (cb) => ipcRenderer.on('usb:changed', (e, list) => cb(list))
});
// salvataggi: 'completed', 'cancelled' oppure 'interrupted'. La risposta può arrivare prima che la pagina la chieda
const saves = new Map(), waiting = new Map();
ipcRenderer.on('save:done', (e, url, state) => { const f = waiting.get(url); if (f) { waiting.delete(url); f(state); } else saves.set(url, state); });
contextBridge.exposeInMainWorld('mmSave', { wait: (url) => new Promise((ok) => { if (saves.has(url)) { ok(saves.get(url)); saves.delete(url); } else waiting.set(String(url), ok); }) });
// apre il pannello audio di Windows, dove si sceglie Quadrifonico per avere la cuffia nella console
if (process.platform === 'win32') contextBridge.exposeInMainWorld('mmSound', { panel: () => ipcRenderer.invoke('sound:panel') });
// driver audio delle console: la pagina chiede quale, il programma lo scarica dal sito ufficiale e lo apre (vedi driver.js)
if (process.platform === 'win32') contextBridge.exposeInMainWorld('mmDriver', {
  get: (url) => ipcRenderer.invoke('driver:get', url),
  open: () => ipcRenderer.invoke('driver:open'),
  onChange: (cb) => ipcRenderer.on('driver:state', (e, s) => cb(s))
});
// aggiornamenti: la pagina vede a che punto è e può solo chiedere di scaricare o di riavviare (vedi main.js)
contextBridge.exposeInMainWorld('mmUpdate', {
  get: () => ipcRenderer.invoke('update:get'),
  download: () => ipcRenderer.invoke('update:download'),
  install: () => ipcRenderer.invoke('update:install'),
  onChange: (cb) => ipcRenderer.on('update:state', (e, s) => cb(s))
});
