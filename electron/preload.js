/* Agentic OS v1 — Electron preload: exposes the machine bridge as window.AOS */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('AOS', {
  isElectron: true,
  info: function () { return ipcRenderer.invoke('aos:info'); },
  sys: function () { return ipcRenderer.invoke('aos:sys'); },
  fs: {
    list: function (p) { return ipcRenderer.invoke('aos:fs:list', p); },
    read: function (p) { return ipcRenderer.invoke('aos:fs:read', p); },
    readDataUrl: function (p) { return ipcRenderer.invoke('aos:fs:readDataUrl', p); },
    write: function (p, c) { return ipcRenderer.invoke('aos:fs:write', p, c); },
    writeImage: function (p, d) { return ipcRenderer.invoke('aos:fs:writeImage', p, d); },
    mkdir: function (p) { return ipcRenderer.invoke('aos:fs:mkdir', p); },
    delete: function (p) { return ipcRenderer.invoke('aos:fs:delete', p); }
  },
  exec: function (cmd, cwd) { return ipcRenderer.invoke('aos:exec', cmd, cwd); },
  openExternal: function (url) { return ipcRenderer.invoke('aos:openExternal', url); },
  toggleFullscreen: function () { return ipcRenderer.invoke('aos:toggleFullscreen'); }
});
