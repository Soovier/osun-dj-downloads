// the only things the page can ask of the app around it
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('osunDesktop', {
  state: () => ipcRenderer.invoke('osun:state'),
  check: () => ipcRenderer.invoke('osun:check'),
  apply: () => ipcRenderer.invoke('osun:apply'),
  onUpdate: f => { ipcRenderer.on('osun:update', (e, s) => f(s)); }
});
