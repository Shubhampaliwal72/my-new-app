import { contextBridge, ipcRenderer } from 'electron';

export interface NotificationPayload {
  title: string;
  body: string;
  peerId?: string;
}

/**
 * Preload script exposing a secure, typed IPC bridge to the renderer.
 * Keeps Node.js APIs isolated from web context (Security Best Practice).
 */
contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  pingBackend: () => ipcRenderer.invoke('ping-backend'),
  getBackendStatus: () => ipcRenderer.invoke('get-backend-status'),
  getLocalIp: () => ipcRenderer.invoke('get-local-ip'),
  getHostname: () => ipcRenderer.invoke('get-hostname'),
  getAllAdapters: () => ipcRenderer.invoke('get-all-adapters'),
  getNetworkInterfaces: () => ipcRenderer.invoke('get-network-interfaces'),
  onBackendReady: (callback: (data: { isReady: boolean }) => void) => {
    ipcRenderer.on('backend-ready', (_event, data) => callback(data));
  },
  showNotification: (payload: NotificationPayload) => {
    ipcRenderer.send('show-notification', payload);
  },
  setBadgeCount: (count: number) => {
    ipcRenderer.send('set-badge-count', count);
  },
  minimizeToTray: () => ipcRenderer.send('minimize-to-tray'),
  setCloseAction: (action: 'minimize' | 'quit') => {
    ipcRenderer.send('set-close-action', action);
  },
  fixFirewallElevation: () => ipcRenderer.invoke('fix-firewall-elevation'),
});
