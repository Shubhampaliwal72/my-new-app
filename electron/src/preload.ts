import { contextBridge, ipcRenderer } from 'electron';

/**
 * Preload script exposing a secure, typed IPC bridge to the renderer.
 * Keeps Node.js APIs isolated from web context (Security Best Practice).
 */
contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  pingBackend: () => ipcRenderer.invoke('ping-backend'),
  getBackendStatus: () => ipcRenderer.invoke('get-backend-status'),
  onBackendReady: (callback: () => void) => {
    ipcRenderer.on('backend-ready', callback);
  },
  minimizeToTray: () => ipcRenderer.send('minimize-to-tray'),
});
