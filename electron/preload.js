// Exposes a small, safe file API to the reader UI (no full Node access in the page)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('meribleNative', {
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  defaultRoots: () => ipcRenderer.invoke('default-roots'),
  scan: roots => ipcRenderer.invoke('scan', roots),
  readFile: p => ipcRenderer.invoke('read-file', p)
});
