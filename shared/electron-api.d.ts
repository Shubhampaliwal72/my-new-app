export interface NetworkAdapter {
  name: string;
  ip: string;
  hasGateway?: boolean;
  isPreferred?: boolean;
}

export interface ProcessMetric {
  pid: number;
  type: string;
  workingSetMB: number | null;
  peakWorkingSetMB: number | null;
  cpuPercent: number | null;
}

export interface ProcessMetrics {
  totalRAMMB: number | null;
  electronTotalMB: number;
  backendRAMMB: number | null;
  backendGoroutines?: number | null;
  processes: ProcessMetric[];
  backgroundThrottling: boolean;
  windowDestroyedInTray: boolean;
}

export interface PeerProbe {
  success: boolean;
  host: string;
  port: number;
  latencyMs?: number;
  error?: string | null;
  code?: string;
  message?: string;
  localIp?: string;
  subnetMatch?: boolean;
}

export interface BackendReply {
  ok: boolean;
  status?: number;
  statusText?: string;
  data?: unknown;
  error?: string;
}

export interface NotificationPayload {
  title: string;
  body: string;
  peerId?: string;
}

export interface ElectronAPI {
  getLicenseStatus(): Promise<{ active: boolean; organizationName?: string; expiresAt?: number | null }>;
  activateLicense(code: string): Promise<{ active: boolean; organizationName?: string; expiresAt?: number | null }>;
  openLicensePage(): Promise<boolean>;
  getUpdateState(): Promise<import('./app-update').AppUpdateState>;
  checkForUpdates(): Promise<import('./app-update').AppUpdateState>;
  downloadUpdate(): Promise<import('./app-update').AppUpdateState>;
  installUpdate(): Promise<import('./app-update').AppUpdateState>;
  onUpdateState(callback: (state: import('./app-update').AppUpdateState) => void): () => void;
  onOpenUpdates(callback: () => void): () => void;
  getBackendEndpoint(): Promise<import('./backend-endpoint').BackendEndpoint>;
  getAppBuildInfo(): Promise<import('./build-info').AppBuildInfo>;
  getSetupStatus(): Promise<import('./setup').SetupStatus>;
  saveSetupDraft(request: import('./setup').SetupRequest): Promise<import('./setup').SetupStatus>;
  updateLocalPreferences(request: import('./setup').PreferenceUpdate): Promise<import('./setup').SetupStatus>;
  chooseDownloadDirectory(): Promise<string | null>;
  completeSetup(request: import('./setup').SetupRequest): Promise<import('./setup').SetupStatus>;
  setNotificationPreference(enabled: boolean): Promise<import('./setup').SetupStatus>;
  testDesktopNotification(): Promise<void>;
  openNotificationSettings(): Promise<void>;
  revokeNetworkAccess(): Promise<void>;
  quitSetup(): void;
  platform: string;
  backendPort: number;
  backendUrl: string;
  wsUrl: string;
  isPackaged: boolean;
  pingBackend(): Promise<{ ok: boolean; error?: string }>;
  getBackendStatus(): Promise<{ isProcessRunning: boolean; port?: string; healthUrl?: string }>;
  invokeBackend(path: string, options?: { method?: string; headers?: Record<string, string>; body?: unknown }): Promise<BackendReply>;
  getLocalIp(): Promise<string>;
  getHostname(): Promise<string>;
  getAllAdapters(): Promise<NetworkAdapter[]>;
  getNetworkInterfaces(): Promise<Record<string, Array<{ address: string; internal: boolean; family?: string }> | undefined>>;
  getDiagnostics(): Promise<unknown>;
  getProcessMetrics(): Promise<ProcessMetrics>;
  onBackendReady(callback: (data: { isReady: boolean }) => void): () => void;
  onOpenChat(callback: (data: { peerId: string }) => void): () => void;
  onMaximizedChange(callback: (isMaximized: boolean) => void): () => void;
  showNotification(payload: NotificationPayload): void;
  setActiveConversation(peerIds: string[] | null): void;
  setBadgeCount(count: number): void;
  minimizeToTray(): void;
  setCloseAction(action: 'minimize' | 'quit'): void;
  setTitleBarTheme(theme: 'light' | 'dark'): Promise<void>;
  isMaximized(): Promise<boolean>;
  toggleMaximize(): Promise<unknown>;
  minimizeWindow(): Promise<unknown>;
  restoreWindow(): Promise<unknown>;
  closeWindow(): Promise<unknown>;
  fixFirewallElevation(): Promise<unknown>;
  testTcpConnection(host: string, port: number, timeoutMs?: number): Promise<PeerProbe>;
  setTrayMemoryReclaim(delayMs: number): void;
  getTrayMemoryReclaim(): Promise<number>;
  getPendingChat(): Promise<string | null>;
}
