/* NeonMark 预加载脚本：只向渲染进程暴露最小、受控的 API。 */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('neon', {
  openDialog: () => ipcRenderer.invoke('neon:open-dialog'),
  openPath: (p) => ipcRenderer.invoke('neon:open-path', p),
  save: (payload) => ipcRenderer.invoke('neon:save', payload),
  saveImage: (payload) => ipcRenderer.invoke('neon:save-image', payload),
  pickImage: () => ipcRenderer.invoke('neon:pick-image'),
  clipboardImage: () => ipcRenderer.invoke('neon:clipboard-image'),
  copyText: (text) => ipcRenderer.invoke('neon:copy-text', text),
  confirm: (payload) => ipcRenderer.invoke('neon:confirm', payload),
  setMeta: (meta) => ipcRenderer.send('neon:set-meta', meta),
  closeWindow: () => ipcRenderer.send('neon:close-window'),
  zoom: (delta) => ipcRenderer.invoke('neon:zoom', delta),
  reveal: (p) => ipcRenderer.send('neon:reveal', p),
  recent: () => ipcRenderer.invoke('neon:recent'),
  appInfo: () => ipcRenderer.invoke('neon:app-info'),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, cmd, arg) => cb(cmd, arg)),
  onOpenFile: (cb) => ipcRenderer.on('open-file', (_e, p) => cb(p))
});
