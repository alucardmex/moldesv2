// Puente seguro entre la ventana y el sistema.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('moldes', {
  openModel: () => ipcRenderer.invoke('file:open'),
  saveFiles: o => ipcRenderer.invoke('files:save', o),
  openSaved: () => ipcRenderer.invoke('shell:openSaved'),
  version: () => ipcRenderer.invoke('app:version'),
  openReleases: () => ipcRenderer.invoke('app:openReleases'),
  updateStatus: () => ipcRenderer.invoke('upd:status'),
  checkUpdate: () => ipcRenderer.invoke('upd:check'),
  installUpdate: () => ipcRenderer.invoke('upd:install'),
  onUpdate: cb => ipcRenderer.on('upd', (_e, s) => cb(s))
});
