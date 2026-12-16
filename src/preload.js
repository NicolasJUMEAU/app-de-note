// Pont sécurisé entre la page (index.html) et le processus principal.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  loadNotes: () => ipcRenderer.invoke('notes:load'),
  saveNotes: (data) => ipcRenderer.invoke('notes:save', data),
  openFolder: () => ipcRenderer.send('notes:open-folder'),
  setPinned: (value) => ipcRenderer.send('bubble:pin', value),
  resize: (height) => ipcRenderer.send('bubble:resize', height),
  close: () => ipcRenderer.send('bubble:close'),
  onState: (cb) => ipcRenderer.on('bubble:state', (_e, open) => cb(open)),
  onPinned: (cb) => ipcRenderer.on('bubble:pinned', (_e, value) => cb(value)),
});
