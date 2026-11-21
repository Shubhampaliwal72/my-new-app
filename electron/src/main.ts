import { windowChromeOptions } from './windowChrome';
import { app, BrowserWindow, ipcMain, Tray, Menu, session, dialog, Notification, screen, powerMonitor, shell, safeStorage } from 'electron';
import * as path from 'path';
import * as http from 'http';
import * as net from 'net';
import { spawn, ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import WebSocket from 'ws';
import {NotificationFrames,NotificationGate,desktopNotificationOptions,isQuietHoursActive,type IncomingNotification} from './notifications';
import {createBackendHttpAgent,backendJSON} from './backendHttp';
import {runCommand} from './commands';
import {appIcon as loadAppIcon,trayIcon as loadTrayIcon} from './icons';
import {SetupController} from './setupController';
import {pathToFileURL} from 'node:url';
import {readBuildInfo} from './buildInfo';
import {createLocalToken,localHeaders,backendRequest,assertTrustedIpc,installRendererAccess} from './localAccess';
import {startupSupported,setWindowsStartup,downloadDefault} from './desktopOptions';
import {waitForReady} from './backendStartup';
import {loadDeviceIdentity} from './deviceIdentity';
import {previousBackends,stopConfirmedPrevious} from './previousBackend';
import type {BackendEndpoint} from '../../shared/backend-endpoint';
import { autoUpdater } from 'electron-updater';
import { UpdateController } from './updates';
import { createInstallId, LicenseController } from './license';

let mainWindow: BrowserWindow | null = null;
let backendProcess: ChildProcess | null = null;
let isBackendReused = false;
let tray: Tray | null = null;
let isQuitting = false;
let windowTheme: 'light' | 'dark' = 'dark';
let closeActionPreference: 'minimize' | 'quit' = 'minimize';
let updates: UpdateController | null = null;
let updateStartupTimer: ReturnType<typeof setTimeout> | null = null;
let updateInterval: ReturnType<typeof setInterval> | null = null;
let updateConfirmation: Promise<import('../../shared/app-update').AppUpdateState> | null = null;

const APP_CONFIG = JSON.parse(fs.readFileSync(app.isPackaged ? path.join(process.resourcesPath,'app-config.json') : path.resolve(__dirname,'../../backend-go/app-config.json'),'utf8'));
const licenseDirectory = path.join(app.getPath('userData'), 'licenses');
const licenseController = new LicenseController({file:path.join(licenseDirectory,'license-v1.json'),deviceId:createInstallId(path.join(licenseDirectory,'installation-id-v1.txt')),publicKeyPem:typeof APP_CONFIG.licensePublicKey==='string'?APP_CONFIG.licensePublicKey:'',safeStorage});
const LAUNCH_LOG_PATH = path.join(app.getPath('appData'),APP_CONFIG.name,'launch.log');
let BACKEND_PORT = '8085';
let backendEndpoint: BackendEndpoint | null = null;
const localToken = createLocalToken();
const authorization = localHeaders(localToken);
const localJSON: typeof backendJSON = (port,route,agent,options) => backendJSON(port,route,agent,options,localToken);
let HEALTH_URL = `http://127.0.0.1:${BACKEND_PORT}/api/health`;
const IS_DEV = process.env.NODE_ENV !== 'production' && !app.isPackaged;

/**
 * Shared persistent HTTP keep-alive Agent for all communication with 127.0.0.1:8085.
 * Reuses idle sockets while letting control requests start independently of stalled
 * messages. Every IPC request also has a wall-clock deadline.
 */
const backendHttpAgent = createBackendHttpAgent();
let authorizeBackend: (name:string)=>Promise<void> = async()=>{throw new Error('Application is starting.')};
const setupController = new SetupController(path.join(app.getPath('userData'),'access-preferences.json'),path.join(app.getPath('userData'),'data','messengerdb.json'),name=>authorizeBackend(name),{startupSupported:!!startupSupported,setStartup:setWindowsStartup});

/**
 * 1. Single Instance Lock Enforcement
 * Prevents multiple Electron launches from spawning duplicate backends
 * and competing for ports 8085, 8888, and 8889.
 */
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  console.log('[Electron] Another instance of LAN Messenger is already running. Quitting duplicate process.');
  app.quit();
} else {
  app.on('second-instance', () => {
    // If a second instance was launched, focus the existing primary window
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  authorizeBackend = name=>startAuthorizedBackend(name);
  function ownRenderer(url: string) {
    if(!url)return false;
    if(IS_DEV){try{return new URL(url).origin==='http://localhost:3000'}catch{return false}}
    return url.split(/[?#]/,1)[0]===pathToFileURL(path.join(process.resourcesPath,'frontend','index.html')).href;
  }
  let authorizedStart: Promise<void> | null = null;
  function startAuthorizedBackend(initialDisplayName?: string): Promise<void> {
    if(authorizedStart)return authorizedStart;
    authorizedStart=(async()=>{
      await initBackend(initialDisplayName);
      const ready=await waitForBackend(12,500);
      if(!ready)throw new Error('The local service did not become ready. Try again or check the launch log.');
      if(initialDisplayName)await localJSON(Number(BACKEND_PORT),'/api/profile',backendHttpAgent,{method:'PUT',body:{displayName:initialDisplayName}});
      mainWindow?.webContents.send('backend-ready',{isReady:true});connectMainWebSocket();
    })().finally(()=>{authorizedStart=null});
    return authorizedStart;
  }
  function writeLaunchLog(msg: string) {
    console.log(msg);
    try {
      const userDataDir = app.getPath('userData');
      if (!fs.existsSync(userDataDir)) {
        fs.mkdirSync(userDataDir, { recursive: true });
      }
      fs.mkdirSync(path.dirname(LAUNCH_LOG_PATH),{recursive:true});
      const logFilePath = LAUNCH_LOG_PATH;
      fs.appendFileSync(logFilePath, `[${new Date().toISOString()}] ${msg}\n`);
    } catch {}
  }

  writeLaunchLog('[Electron] Runtime versions: '+JSON.stringify({electron:process.versions.electron,node:process.versions.node}));

  function showInWindowErrorPage(title: string, details: string, solution: string) {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const logPath = LAUNCH_LOG_PATH;
    const safeTitle = title.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeDetails = details.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeSolution = solution.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const safeLogPath = logPath.replace(/\\/g, '/');

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${APP_CONFIG.name} - Startup Alert</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      background: #0b141a;
      color: #e9edef;
      padding: 32px;
      margin: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      box-sizing: border-box;
    }
    .card {
      background: #111b21;
      border: 1px solid #222e35;
      border-radius: 16px;
      max-width: 680px;
      width: 100%;
      padding: 28px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.6);
    }
    h1 { color: #f87171; font-size: 20px; margin-top: 0; margin-bottom: 8px; display: flex; align-items: center; gap: 8px; }
    p { color: #94a3b8; font-size: 13px; line-height: 1.5; margin: 8px 0; }
    pre { background: #0c1317; border: 1px solid #202c33; padding: 12px; border-radius: 8px; font-size: 11px; color: #fbbf24; overflow-x: auto; white-space: pre-wrap; font-family: Consolas, monospace; }
    .solution { background: rgba(16, 185, 129, 0.1); border: 1px solid rgba(16, 185, 129, 0.25); padding: 14px; border-radius: 10px; font-size: 12px; color: #34d399; margin-top: 14px; line-height: 1.6; }
    .footer { margin-top: 16px; display: flex; gap: 10px; align-items: center; }
    button { background: #10b981; color: #fff; border: none; padding: 9px 18px; border-radius: 8px; font-weight: 600; cursor: pointer; font-size: 12px; }
    button:hover { background: #059669; }
    .hint { font-size: 11px; color: #64748b; }
  </style>
</head>
<body>
  <div class="card">
    <h1>⚠️ ${safeTitle}</h1>
    <p>${safeSolution}</p>
    <pre>${safeDetails}</pre>
    <div class="solution">
      <strong>Next Steps &amp; Troubleshooting:</strong><br/>
      1. Press <b>Ctrl+Shift+I</b> or <b>F12</b> to inspect the console for detailed runtime logs.<br/>
      2. Check if ports are occupied: <code>netstat -ano | findstr "8085 8888 8889"</code>.<br/>
      3. Terminate any lingering background daemon: <code>taskkill /F /IM messenger-backend.exe</code>.<br/>
      4. Persistent launch log written to: <br/><code>${safeLogPath}</code>
    </div>
    <div class="footer">
      <button onclick="location.reload()">Reload Window</button>
      <span class="hint">Press F12 at any time to open Developer Tools</span>
    </div>
  </div>
</body>
</html>`;

    mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    mainWindow.show();
  }

  /**
   * Checks if the Go backend is healthy by issuing an HTTP GET to /api/health.
   */
  function checkBackendHealth(): Promise<{ ok: boolean; status?: string; error?: string }> {
    return new Promise((resolve) => {
      const req = http.get(HEALTH_URL, { agent: backendHttpAgent, headers: { Connection: 'keep-alive', ...authorization } }, (res) => {
        let rawData = '';
        res.on('data', (chunk) => { rawData += chunk; });
        res.on('end', () => {
          try {
            if (res.statusCode === 200) {
              const json = JSON.parse(rawData);
              resolve({ ok: json.status === 'UP', status: json.status });
            } else {
              resolve({ ok: false, error: `HTTP ${res.statusCode}` });
            }
          } catch (e: any) {
            resolve({ ok: false, error: e.message });
          }
        });
      });

      req.on('error', (err) => {
        resolve({ ok: false, error: err.message });
      });

      req.setTimeout(2500, () => {
        req.destroy();
        resolve({ ok: false, error: 'Timeout after 2500ms' });
      });
    });
  }

  /**
   * Polls the backend /api/health until it responds with UP or times out.
   */
  async function waitForBackend(maxRetries = 25, intervalMs = 800): Promise<boolean> {
    writeLaunchLog(`[Electron] Polling backend health on ${HEALTH_URL}...`);
    for (let i = 0; i < maxRetries; i++) {
      const res = await checkBackendHealth();
      if (res.ok) {
        writeLaunchLog(`[Electron] Backend health check PASSED on attempt ${i + 1} (${HEALTH_URL} -> UP)`);
        return true;
      }
      writeLaunchLog(`[Electron] Health check attempt ${i + 1}/${maxRetries} failed: ${res.error || 'unhealthy'}`);
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    writeLaunchLog(`[Electron] Go backend health check timed out after ${maxRetries} attempts.`);
    return false;
  }

  /**
   * Spawns or reuses the native Go backend process.
   * Performs pre-flight port binding checks to eliminate orphaned process collisions.
   */
  async function initBackend(initialDisplayName?: string): Promise<void> {
    if(!setupController.status().lanAccess)throw new Error('Local-network access has not been allowed.');
    writeLaunchLog('----------------------------------------------------');
    writeLaunchLog('[Electron] Initializing native Go backend lifecycle...');

    if(backendProcess && backendEndpoint && await checkBackendHealth().then(row=>row.ok))return;
    if(backendProcess)await killBackendProcess();
    backendEndpoint=null;isBackendReused=false;
    // Determine path to native Go backend executable
    const binName = process.platform === 'win32' ? 'messenger-backend.exe' : 'messenger-backend';
    let binPath = '';

    if (IS_DEV) {
      const candidates = [
        path.resolve(__dirname, '../../backend-go', binName),
        path.resolve(__dirname, '../../backend-go/messenger-backend.exe'),
        path.resolve(__dirname, '../../backend-go/messenger-backend'),
        path.resolve(__dirname, '../resources/backend', binName),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
          binPath = candidate;
          break;
        }
      }
    } else {
      const candidates = [
        path.join(process.resourcesPath, 'backend', binName),
        path.join(process.resourcesPath, 'backend', 'messenger-backend.exe'),
        path.join(process.resourcesPath, 'backend', 'messenger-backend'),
      ];
      for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
          binPath = candidate;
          break;
        }
      }
    }

    const backendExists = binPath ? fs.existsSync(binPath) : false;
    writeLaunchLog(`[Electron] Resolved backend exe path: ${binPath}`);
    writeLaunchLog(`[Electron] Backend exe exists on disk: ${backendExists}`);

    if (!binPath || !backendExists) {
      const err = `Native Go backend binary not found at: ${binPath || 'unresolved'}`;
      writeLaunchLog(`[Electron] CRITICAL ERROR: ${err}`);
      showInWindowErrorPage(
        'Backend Executable Missing',
        `Target path: ${binPath}\nResources folder contains: ${fs.existsSync(process.resourcesPath) ? JSON.stringify(fs.readdirSync(process.resourcesPath)) : 'Not found'}`,
        'The backend executable messenger-backend.exe was not staged into resources/backend.'
      );
      throw new Error('The messaging service is missing. Reinstall the latest Lymora installer.');
    }

    writeLaunchLog(`[Electron] Spawning Go backend child process: ${binPath}`);

    try {
      let previous=[] as Awaited<ReturnType<typeof previousBackends>>;
      try{previous=await previousBackends(binPath)}catch{writeLaunchLog('[Electron] Previous-service inspection unavailable; unrelated processes will not be stopped.')}
      if(previous.length){
        const answer=await dialog.showMessageBox(mainWindow!,{type:'question',title:'Lymora is already running',message:'Restart the background Lymora service to continue?',detail:'This stops the service from this installation. Finish any active file transfers first.',buttons:['Restart Lymora','Cancel'],defaultId:0,cancelId:1,noLink:true});
        if(answer.response!==0)throw new Error('Close the other Lymora window, then try again.');
        try{for(const row of previous)await stopConfirmedPrevious(row,binPath)}catch(error){writeLaunchLog('[Electron] Previous service restart failed: '+String(error));throw new Error('Lymora could not restart its background service. Close the other Lymora window and try again.');}
      }
      backendCleanup=null;
      const userDataDir = app.getPath('userData');
      const dataDir = path.join(userDataDir, 'data');
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }

      const deviceIdentity = loadDeviceIdentity(userDataDir);
      backendProcess = spawn(binPath, [], {
        cwd: path.dirname(binPath),
        stdio: ['pipe', 'pipe', 'pipe'],
        detached: false,
        env: {
          ...process.env,
          HTTP_PORT: BACKEND_PORT,
          LYMORA_API_TOKEN: localToken,
          LYMORA_MANAGED: '1',
          TCP_PORT: '8889',
          DISCOVERY_PORT: '8888',
          DATA_DIR: dataDir,
          ...(initialDisplayName?{DISPLAY_NAME:initialDisplayName}:{}),
        },
      });

      const child=backendProcess;
      const readiness=waitForReady(child,15000,deviceIdentity.deviceId);
      child.stdin?.write(JSON.stringify(deviceIdentity)+'\n');
      deviceIdentity.seed = '';
      writeLaunchLog(`[Electron] Backend child process spawned successfully with PID: ${child.pid}`);

      backendProcess.stdout?.on('data', (data) => {
        const line = data.toString().trim();
        if (line) writeLaunchLog(`[Go-Backend] ${line}`);
      });

      backendProcess.stderr?.on('data', (data) => {
        const line = data.toString().trim();
        if (line) writeLaunchLog(`[Go-Backend ERROR] ${line}`);
      });

      backendProcess.on('close', (code) => {
        writeLaunchLog(`[Electron] Go backend process exited with code: ${code}`);
        if(backendProcess===child){backendProcess=null;backendEndpoint=null;}
      });

      backendProcess.on('error', (err) => {
        writeLaunchLog(`[Electron] Failed to start backend child process: ${err.message}`);
      });
      backendEndpoint=await readiness;
      BACKEND_PORT=String(backendEndpoint.httpPort);
      HEALTH_URL=`http://127.0.0.1:${BACKEND_PORT}/api/health`;
      writeLaunchLog('[Electron] Owned service ready: '+JSON.stringify(backendEndpoint));
      notificationDiagnostics.webSocket.url=`ws://127.0.0.1:${BACKEND_PORT}/ws`;
    } catch (spawnErr: any) {
      writeLaunchLog(`[Electron] Exception spawning backend: ${spawnErr.message}`);
      await killBackendProcess();
      throw new Error(spawnErr.message || 'Lymora could not start messaging. Please try again.');
    }
  }

  /**
   * Forcibly kills the backend child process and its entire process tree.
   * Uses taskkill /T /F on Windows and SIGKILL process-group kill on POSIX.
   */
  let backendCleanup: Promise<void> | null = null;
  function killBackendProcess(): Promise<void> {
    if (backendCleanup) return backendCleanup;
    const child = backendProcess;
    if (isBackendReused || !child?.pid) return Promise.resolve();
    const pid = child.pid;
    backendProcess = null;
    backendCleanup = (async () => {
      writeLaunchLog('[Electron] Stopping owned backend (PID: '+pid+')...');
      const exited=new Promise<boolean>(resolve=>{if(child.exitCode!==null){resolve(true);return;}const timer=setTimeout(()=>{child.off('exit',done);resolve(false)},4000);const done=()=>{clearTimeout(timer);resolve(true)};child.once('exit',done)});
      child.stdin?.end();
      if(await exited)return;

      try {
        if (process.platform === 'win32') await runCommand('taskkill /pid '+pid+' /T /F');
        else { try { process.kill(-pid,'SIGKILL'); } catch { child.kill('SIGKILL'); } }
      } catch (error) { writeLaunchLog('[Electron] Backend cleanup: '+String(error)); }
    })();
    return backendCleanup;
  }

  function iconRoots() {
    return [path.join(process.resourcesPath,'resources'),process.resourcesPath,path.join(app.getAppPath(),'resources'),path.resolve(__dirname,'../resources')];
  }
  function getAppIcon() { return loadAppIcon(iconRoots()); }
  function getTrayIcon() { return loadTrayIcon(iconRoots()); }

  /**
   * Persistent window state management (saves dimensions, coordinates, and maximize state).
   */
  interface WindowState {
    width: number;
    height: number;
    x?: number;
    y?: number;
    isMaximized: boolean;
  }

  function getWindowStatePath(): string {
    return path.join(app.getPath('userData'), 'window-state.json');
  }

  function loadWindowState(): WindowState {
    const defaultState: WindowState = {
      width: 1100,
      height: 720,
      isMaximized: false,
    };
    try {
      const stateFile = getWindowStatePath();
      if (fs.existsSync(stateFile)) {
        const raw = fs.readFileSync(stateFile, 'utf-8');
        const parsed = JSON.parse(raw);
        if (typeof parsed.width === 'number' && typeof parsed.height === 'number') {
          return {
            width: Math.max(800, parsed.width),
            height: Math.max(550, parsed.height),
            x: typeof parsed.x === 'number' ? parsed.x : undefined,
            y: typeof parsed.y === 'number' ? parsed.y : undefined,
            isMaximized: !!parsed.isMaximized,
          };
        }
      }
    } catch {}
    return defaultState;
  }

  function saveWindowState() {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    try {
      const isMaximized = mainWindow.isMaximized();
      const bounds = mainWindow.getNormalBounds();
      const state: WindowState = {
        width: Math.max(800, bounds.width),
        height: Math.max(550, bounds.height),
        x: bounds.x,
        y: bounds.y,
        isMaximized,
      };
      fs.writeFileSync(getWindowStatePath(), JSON.stringify(state, null, 2), 'utf-8');
    } catch {}
  }

  /**
   * Restores and focuses the application window safely.
   */
  let windowDestroyTimer: NodeJS.Timeout | null = null;
  let trayMemoryReclaimDelayMs: number = 60000; // Requirement 2f: Default 60s, or 30s, 300s, 0 (never)
  let pendingOpenChatPeerId: string | null = null; // Requirement 2d: Zero-race pending chat opening

  function scheduleWindowDestroyOnHide() {
    if (windowDestroyTimer) {
      clearTimeout(windowDestroyTimer);
      windowDestroyTimer = null;
    }
    // If set to never (<= 0), do not destroy window
    if (trayMemoryReclaimDelayMs <= 0) {
      return;
    }
    // Requirement 12 & 2f: Destroy window when hidden to tray for delay to reclaim ~150-200MB of RAM
    windowDestroyTimer = setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
        console.log(`[Electron] Window hidden in tray for > ${trayMemoryReclaimDelayMs / 1000}s. Destroying renderer to reclaim ~150-200 MB RAM.`);
        try {
          saveWindowState();
        } catch {}
        try {
          mainWindow.destroy();
        } catch {}
        mainWindow = null;
      }
    }, trayMemoryReclaimDelayMs);
  }

  function cancelWindowDestroyTimer() {
    if (windowDestroyTimer) {
      clearTimeout(windowDestroyTimer);
      windowDestroyTimer = null;
    }
  }

  /**
   * Restores and focuses the application window safely, recreating if destroyed.
   * Requirement 2d: Guarantees zero race condition when clicking notifications to open a chat.
   */
  async function restoreAndFocusWindow(openPeerId?: string) {
    cancelWindowDestroyTimer();
    if (openPeerId) {
      pendingOpenChatPeerId = openPeerId;
    }
    if (!mainWindow || mainWindow.isDestroyed()) {
      console.log('[Electron] Recreating window from tray...');
      await createWindow();
      return;
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    if (!mainWindow.isVisible()) {
      mainWindow.show();
    }
    mainWindow.focus();

    if (openPeerId && !mainWindow.webContents.isLoading()) {
      mainWindow.webContents.send('open-chat', { peerId: openPeerId });
      pendingOpenChatPeerId = null;
    }
  }

  /**
   * Creates system tray icon with context menu and click handlers.
   * Prevents multiple tray icons and safely manages lifecycle.
   */
  function createTray() {
    if (tray) {
      try {
        tray.destroy();
      } catch {}
      tray = null;
    }

    const appIcon = getTrayIcon();
    tray = new Tray(appIcon);
    tray.setToolTip(setupController.status().completed?APP_CONFIG.name:APP_CONFIG.name+' — Setup');

    const contextMenu = Menu.buildFromTemplate([
      {
        label: `Open ${APP_CONFIG.name}`,
        click: () => restoreAndFocusWindow(),
      },
      {
        label: 'Hide / Minimize to Tray',
        click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.hide();
            scheduleWindowDestroyOnHide();
          }
        },
      },
      { type: 'separator' },
      {
        label: `Quit ${APP_CONFIG.name}`,
        click: () => {
          isQuitting = true;
          cancelWindowDestroyTimer();
          if (tray) {
            try {
              tray.destroy();
            } catch {}
            tray = null;
          }
          app.quit();
        },
      },
    ]);

    tray.setContextMenu(contextMenu);
    tray.on('click', () => restoreAndFocusWindow());
    tray.on('double-click', () => restoreAndFocusWindow());
  }

  /**
   * Creates the primary application window with unrestricted resizing,
   * dimensions persistence, and layout adaptation.
   */
  async function createWindow() {
    const savedState = loadWindowState();
    const appIcon = getAppIcon();

    // Verify saved coordinates intersect with any currently connected display
    let initialX = savedState.x;
    let initialY = savedState.y;
    if (typeof initialX === 'number' && typeof initialY === 'number') {
      try {
        const displays = screen.getAllDisplays();
        const isVisibleOnAnyDisplay = displays.some((display) => {
          const { bounds } = display;
          return (
            initialX! >= bounds.x &&
            initialX! < bounds.x + bounds.width &&
            initialY! >= bounds.y &&
            initialY! < bounds.y + bounds.height
          );
        });
        if (!isVisibleOnAnyDisplay) {
          initialX = undefined;
          initialY = undefined;
        }
      } catch {
        initialX = undefined;
        initialY = undefined;
      }
    }

    mainWindow = new BrowserWindow({
      width: savedState.width,
      height: savedState.height,
      x: initialX,
      y: initialY,
      minWidth: 800,
      minHeight: 550,
      resizable: true,
      minimizable: true,
      maximizable: true,
      icon: appIcon,
      backgroundColor: '#0A0A0A',
      show: false,
      ...windowChromeOptions(process.platform, windowTheme),
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        backgroundThrottling: false,
      },
    });

    mainWindow.setMenu(null);
    mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    mainWindow.webContents.on('will-navigate', (event, url) => { if (!ownRenderer(url)) event.preventDefault(); });

    mainWindow.on('focus', () => {
      mainWindow?.flashFrame(false);
      unreadMessageCount = 0;
      if (app.setBadgeCount) {
        app.setBadgeCount(0);
      }
    });

    let resizeDebounceTimer: any = null;
    const debouncedSaveState = () => {
      clearTimeout(resizeDebounceTimer);
      resizeDebounceTimer = setTimeout(saveWindowState, 350);
    };

    mainWindow.on('resize', debouncedSaveState);
    mainWindow.on('move', debouncedSaveState);
    mainWindow.on('maximize', () => {
      saveWindowState();
      mainWindow?.webContents.send('window-maximized-change', true);
    });
    mainWindow.on('unmaximize', () => {
      saveWindowState();
      mainWindow?.webContents.send('window-maximized-change', false);
    });
    mainWindow.on('restore', () => {
      saveWindowState();
    });

    // Load frontend: in packaged mode load from process.resourcesPath/frontend/index.html; in dev load localhost:3000
    if (app.isPackaged) {
      const resolvedFrontendPath = path.join(process.resourcesPath, 'frontend', 'index.html');
      const fileExists = fs.existsSync(resolvedFrontendPath);
      const logFileLocation = LAUNCH_LOG_PATH;

      writeLaunchLog('====================================================');
      writeLaunchLog(`[Electron] [PROD] Resolved frontend path: ${resolvedFrontendPath}`);
      writeLaunchLog(`[Electron] [PROD] Frontend file exists on disk: ${fileExists}`);
      writeLaunchLog(`[Electron] [PROD] Persistent log file: ${logFileLocation}`);
      writeLaunchLog('====================================================');

      if (!fileExists) {
        writeLaunchLog(`[Electron] [PROD] CRITICAL ERROR: Frontend file not found at: ${resolvedFrontendPath}`);
        if (fs.existsSync(process.resourcesPath)) {
          writeLaunchLog(`[Electron] Available items in process.resourcesPath (${process.resourcesPath}): ${JSON.stringify(fs.readdirSync(process.resourcesPath))}`);
        }
        showInWindowErrorPage(
          'Frontend Bundle Missing',
          `Target path: ${resolvedFrontendPath}\nAvailable resources: ${fs.existsSync(process.resourcesPath) ? JSON.stringify(fs.readdirSync(process.resourcesPath)) : 'Directory not found'}`,
          'The UI production build index.html was not found inside the application package.'
        );
      } else {
        mainWindow.loadFile(resolvedFrontendPath);
      }
    } else {
      const devUrl = 'http://localhost:3000';
      writeLaunchLog('====================================================');
      writeLaunchLog(`[Electron] [DEV] Resolved frontend URL: ${devUrl}`);
      writeLaunchLog('====================================================');
      mainWindow.loadURL(devUrl);
    }

    // 2. Visible did-fail-load handler: NEVER LEAVE A BLANK WINDOW
    mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
      writeLaunchLog(`[Electron] ERROR: Window failed to load URL: ${validatedURL} (Code: ${errorCode}, Description: ${errorDescription})`);
      showInWindowErrorPage(
        'Failed to Load Application Window',
        `Error code: ${errorCode} (${errorDescription})\nAttempted URL: ${validatedURL}`,
        'The application window encountered an error while loading the frontend files.'
      );
    });

    // 3. Allow opening DevTools in the packaged build with Ctrl+Shift+I / F12
    mainWindow.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown') return;
      if (input.key === 'F12' || (input.control && input.shift && (input.key === 'I' || input.key === 'i'))) {
        mainWindow?.webContents.toggleDevTools();
        event.preventDefault();
        return;
      }
      if (input.alt || input.meta) return;
      const key = input.key.toLowerCase();
      // Retain menu accelerators without intercepting editing or React shortcuts.
      const actions: Record<string, () => void> = {
        r: () => input.shift ? mainWindow?.webContents.reloadIgnoringCache() : mainWindow?.webContents.reload(),
        '0': () => mainWindow?.webContents.setZoomLevel(0),
        '+': () => mainWindow?.webContents.setZoomLevel(mainWindow.webContents.getZoomLevel() + 1),
        '=': () => mainWindow?.webContents.setZoomLevel(mainWindow.webContents.getZoomLevel() + 1),
        '-': () => mainWindow?.webContents.setZoomLevel(mainWindow.webContents.getZoomLevel() - 1),
        w: () => mainWindow?.close(),
        m: () => mainWindow?.minimize(),
      };
      const action = input.control && (!input.shift || ['r', '+', '='].includes(key)) ? actions[key] :
        !input.control && !input.shift && key === 'f11' ? () => mainWindow?.setFullScreen(!mainWindow.isFullScreen()) : undefined;
      if (action) { event.preventDefault(); action(); }
    });

    // Guard against unintended navigation away from local file in production
    mainWindow.webContents.on('will-navigate', (event, navigationUrl) => {
      if (app.isPackaged && !navigationUrl.startsWith('file:')) {
        console.warn(`[Electron] Blocked unintended navigation to: ${navigationUrl}`);
        event.preventDefault();
      }
    });

    // Guard DevTools: log cleanly when opened by developer and prevent hijacking
    mainWindow.webContents.on('devtools-opened', () => {
      console.log('[Electron] DevTools opened by user.');
    });

    mainWindow.once('ready-to-show', () => {
      cancelWindowDestroyTimer();
      if (savedState.isMaximized) {
        mainWindow?.maximize();
      }
      mainWindow?.show();

      // Requirement 2d: Zero-race chat opening on window recreation
      if (pendingOpenChatPeerId && mainWindow && !mainWindow.isDestroyed()) {
        const peerIdToSend = pendingOpenChatPeerId;
        pendingOpenChatPeerId = null;
        setTimeout(() => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('open-chat', { peerId: peerIdToSend });
          }
        }, 200);
      }
    });

    mainWindow.webContents.on('did-start-loading',()=>activeConversation.clear());
    mainWindow.webContents.on('did-finish-load', () => {
      if (pendingOpenChatPeerId && mainWindow && !mainWindow.isDestroyed()) {
        const peerIdToSend = pendingOpenChatPeerId;
        pendingOpenChatPeerId = null;
        setTimeout(() => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('open-chat', { peerId: peerIdToSend });
          }
        }, 250);
      }
    });

    mainWindow.on('show', () => {
      cancelWindowDestroyTimer();
    });

    // Handle window close: respect user preference (minimize to tray vs full quit)
    mainWindow.on('close', (event) => {
      if (isQuitting) return;
      if(!setupController.status().completed){app.quit();return;}

      if (closeActionPreference === 'minimize') {
        event.preventDefault();
        mainWindow?.hide();
        scheduleWindowDestroyOnHide();
      } else {
        // Preference is 'quit': terminate cleanly
        isQuitting = true;
        cancelWindowDestroyTimer();
        if (tray) {
          try {
            tray.destroy();
          } catch {}
          tray = null;
        }
        app.quit();
      }
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });
  }

  /**
   * Iterates through available os.networkInterfaces() to filter for non-internal,
   * IPv4 addresses across all network adapters (WiFi, Ethernet, Hotspot).
   * Fully non-blocking in-memory execution to eliminate event loop stalls.
   */
  let cachedLocalIp='';let cachedLocalIpTime=0;let pendingLocalIp:Promise<string>|null=null;
  function localAdapters(){
    const result:{name:string;ip:string;hasGateway:boolean;isPreferred:boolean}[]=[];
    for(const [name,addresses] of Object.entries(os.networkInterfaces()))for(const address of addresses||[]){
      if(address.family==='IPv4'&&!address.internal&&!address.address.startsWith('169.254.'))result.push({name,ip:address.address,hasGateway:false,isPreferred:!/virtual|docker|vbox|vmware|wsl|loopback/i.test(name)});
    }
    return result;
  }
  async function detectLocalNetworkIpv4():Promise<string>{
    if(cachedLocalIp&&Date.now()-cachedLocalIpTime<4000)return cachedLocalIp;
    if(pendingLocalIp)return pendingLocalIp;
    pendingLocalIp=(async()=>{
      try{
        const snapshot=await localJSON(Number(BACKEND_PORT),'/api/network/refresh',backendHttpAgent) as {ipAddress?:string;activeIp?:string};
        const ip=snapshot.ipAddress||snapshot.activeIp;
        if(ip&&net.isIPv4(ip)){cachedLocalIp=ip;cachedLocalIpTime=Date.now();return ip}
      }catch(error){writeLaunchLog('[Electron] Async backend network snapshot unavailable: '+String(error))}
      const candidates=localAdapters().sort((a,b)=>Number(b.isPreferred)-Number(a.isPreferred));
      return candidates[0]?.ip||'127.0.0.1';
    })();
    try{return await pendingLocalIp}finally{pendingLocalIp=null}
  }

  function setupIpc() {
    const trusted = (event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent) => {
      assertTrustedIpc(event,mainWindow,ownRenderer);
    };
    const handle = (channel: string, listener: (...args: any[]) => any) => ipcMain.handle(channel,(event,...args)=>{trusted(event);return listener(event,...args)});
    const on = (channel: string, listener: (...args: any[]) => any) => ipcMain.on(channel,(event,...args)=>{try{trusted(event);listener(event,...args)}catch{writeLaunchLog('[Electron] Rejected IPC event: '+channel)}});
    const chosenDirectories = new Set<string>();
    handle('get-update-state', () => updates!.snapshot());
    handle('check-for-updates', () => updates!.check());
    handle('download-update', () => updates!.download());
    handle('install-update', () => {
      if (updateConfirmation) return updateConfirmation;
      if (updates!.snapshot().phase !== 'downloaded') return updates!.snapshot();
      updateConfirmation = dialog.showMessageBox(mainWindow!, {type: 'question', title: 'Update Lymora LAN', message: 'Restart and install the update?', detail: 'Finish sending messages and files before restarting. Your conversations and settings will be kept.', buttons: ['Not now', 'Restart and install'], defaultId: 0, cancelId: 0, noLink: true})
        .then(result => result.response === 1 ? updates!.install() : updates!.snapshot()).finally(() => { updateConfirmation = null; });
      return updateConfirmation;
    });
    const validateDirectory = (request: {downloadDirectory?: unknown}) => {
      const directory=request?.downloadDirectory;
      if(directory!==undefined && directory!==null && directory!==setupController.status().downloadDirectory && !chosenDirectories.has(directory as string))throw new Error('Choose the folder using the folder picker.');
    };
    handle('choose-download-directory',async()=>{
      const result=await dialog.showOpenDialog(mainWindow!,{title:'Choose download folder',properties:['openDirectory']});
      const directory=result.canceled?null:result.filePaths[0]||null;
      if(directory)chosenDirectories.add(directory);return directory;
    });
    handle('save-setup-draft',(_event,request)=>{validateDirectory(request);return setupController.draft(request)});
    handle('update-local-preferences',(_event,request)=>{validateDirectory(request);return setupController.update(request)});
    handle('get-backend-endpoint',async()=>{if(!setupController.status().lanAccess)throw new Error('Allow local-network access first.');if(!backendEndpoint||!backendProcess)await startAuthorizedBackend();if(!backendEndpoint)throw new Error('Messaging is still starting. Please try again.');return {...backendEndpoint}});
    handle('get-setup-status',event=>{trusted(event);return setupController.status()});
    handle('get-license-status',()=>licenseController.status());
    handle('activate-license',(_event,code)=>licenseController.activate(code));
      handle('open-license-page',async()=>{await shell.openExternal('https://lymora.in/license/');return true});
    handle('get-app-build-info',event=>{trusted(event);return readBuildInfo(app.getAppPath(),app.getVersion(),app.isPackaged)});
    handle('complete-setup',async(event,request)=>{trusted(event);validateDirectory(request);const status=await setupController.authorize(request);tray?.setToolTip(APP_CONFIG.name);void updates?.check();return status});
    handle('set-notification-preference',(event,enabled)=>{trusted(event);return setupController.notifications(enabled)});
    let lastNotificationTest = 0;
    handle('test-desktop-notification',async()=>{
      if(!setupController.status().completed || !setupController.status().notifications)throw new Error('Enable desktop notifications first.');
      if(Date.now()-lastNotificationTest<10000)throw new Error('Wait a few seconds before testing again.');
      lastNotificationTest=Date.now();
      await showDesktopNotification('notification-test-'+Date.now(),APP_CONFIG.name,'Notifications are ready for incoming messages.',performance.now(),()=>restoreAndFocusWindow());
    });
    handle('open-notification-settings',async()=>{
      if(process.platform!=='win32')throw new Error('Windows notification settings are unavailable on this device.');
      await shell.openExternal('ms-settings:notifications');
    });
    handle('revoke-network-access',event=>{trusted(event);setupController.revoke();setImmediate(()=>app.quit())});
    on('quit-setup',event=>{trusted(event);app.quit()});
    handle('get-diagnostics', () => ({
      webSocket:{...notificationDiagnostics.webSocket},
      notification:{supported:Notification.isSupported(),recent:[...notificationDiagnostics.recent]},
      backendPort:BACKEND_PORT,rendererDestroyed:!mainWindow || mainWindow.isDestroyed(),
      rendererVisible:!!mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible(),
      launchLogPath:LAUNCH_LOG_PATH,
      limitation:'Electron show event is measured; visible Windows toast is NOT VERIFIED',
    }));
    handle('ping-backend', async () => {
      return await checkBackendHealth();
    });

    handle('invoke-backend', async (_event, payload: { path: string; method?: string; headers?: Record<string, string>; body?: any }) => {
      if(!setupController.status().lanAccess)return {ok:false,status:403,data:{errorMessage:'Allow local-network access in setup first.'}};
      return new Promise((resolve) => {
        payload = backendRequest(payload);
        const reqPath = payload.path;
        const method = (payload?.method || 'GET').toUpperCase();
        const bodyData = payload?.body ? (typeof payload.body === 'string' ? payload.body : JSON.stringify(payload.body)) : null;
        const longBackupRequest = reqPath === '/api/user-backup';

        const options: http.RequestOptions = {
          hostname: '127.0.0.1',
          port: parseInt(BACKEND_PORT, 10),
          path: reqPath,
          method,
          agent: backendHttpAgent,
          headers: {
            Accept: 'application/json',
            Connection: 'keep-alive',
            ...(payload?.headers || {}),
            ...authorization,
          },
          timeout: longBackupRequest ? 180000 : 6000,
        };

        if (bodyData && !options.headers!['Content-Type'] && !options.headers!['content-type']) {
          (options.headers as any)['Content-Type'] = 'application/json';
        }
        if (bodyData) {
          (options.headers as any)['Content-Length'] = Buffer.byteLength(bodyData);
        }

        const req = http.request(options, (res) => {
          let rawData = '';
          res.on('data', (chunk) => { rawData += chunk; });
          res.on('end', () => {
            let parsed = rawData;
            try {
              parsed = JSON.parse(rawData);
            } catch {}
            const ok = (res.statusCode || 500) >= 200 && (res.statusCode || 500) < 300;
            resolve({
              ok,
              status: res.statusCode || 500,
              statusText: res.statusMessage || '',
              data: parsed,
            });
          });
        });

        const requestDeadline=setTimeout(()=>req.destroy(new Error('Backend request deadline exceeded')),longBackupRequest?180000:6000);
        req.once('close',()=>clearTimeout(requestDeadline));
        req.on('error', (err) => {
          resolve({ ok: false, status: 0, statusText: err.message, error: err.message });
        });

        req.on('timeout', () => {
          req.destroy();
          resolve({ ok: false, status: 408, statusText: 'Request timeout', error: 'Request timeout' });
        });

        if (bodyData) {
          req.write(bodyData);
        }
        req.end();
      });
    });

    handle('get-local-ip', () => {
      return detectLocalNetworkIpv4();
    });

    handle('get-hostname', () => {
      const host = os.hostname() || process.env.COMPUTERNAME || process.env.HOSTNAME || '';
      if (host && !host.includes('127.0.0.1') && !/^\d+$/.test(host)) {
        return host;
      }
      return 'DESKTOP-LAN';
    });

    handle('get-all-adapters', async () => {
      try{return await localJSON(Number(BACKEND_PORT),'/api/network/adapters',backendHttpAgent)}catch{return localAdapters()}
    });

    handle('get-network-interfaces', () => {
      return os.networkInterfaces();
    });

    handle('get-backend-status', () => {
      return {
        isProcessRunning: (backendProcess !== null && !backendProcess.killed) || isBackendReused,
        isReused: isBackendReused,
        port: BACKEND_PORT,
        healthUrl: HEALTH_URL,
      };
    });

    handle('test-tcp-connection', async (_event, payload: { host: string; port: number; timeoutMs?: number }) => {
      if(!setupController.status().lanAccess)throw new Error('Allow local-network access first.');
      if(!payload || typeof payload.host!=='string' || net.isIP(payload.host)===0 || !Number.isInteger(payload.port) || payload.port<1 || payload.port>65535)throw new Error('Choose a valid device address and port.');
      const host = payload.host;
      const port = payload?.port || 8889;
      const timeoutMs = Math.min(Math.max(payload?.timeoutMs || 2500, 500), 5000);

      return new Promise((resolve) => {
        const startTime = Date.now();
        const socket = new net.Socket();
        let isSettled = false;

        // Strict timer: Node.js net.Socket.setTimeout does NOT cancel socket.connect()
        // so an active timer is strictly required to avoid Windows 45-second SYN retries
        const timer = setTimeout(() => {
          if (isSettled) return;
          isSettled = true;
          try {
            socket.destroy();
          } catch {}
          resolve({
            success: false,
            host,
            port,
            latencyMs: timeoutMs,
            error: `Connection timed out after ${timeoutMs}ms. Target peer did not respond. Check if Windows Firewall is blocking incoming TCP ${port} on ${host}, or if Wi-Fi client isolation is active.`,
            code: 'ETIMEDOUT',
            message: `Delivery timed out: No SYN-ACK received on TCP ${port}`,
          });
        }, timeoutMs);

        socket.on('connect', () => {
          if (isSettled) return;
          isSettled = true;
          clearTimeout(timer);
          const latencyMs = Math.max(1, Date.now() - startTime);
          try {
            socket.destroy();
          } catch {}
          resolve({
            success: true,
            host,
            port,
            latencyMs,
            error: null,
            code: 'OK',
            message: `TCP port ${port} open and reachable (${latencyMs}ms)`,
          });
        });

        socket.on('timeout', () => {
          if (isSettled) return;
          isSettled = true;
          clearTimeout(timer);
          try {
            socket.destroy();
          } catch {}
          resolve({
            success: false,
            host,
            port,
            latencyMs: timeoutMs,
            error: `Connection timed out after ${timeoutMs}ms. Target peer did not respond. Check if Windows Firewall is blocking incoming TCP ${port} on ${host}, or if Wi-Fi client isolation is active.`,
            code: 'ETIMEDOUT',
            message: `Delivery timed out: No SYN-ACK received on TCP ${port}`,
          });
        });

        socket.on('error', (err: any) => {
          if (isSettled) return;
          isSettled = true;
          clearTimeout(timer);
          try {
            socket.destroy();
          } catch {}
          let advice = '';
          if (err.code === 'ECONNREFUSED') {
            advice = `Connection refused: Target machine is online, but no application is listening on TCP port ${port}. Ensure Lymora Messenger backend is running on ${host}.`;
          } else if (err.code === 'EHOSTUNREACH' || err.code === 'ENETUNREACH') {
            advice = `Host/Network unreachable: The IP ${host} is on a different subnet or not reachable from this machine's network interface.`;
          } else {
            advice = err.message || 'TCP socket error';
          }
          resolve({
            success: false,
            host,
            port,
            latencyMs: Date.now() - startTime,
            error: advice,
            code: err.code || 'ERR_SOCKET',
            message: advice,
          });
        });

        try {
          socket.connect(port, host);
        } catch (dialErr: any) {
          if (!isSettled) {
            isSettled = true;
            resolve({
              success: false,
              host,
              port,
              latencyMs: 0,
              error: dialErr.message,
              code: 'ERR_DIAL',
              message: dialErr.message,
            });
          }
        }
      });
    });

    handle('set-title-bar-theme', (_event, theme: 'light' | 'dark') => {
      // The trusted IPC wrapper validates the sender; this helper validates the value.
      const chrome = windowChromeOptions(process.platform, theme);
      if (chrome.titleBarOverlay && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setTitleBarOverlay(chrome.titleBarOverlay);
      }
      windowTheme = theme;
    });

    handle('is-maximized', () => mainWindow?.isMaximized() ?? false);

    handle('toggle-maximize', () => {
      if (!mainWindow) return false;
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
        return false;
      } else {
        mainWindow.maximize();
        return true;
      }
    });

    handle('minimize-window', () => {
      mainWindow?.minimize();
      return true;
    });

    handle('restore-window', () => {
      if (mainWindow?.isMinimized()) {
        mainWindow.restore();
      } else {
        mainWindow?.show();
      }
      mainWindow?.focus();
      return true;
    });

    handle('close-window', () => {
      mainWindow?.close();
      return true;
    });

    on('set-active-conversation',(event,peerIds:unknown)=>{
      if(event.sender!==mainWindow?.webContents)return;
      activeConversation.clear();
      if(Array.isArray(peerIds))for(const id of peerIds.slice(0,32))if(typeof id==='string'&&id.length<256)activeConversation.add(id);
    });

    on('minimize-to-tray', () => {
      mainWindow?.hide();
      scheduleWindowDestroyOnHide();
    });

    on('set-close-action', (_event, action: 'minimize' | 'quit') => {
      if (action === 'minimize' || action === 'quit') {
        closeActionPreference = action;
        console.log(`[Electron] Close window behavior updated to: ${action}`);
      }
    });

    on('show-notification', (_event, payload: { title: string; body: string; peerId?: string }) => {
      if(!setupController.status().completed || !setupController.status().notifications || _event.sender!==mainWindow?.webContents)return;
      if(!payload || typeof payload.title!=='string' || typeof payload.body!=='string' || payload.title.length>256 || payload.body.length>4096)throw new Error('Invalid notification.');
      if (Notification.isSupported()) {
        void showDesktopNotification('renderer-notification-'+Date.now(),payload.title || APP_CONFIG.name,payload.body || 'New message received',performance.now(),()=>restoreAndFocusWindow(payload.peerId)).catch(()=>{});
      }
    });

    on('set-tray-memory-reclaim', (_event, delayMs: number) => {
      if(!Number.isFinite(delayMs) || delayMs<0 || delayMs>86400000)throw new Error('Invalid tray delay.');
      trayMemoryReclaimDelayMs = delayMs;
      console.log(`[Electron] Tray memory reclaim delay set to: ${trayMemoryReclaimDelayMs}ms`);
    });

    handle('get-tray-memory-reclaim', () => trayMemoryReclaimDelayMs);

    handle('get-pending-chat', () => {
      const pid = pendingOpenChatPeerId;
      pendingOpenChatPeerId = null;
      return pid;
    });

    on('set-badge-count', (_event, count: number) => {
      if(!Number.isSafeInteger(count) || count<0)throw new Error('Invalid badge count.');
      unreadMessageCount = count;
      if (app.setBadgeCount) {
        app.setBadgeCount(count);
      }
    });

    handle('fix-firewall-elevation', async (event) => {
      trusted(event);
      if(!setupController.status().lanAccess)throw new Error('Allow local-network access first.');
      if (process.platform !== 'win32') return { success: true };
      try {
        const tmpBat = path.join(os.tmpdir(), `lymora-firewall-${Date.now()}.bat`);
        const backendPath=backendProcess?.spawnfile||path.resolve(app.isPackaged?path.join(process.resourcesPath,'backend'):path.join(__dirname,'../../backend-go'),'messenger-backend.exe');
        if(!fs.existsSync(backendPath))throw new Error('The backend executable could not be located.');
        const batContent = `@echo off\r\n` +
          `netsh advfirewall firewall delete rule name="${APP_CONFIG.name} TCP Messaging" >nul 2>&1\r\n` +
          `netsh advfirewall firewall delete rule name="${APP_CONFIG.name} UDP Discovery" >nul 2>&1\r\n` +
          `netsh advfirewall firewall add rule name="${APP_CONFIG.name} TCP Messaging" dir=in action=allow protocol=TCP program="${backendPath}" profile=private remoteip=LocalSubnet\r\nif errorlevel 1 exit /b 1\r\n` +
          `netsh advfirewall firewall add rule name="${APP_CONFIG.name} UDP Discovery" dir=in action=allow protocol=UDP program="${backendPath}" profile=private remoteip=LocalSubnet\r\nif errorlevel 1 exit /b 1\r\n` +
          `del "%~f0"\r\n`;
        fs.writeFileSync(tmpBat, batContent);
        (await runCommand(`powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$firewallProcess = Start-Process -FilePath '${tmpBat.replace(/'/g,"''")}' -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $firewallProcess.ExitCode"`, { stdio: 'ignore', timeout: 120000 }));
        return { success: true };
      } catch (err: any) {
        console.error('[Electron] Failed to trigger firewall elevation:', err);
        return { success: false, error: err.message };
      }
    });

    // Requirement 10: Process Working Set and Memory Instrumentation
    handle('get-process-metrics', async () => {
      const metrics = app.getAppMetrics();
      let totalWorkingSetKB = 0;
      let totalPeakWorkingSetKB = 0;

      interface ProcessReportItem {
        pid: number;
        type: string;
        workingSetMB: number;
        peakWorkingSetMB: number;
        cpuPercent: number;
      }

      const processes: ProcessReportItem[] = metrics.map((m) => {
        const wsKB = m.memory.workingSetSize || 0;
        const peakKB = m.memory.peakWorkingSetSize || 0;
        totalWorkingSetKB += wsKB;
        totalPeakWorkingSetKB += peakKB;
        let friendlyType = m.type as string;
        if (m.type === 'Browser') friendlyType = 'Main Process (Electron/Node)';
        else if (m.type === 'Tab') friendlyType = 'Renderer Process (UI Window)';
        else if (m.type === 'GPU') friendlyType = 'GPU Process (Compositor)';
        else if (m.type === 'Utility') friendlyType = 'Utility Process (Network/Audio)';

        return {
          pid: m.pid,
          type: friendlyType,
          workingSetMB: +(wsKB / 1024).toFixed(1),
          peakWorkingSetMB: +(peakKB / 1024).toFixed(1),
          cpuPercent: +((m.cpu?.percentCPUUsage || 0)).toFixed(1),
        };
      });

      // Query Go backend runtime memory
      let backendWorkingSetMB: number | null = null;
      let backendGoroutines: number | null = null;
      try {
        const memResp = await new Promise<any>((resolve) => {
          const req = http.get(`http://127.0.0.1:${BACKEND_PORT}/api/metrics/memory`, { agent: backendHttpAgent, timeout: 1200, headers: authorization }, (res) => {
            let data = '';
            res.on('data', (c) => { data += c; });
            res.on('end', () => {
              try { resolve(JSON.parse(data)); } catch { resolve(null); }
            });
          });
          req.on('error', () => resolve(null));
        });
        if (memResp) {
          backendWorkingSetMB = +(memResp.sysMB || memResp.allocMB || 0).toFixed(1);
          backendGoroutines = memResp.goroutines || 0;
        }
      } catch {}

      const backendPid = backendProcess?.pid || 0;
      processes.push({
        pid: backendPid,
        type: 'Go Backend (messenger-backend.exe)',
        workingSetMB: backendWorkingSetMB,
        peakWorkingSetMB: null,
        cpuPercent: null,
      });

      const totalRAMMB = backendWorkingSetMB === null ? null : +(totalWorkingSetKB / 1024 + backendWorkingSetMB).toFixed(1);

      return {
        totalRAMMB,
        electronTotalMB: +(totalWorkingSetKB / 1024).toFixed(1),
        backendRAMMB: backendWorkingSetMB,
        backendMetricSource: "Go runtime Sys; not OS working set",
        backendGoroutines,
        processes,
        backgroundThrottling: false,
        windowDestroyedInTray: mainWindow === null || mainWindow.isDestroyed(),
      };
    });
  }

  const activeConversation = new Set<string>();
  const notificationGate = new NotificationGate();
  const activeNotifications = new Map<string,Notification>();
  let unreadMessageCount = 0;
  let mainWs: WebSocket | null = null;
  let mainWsReconnect: ReturnType<typeof setTimeout> | null = null;
  const notificationDiagnostics = {
    webSocket:{url:`ws://127.0.0.1:${BACKEND_PORT}/ws`,protocol:'STOMP 1.2',library:'ws',constructorAvailable:typeof WebSocket === 'function',nativeConstructorAvailable:typeof Reflect.get(globalThis, 'WebSocket') === 'function',state:'not-started',lastError:''},
    recent:[] as Array<{eventId:string;stage:string;durationMs:number;detail:string}>,
  };
  const diagnosticHttpAgent=new http.Agent({keepAlive:true,maxSockets:2,maxFreeSockets:1});
  function reportMainObservation(eventId:string,stage:string,started:number,detail='') {
    const entry={eventId,stage,durationMs:Math.max(0,performance.now()-started),detail};
    notificationDiagnostics.recent.push(entry);if(notificationDiagnostics.recent.length>20)notificationDiagnostics.recent.shift();
    // Persist lifecycle/error evidence in packaged apps, without message contents.
    writeLaunchLog('[Notifications] '+JSON.stringify(entry));
    const body=JSON.stringify({...entry,source:'electron-main'});
    const req=http.request({hostname:'127.0.0.1',port:Number(BACKEND_PORT),path:'/api/diagnostics/events',method:'POST',agent:diagnosticHttpAgent,timeout:1500,headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),...authorization}},res=>res.resume());
    req.on('error',()=>{});req.on('timeout',()=>req.destroy());req.end(body);
  }

  function connectMainWebSocket() {
    if(!setupController.status().lanAccess)return;
    if (isQuitting) return;
    if (mainWsReconnect) clearTimeout(mainWsReconnect);
    mainWsReconnect = null;
    if (mainWs) {
      const previous = mainWs;
      mainWs = null;
      try {
        previous.close();
      } catch {}
      mainWs = null;
    }

    const wsUrl = `ws://127.0.0.1:${BACKEND_PORT}/ws`;
    notificationDiagnostics.webSocket.state="connecting";
    try {
      const ws = new WebSocket(wsUrl, {perMessageDeflate:false,headers:authorization});
      const frames = new NotificationFrames();
      let lastFrame = Date.now();
      const heartbeat = setInterval(()=>{if(mainWs!==ws||ws.readyState!==WebSocket.OPEN)return;if(Date.now()-lastFrame>35000){ws.terminate();return;}ws.send('\n');},10000);
      heartbeat.unref();
      ws.on('close',()=>clearInterval(heartbeat));
      mainWs = ws;

      ws.onopen = () => {
        if (mainWs !== ws) return;
        notificationDiagnostics.webSocket.state='open';
        writeLaunchLog('[Notifications] Local WebSocket connected.');
        ws.send("CONNECT\naccept-version:1.2\nheart-beat:10000,10000\n\n\0");
      };

      ws.onmessage = (event: WebSocket.MessageEvent) => {
        if (mainWs !== ws) return;
        const receivedAt=performance.now();
        const raw = typeof event.data === 'string' ? event.data : event.data?.toString() || '';
        lastFrame=Date.now();
        const messages=frames.push(raw);
        if(frames.connected&&notificationDiagnostics.webSocket.state!=='stomp-connected') {
          notificationDiagnostics.webSocket.state='stomp-connected';
          ws.send("SUBSCRIBE\nid:sub-main-messages\ndestination:/topic/messages\n\n\0");
          writeLaunchLog('[Notifications] Subscribed to incoming messages.');
        }
        for(const message of messages){
          try{handleMainProcessIncomingMessage(message,receivedAt)}
          catch(error){reportMainObservation(message.diagnosticId||message.id,'notification_failed',receivedAt,error instanceof Error?error.message:String(error))}
        }
      };

      ws.onerror = (event) => {
        if (mainWs === ws) {
          notificationDiagnostics.webSocket.lastError=event.message || 'WebSocket error';
          writeLaunchLog('[Notifications] Local WebSocket error: '+notificationDiagnostics.webSocket.lastError);
        }
      };
      ws.onclose = () => {
        if (mainWs !== ws) return;
        notificationDiagnostics.webSocket.state='closed';
        writeLaunchLog('[Notifications] Local WebSocket closed; reconnecting.');
        mainWs = null;
        if (!isQuitting) mainWsReconnect = setTimeout(connectMainWebSocket, 2000);
      };
    } catch(e:any) {
      notificationDiagnostics.webSocket.state='failed';
      notificationDiagnostics.webSocket.lastError=e.message;
      writeLaunchLog('[Notifications] Local WebSocket failed: '+e.message);
      if (!isQuitting) mainWsReconnect = setTimeout(connectMainWebSocket, 2000);
    }
  }

  function showDesktopNotification(id:string,title:string,body:string,receivedAt:number,onClick:()=>void):Promise<void> {
    if(!Notification.isSupported()){
      reportMainObservation(id,'notification_unsupported',receivedAt);
      return Promise.reject(new Error('Windows notifications are unavailable. Open Windows notification settings.'));
    }
    return new Promise((resolve,reject)=>{
      let notification: Notification;
      try{notification=new Notification({...desktopNotificationOptions(title,body,process.platform),icon:getAppIcon()});}
      catch(error){reportMainObservation(id,'notification_failed',receivedAt,'Notification construction failed');reject(error);return;}
      activeNotifications.set(id,notification);
      let accepted=false;
      const release=()=>{activeNotifications.delete(id);clearTimeout(retention);clearTimeout(acceptance);};
      const retention=setTimeout(release,120000);retention.unref();
      const acceptance=setTimeout(()=>{reportMainObservation(id,'notification_unconfirmed',receivedAt,'No Windows acceptance event within five seconds.');reject(new Error('Windows did not confirm the notification. Check Windows notification settings.'));},5000);acceptance.unref();
      notification.on('close',()=>{release();if(!accepted)reject(new Error('Windows closed the notification before confirming it.'));});
      notification.on('failed',(_event,error)=>{release();reportMainObservation(id,'notification_failed',receivedAt,String(error));reject(new Error('Windows could not show the notification. Check Windows notification settings.'));});
      notification.on('show',()=>{accepted=true;clearTimeout(acceptance);reportMainObservation(id,'notification_shown',receivedAt,'Windows accepted the toast; banner visibility depends on Windows notification and Do not disturb settings.');resolve();});
      notification.on('click',onClick);
      try{notification.show();reportMainObservation(id,'notification_show_requested',receivedAt);}
      catch(error){release();reportMainObservation(id,'notification_failed',receivedAt,'Notification construction/show failed');reject(error);}
    });
  }

  function handleMainProcessIncomingMessage(msg: IncomingNotification, receivedAt=performance.now()) {
    const eventId=msg.diagnosticId || msg.id;
    reportMainObservation(eventId,'main_ui_received',receivedAt,'local WebSocket callback -> parsed');
    if(!setupController.status().completed || !setupController.status().notifications){
      reportMainObservation(eventId,'notification_suppressed',receivedAt,'desktop notifications are disabled or setup is incomplete');
      return;
    }
    const isUnfocused = !mainWindow || mainWindow.isDestroyed() || !mainWindow.isFocused() || !mainWindow.isVisible() || mainWindow.isMinimized();

    const decision=notificationGate.decide(msg);
    if(decision!=='notify'){
      reportMainObservation(eventId,'notification_suppressed',receivedAt,'duplicate message event');
      return;
    }
    const conversation = msg.groupId ? 'group:'+msg.groupId : msg.senderPeerId || msg.from;
    const preferences=setupController.status();
    if (preferences.mutedConversationIds?.includes(conversation) || (!msg.groupId && preferences.mutedConversationIds?.includes(msg.from))) {
      reportMainObservation(eventId,'notification_suppressed',receivedAt,'conversation notifications are muted');
      return;
    }
    if (isQuietHoursActive(preferences.quietHours)) {
      reportMainObservation(eventId,'notification_suppressed',receivedAt,'quiet hours are active');
      return;
    }
    // A focused chat still gets a toast; only unseen messages add unread badges.
    if (isUnfocused || !activeConversation.has(conversation)) {
      unreadMessageCount++;
      try{
        if (app.setBadgeCount) app.setBadgeCount(unreadMessageCount);
        if (mainWindow && !mainWindow.isDestroyed()) mainWindow.flashFrame(true);
      }catch{reportMainObservation(eventId,'notification_badge_failed',receivedAt,'Taskbar update failed; desktop notification will still be requested.');}
    }

    if (Notification.isSupported()) {
      reportMainObservation(eventId,'notification_created',receivedAt);
      const senderName = msg.groupId ? `${msg.groupName || 'Group'} · ${msg.displayName || msg.from}` : msg.displayName || msg.from || 'LAN Peer';
      const bodyText = msg.fileAttachment ? `File: ${msg.fileAttachment.name}` : msg.body && typeof msg.body === 'string'
        ? (msg.body.length > 80 ? msg.body.substring(0, 77) + '...' : msg.body)
        : 'New message received';

      void showDesktopNotification(eventId,senderName,bodyText,receivedAt,() => {
        const peerId = msg.groupId ? 'group:'+msg.groupId : msg.senderPeerId || msg.from;
        restoreAndFocusWindow(peerId);
      }).catch(()=>{});
    } else {reportMainObservation(eventId,'notification_unsupported',receivedAt);}
  }

  // App lifecycle
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    // Set AppUserModelId to match electron-builder appId for Windows desktop notifications
    app.setAppUserModelId('in.lymora.lan');
    app.setName(APP_CONFIG.name);
    const buildInfo = readBuildInfo(app.getAppPath(), app.getVersion(), app.isPackaged);
    const updatesSupported = app.isPackaged && process.platform === 'win32' && buildInfo.channel === 'release' && !process.env.PORTABLE_EXECUTABLE_FILE && fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'));
    autoUpdater.logger = null;
    updates = new UpdateController(autoUpdater, app.getVersion(), updatesSupported, version => {
      if (!setupController.status().completed || !setupController.status().notifications || !Notification.isSupported()) return;
      const notification = new Notification({title: 'Lymora update available', body: `Version ${version} is available. Open Lymora to review and download it.`, icon: getAppIcon()});
      notification.on('click', async () => {
        try {
          await restoreAndFocusWindow();
          const contents = mainWindow?.webContents;
          if (contents?.isLoading()) contents.once('did-finish-load', () => contents.send('open-updates'));
          else contents?.send('open-updates');
        } catch { /* The update badge remains available when the window is reopened. */ }
      });
      notification.on('failed', () => {});
      notification.show();
    }, async () => {
      isQuitting = true;
      if (mainWsReconnect) clearTimeout(mainWsReconnect);
      mainWs?.close(); mainWs = null;
      await killBackendProcess();
      quitCleanupFinished = true;
    });
    updates.subscribe(state => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('update-state', state); });


    // Requirement 3c: Reset connection pool when system resumes from sleep
    powerMonitor.on('resume', () => {
      if(!setupController.status().completed||!setupController.status().lanAccess)return;
      console.log('[Electron] System resumed from sleep: resetting connection pool.');
      try {
        const resetReq = http.request({
          hostname: '127.0.0.1',
          port: parseInt(BACKEND_PORT, 10),
          path: '/api/connections/reset',
          headers: authorization,
          method: 'POST',
          timeout: 2000,
        });
        resetReq.on('error', () => {});
        resetReq.end();
      } catch {}
    });
    installRendererAccess(session.defaultSession,()=>mainWindow,ownRenderer,()=>setupController.status().lanAccess,localToken,()=>BACKEND_PORT);
    session.defaultSession.on('will-download',(event,item,contents)=>{
      if(contents!==mainWindow?.webContents || !ownRenderer(contents.getURL()) || !setupController.status().completed){event.preventDefault();return;}
      item.setSaveDialogOptions({defaultPath:downloadDefault(setupController.status().downloadDirectory,item.getFilename())});
    });
    // Configure Content-Security-Policy
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self' file: data: blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; " +
            "connect-src 'self' http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:* http://localhost:3000 ws://localhost:3000; " +
            "script-src 'self' file:; " +
            "style-src 'self' file: 'unsafe-inline'; " +
            "img-src 'self' file: data: blob:;"
          ],
        },
      });
    });

    // In packaged mode, intercept any accidental root-relative file requests (e.g. file:///C:/_next/...)
    // and seamlessly resolve them relative to process.resourcesPath/frontend/
    if (app.isPackaged) {
      session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
        const url = details.url;
        if (url.startsWith('file:') && url.includes('/_next/')) {
          const frontendPrefix = path.join(process.resourcesPath, 'frontend').replace(/\\/g, '/');
          if (!url.includes(frontendPrefix)) {
            const nextIdx = url.indexOf('/_next/');
            const relPath = url.substring(nextIdx + 1);
            const targetPath = path.join(process.resourcesPath, 'frontend', relPath).replace(/\\/g, '/');
            const redirectedUrl = (process.platform === 'win32' ? 'file:///' : 'file://') + targetPath;
            console.log(`[Electron] Seamlessly redirected root asset: ${url} -> ${redirectedUrl}`);
            return callback({ redirectURL: redirectedUrl });
          }
        }
        callback({});
      });
    }

    session.defaultSession.setPermissionRequestHandler((contents,permission,callback,details)=>callback(setupController.permission(permission,contents===mainWindow?.webContents && ownRenderer(details.requestingUrl))));
    session.defaultSession.setPermissionCheckHandler((contents,permission,origin,details)=>setupController.permission(permission,contents===mainWindow?.webContents && ownRenderer(details.requestingUrl||origin)));
    setupIpc();
    createTray();

    await createWindow();
    if (updatesSupported) {
      updateStartupTimer = setTimeout(() => { if (setupController.status().completed) void updates!.check(); }, 15000);
      updateStartupTimer.unref();
      updateInterval = setInterval(() => { if (setupController.status().completed) void updates!.check(); }, 6 * 60 * 60 * 1000);
      updateInterval.unref();
    }
    if(setupController.status().completed && setupController.status().lanAccess) {
      void startAuthorizedBackend().catch(error=>writeLaunchLog('[Electron] Authorized backend startup failed: '+String(error)));
    }

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      } else {
        mainWindow?.show();
      }
    });
  });

  let quitCleanupStarted = false;
  let quitCleanupFinished = false;
  app.on('before-quit', (event) => {
    if (quitCleanupFinished) return;
    event.preventDefault();
    if (quitCleanupStarted) return;
    quitCleanupStarted = true;
    isQuitting = true;
    if (mainWsReconnect) clearTimeout(mainWsReconnect);
    const closingSocket = mainWs;
    mainWs = null;
    closingSocket?.close();
    // Await the converted async command before Electron exits. The existing
    // force-kill policy remains; graceful Go BYE/flush/join belongs to 3C.
    void killBackendProcess().finally(() => { quitCleanupFinished = true; app.quit(); });
  });

  app.on('will-quit', () => {
    if (updateStartupTimer) clearTimeout(updateStartupTimer);
    if (updateInterval) clearInterval(updateInterval);
    killBackendProcess();
  });

  app.on('window-all-closed', () => {
    // Requirement 2a: When window is destroyed to free RAM in tray, do NOT kill backend or quit!
    if (isQuitting) {
      killBackendProcess();
      if (process.platform !== 'darwin') {
        app.quit();
      }
    }
  });

  process.on('SIGINT', () => {
    void killBackendProcess().finally(() => process.exit(0));
  });

  process.on('SIGTERM', () => {
    void killBackendProcess().finally(() => process.exit(0));
  });


}
