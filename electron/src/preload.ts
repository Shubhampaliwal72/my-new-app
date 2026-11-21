import { contextBridge, ipcRenderer } from 'electron';

import type { ElectronAPI, NotificationPayload } from '../../shared/electron-api';

/**
 * Preload script exposing a secure, typed IPC bridge to the renderer.
 * Keeps Node.js APIs isolated from web context (Security Best Practice).
 */
const electronAPI: ElectronAPI = {
  getLicenseStatus: () => ipcRenderer.invoke('get-license-status'),
  activateLicense: code => ipcRenderer.invoke('activate-license', code),
  openLicensePage: () => ipcRenderer.invoke('open-license-page'),
  getUpdateState: () => ipcRenderer.invoke('get-update-state'),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('download-update'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onUpdateState: callback => {
    const listener = (_event: unknown, state: import('../../shared/app-update').AppUpdateState) => callback(state);
    ipcRenderer.on('update-state', listener);
    return () => ipcRenderer.removeListener('update-state', listener);
  },
  onOpenUpdates: callback => {
    const listener = () => callback();
    ipcRenderer.on('open-updates', listener);
    return () => ipcRenderer.removeListener('open-updates', listener);
  },
  getBackendEndpoint: () => ipcRenderer.invoke('get-backend-endpoint'),
  getAppBuildInfo: () => ipcRenderer.invoke('get-app-build-info'),
  getSetupStatus: () => ipcRenderer.invoke('get-setup-status'),
  saveSetupDraft: request => ipcRenderer.invoke('save-setup-draft', request),
  updateLocalPreferences: request => ipcRenderer.invoke('update-local-preferences', request),
  chooseDownloadDirectory: () => ipcRenderer.invoke('choose-download-directory'),
  completeSetup: request => ipcRenderer.invoke('complete-setup',request),
  setNotificationPreference: enabled => ipcRenderer.invoke('set-notification-preference',enabled),
  testDesktopNotification: () => ipcRenderer.invoke('test-desktop-notification'),
  openNotificationSettings: () => ipcRenderer.invoke('open-notification-settings'),
  revokeNetworkAccess: () => ipcRenderer.invoke('revoke-network-access'),
  quitSetup: () => ipcRenderer.send('quit-setup'),
  platform: process.platform,
  backendPort: 8085,
  backendUrl: 'http://127.0.0.1:8085',
  wsUrl: 'ws://127.0.0.1:8085/ws-messenger',
  isPackaged: process.env.NODE_ENV === 'production' || !(process as any).defaultApp,
  pingBackend: () => ipcRenderer.invoke('ping-backend'),
  getBackendStatus: () => ipcRenderer.invoke('get-backend-status'),
  getDiagnostics: () => ipcRenderer.invoke('get-diagnostics'),
  invokeBackend: (path: string, options?: { method?: string; headers?: Record<string, string>; body?: unknown }) =>
    ipcRenderer.invoke('invoke-backend', { path, ...options }),
  getLocalIp: () => ipcRenderer.invoke('get-local-ip'),
  getHostname: () => ipcRenderer.invoke('get-hostname'),
  getAllAdapters: () => ipcRenderer.invoke('get-all-adapters'),
  getNetworkInterfaces: () => ipcRenderer.invoke('get-network-interfaces'),
  onBackendReady: (callback: (data: { isReady: boolean }) => void) => {
    const listener = (_event: unknown, data: {isReady:boolean}) => callback(data);
    ipcRenderer.on('backend-ready', listener);
    return () => ipcRenderer.removeListener('backend-ready', listener);
  },
  showNotification: (payload: NotificationPayload) => {
    ipcRenderer.send('show-notification', payload);
  },
  setActiveConversation: (peerIds) => ipcRenderer.send('set-active-conversation',peerIds),
  setBadgeCount: (count: number) => {
    ipcRenderer.send('set-badge-count', count);
  },
  minimizeToTray: () => ipcRenderer.send('minimize-to-tray'),
  setCloseAction: (action: 'minimize' | 'quit') => {
    ipcRenderer.send('set-close-action', action);
  },
  setTitleBarTheme: theme => ipcRenderer.invoke('set-title-bar-theme', theme),
  isMaximized: () => ipcRenderer.invoke('is-maximized'),
  toggleMaximize: () => ipcRenderer.invoke('toggle-maximize'),
  minimizeWindow: () => ipcRenderer.invoke('minimize-window'),
  restoreWindow: () => ipcRenderer.invoke('restore-window'),
  closeWindow: () => ipcRenderer.invoke('close-window'),
  onMaximizedChange: (callback: (isMaximized: boolean) => void) => {
    const listener = (_event: unknown, isMax: boolean) => callback(isMax);
    ipcRenderer.on('window-maximized-change', listener);
    return () => ipcRenderer.removeListener('window-maximized-change', listener);
  },
  onOpenChat: (callback: (data: { peerId: string }) => void) => {
    const listener = (_event: any, data: { peerId: string }) => callback(data);
    ipcRenderer.on('open-chat', listener);
    return () => ipcRenderer.removeListener('open-chat', listener);
  },
  fixFirewallElevation: () => ipcRenderer.invoke('fix-firewall-elevation'),
  testTcpConnection: (host: string, port: number, timeoutMs?: number) =>
    ipcRenderer.invoke('test-tcp-connection', { host, port, timeoutMs }),
  getProcessMetrics: () => ipcRenderer.invoke('get-process-metrics'),
  setTrayMemoryReclaim: (delayMs: number) => ipcRenderer.send('set-tray-memory-reclaim', delayMs),
  getTrayMemoryReclaim: () => ipcRenderer.invoke('get-tray-memory-reclaim'),
  getPendingChat: () => ipcRenderer.invoke('get-pending-chat'),
};

contextBridge.exposeInMainWorld('electronAPI', electronAPI);
