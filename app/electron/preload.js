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
