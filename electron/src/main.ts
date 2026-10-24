import { app, BrowserWindow, ipcMain, Tray, Menu, session, dialog, Notification, nativeImage, screen, powerMonitor } from 'electron';
import * as path from 'path';
import * as http from 'http';
import * as net from 'net';
import * as dgram from 'dgram';
import { spawn, ChildProcess, execSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import WebSocket from 'ws';

let mainWindow: BrowserWindow | null = null;
let backendProcess: ChildProcess | null = null;
let isBackendReused = false;
let tray: Tray | null = null;
let isQuitting = false;
let closeActionPreference: 'minimize' | 'quit' = 'minimize';

const APP_CONFIG = JSON.parse(fs.readFileSync(app.isPackaged ? path.join(process.resourcesPath,'app-config.json') : path.resolve(__dirname,'../../backend-go/app-config.json'),'utf8'));
const LAUNCH_LOG_PATH = path.join(app.getPath('appData'),APP_CONFIG.name,'launch.log');
const BACKEND_PORT = '8085';
const HEALTH_URL = `http://127.0.0.1:${BACKEND_PORT}/api/health`;
const IS_DEV = process.env.NODE_ENV !== 'production' && !app.isPackaged;

/**
 * Shared persistent HTTP keep-alive Agent for all communication with 127.0.0.1:8085.
 * Reuses a small pool of persistent TCP sockets to eliminate ephemeral local port churn
 * and avoid Windows TIME_WAIT socket exhaustion and application hangs.
 */
const backendHttpAgent = new http.Agent({
  keepAlive: true,
  maxSockets: 6,
  maxFreeSockets: 4,
  keepAliveMsecs: 60000,
  timeout: 30000,
});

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
      const req = http.get(HEALTH_URL, { agent: backendHttpAgent, headers: { Connection: 'keep-alive' } }, (res) => {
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
   * Tests whether a specific TCP port is currently occupied.
   */
  function isPortInUse(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      const server = net.createServer();
      server.once('error', (err: any) => {
        if (err.code === 'EADDRINUSE') {
          resolve(true);
        } else {
          resolve(false);
        }
      });
      server.once('listening', () => {
        server.close(() => resolve(false));
      });
      server.listen(port, '0.0.0.0');
    });
  }

  /**
   * Tests whether a specific UDP port is currently occupied.
   */
  function isUdpPortInUse(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      const socket = dgram.createSocket('udp4');
      socket.once('error', (err: any) => {
        if (err.code === 'EADDRINUSE') {
          resolve(true);
        } else {
          resolve(false);
        }
      });
      socket.once('listening', () => {
        socket.close(() => resolve(false));
      });
      try {
        socket.bind(port, '0.0.0.0');
      } catch {
        resolve(true);
      }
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
  async function initBackend(): Promise<void> {
    writeLaunchLog('----------------------------------------------------');
    writeLaunchLog('[Electron] Initializing native Go backend lifecycle...');

    // 1. Check if backend is already up and healthy (e.g. running via earlier instance)
    const initialHealth = await checkBackendHealth();
    if (initialHealth.ok) {
      writeLaunchLog(`[Electron] Detected active healthy Go backend on port ${BACKEND_PORT}. Reusing existing instance.`);
      isBackendReused = true;
      return;
    }

    // 2. Pre-flight check on ports 8085, 8888, 8889
    let port8085Busy = await isPortInUse(8085);
    let port8888Busy = await isUdpPortInUse(8888);
    let port8889Busy = await isPortInUse(8889);

    writeLaunchLog(`[Electron] Pre-flight port audit: HTTP 8085: ${port8085Busy ? 'BUSY' : 'FREE'}, UDP 8888: ${port8888Busy ? 'BUSY' : 'FREE'}, TCP 8889: ${port8889Busy ? 'BUSY' : 'FREE'}`);

    if (port8085Busy || port8888Busy || port8889Busy) {
      // Re-verify with a short retry in case the process was just starting up
      await new Promise((r) => setTimeout(r, 800));
      const retryHealth = await checkBackendHealth();
      if (retryHealth.ok) {
        writeLaunchLog(`[Electron] Go backend became healthy on retry. Reusing instance.`);
        isBackendReused = true;
        return;
      }

      // Stale or deadlocked process holding the ports - automatically self-heal and terminate lingering orphans
      writeLaunchLog('[Electron] Stale or unhealthily bound ports detected. Self-healing by terminating lingering zombie backend processes...');
      try {
        if (process.platform === 'win32') {
          try { execSync('taskkill /F /IM messenger-backend.exe', { stdio: 'ignore' }); } catch {}
        } else {
          try { execSync('pkill -9 -f messenger-backend', { stdio: 'ignore' }); } catch {}
        }
      } catch {}

      // Wait briefly for OS socket buffers to release
      await new Promise((r) => setTimeout(r, 800));

      port8085Busy = await isPortInUse(8085);
      port8888Busy = await isUdpPortInUse(8888);
      port8889Busy = await isPortInUse(8889);
      writeLaunchLog(`[Electron] Post-cleanup port status: HTTP 8085: ${port8085Busy ? 'BUSY' : 'FREE'}, UDP 8888: ${port8888Busy ? 'BUSY' : 'FREE'}, TCP 8889: ${port8889Busy ? 'BUSY' : 'FREE'}`);
    }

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
      return;
    }

    writeLaunchLog(`[Electron] Spawning Go backend child process: ${binPath}`);

    try {
      const userDataDir = app.getPath('userData');
      const dataDir = path.join(userDataDir, 'data');
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }

      backendProcess = spawn(binPath, [], {
        cwd: path.dirname(binPath),
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: false,
        env: {
          ...process.env,
          HTTP_PORT: BACKEND_PORT,
          DATA_DIR: dataDir,
        },
      });

      writeLaunchLog(`[Electron] Backend child process spawned successfully with PID: ${backendProcess.pid}`);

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
        backendProcess = null;
      });

      backendProcess.on('error', (err) => {
        writeLaunchLog(`[Electron] Failed to start backend child process: ${err.message}`);
      });
    } catch (spawnErr: any) {
      writeLaunchLog(`[Electron] Exception spawning backend: ${spawnErr.message}`);
    }
  }

  /**
   * Forcibly kills the backend child process and its entire process tree.
   * Uses taskkill /T /F on Windows and SIGKILL process-group kill on POSIX.
   */
  function killBackendProcess() {
    if (isBackendReused) {
      return;
    }

    if (backendProcess && backendProcess.pid) {
      const pid = backendProcess.pid;
      writeLaunchLog(`[Electron] Forcibly terminating backend process tree (PID: ${pid})...`);
      try {
        if (process.platform === 'win32') {
          try {
            execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
          } catch {}
          try {
            execSync(`taskkill /F /IM messenger-backend.exe`, { stdio: 'ignore' });
          } catch {}
        } else {
          try {
            process.kill(-pid, 'SIGKILL');
          } catch {
            try {
              backendProcess.kill('SIGKILL');
            } catch {}
          }
        }
      } catch (err: any) {
        writeLaunchLog(`[Electron] Error during backend cleanup: ${err.message}`);
      } finally {
        backendProcess = null;
      }
    }
  }

  /**
   * Robust application icon resolver for Window and System Tray.
   * Traverses all possible disk locations in development and packaged modes,
   * with a guaranteed crisp in-memory RGBA fallback if files are not found.
   */
  function getAppIcon(): Electron.NativeImage {
    const candidates = [
      path.join(process.resourcesPath, 'resources', 'tray-icon.png'),
      path.join(process.resourcesPath, 'tray-icon.png'),
      path.join(process.resourcesPath, 'resources', 'icon.png'),
      path.join(process.resourcesPath, 'icon.png'),
      path.join(app.getAppPath(), 'resources', 'tray-icon.png'),
      path.join(app.getAppPath(), 'resources', 'icon.png'),
      path.join(__dirname, '../resources/tray-icon.png'),
      path.join(__dirname, '../resources/icon.png'),
      path.join(process.cwd(), 'electron', 'resources', 'tray-icon.png'),
      path.join(process.cwd(), 'electron', 'resources', 'icon.png'),
    ];

    for (const c of candidates) {
      try {
        if (fs.existsSync(c)) {
          const img = nativeImage.createFromPath(c);
          if (!img.isEmpty()) {
            return img;
          }
        }
      } catch {}
    }

    // High-contrast 32x32 RGBA emerald chat bubble in-memory fallback
    const size = 32;
    const buffer = Buffer.alloc(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const dx = x - 16;
        const dy = y - 16;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist <= 14) {
          // Emerald Green (#10B981)
          buffer[idx] = 16;
          buffer[idx + 1] = 185;
          buffer[idx + 2] = 129;
          buffer[idx + 3] = 255;
        } else {
          buffer[idx + 3] = 0;
        }
      }
    }
    return nativeImage.createFromBuffer(buffer, { width: size, height: size });
  }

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

    const appIcon = getAppIcon();
    tray = new Tray(appIcon);
    tray.setToolTip(`${APP_CONFIG.name} (Active)`);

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
      titleBarStyle: 'default',
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false,
        webSecurity: false,
        allowRunningInsecureContent: true,
        backgroundThrottling: false,
      },
    });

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
      if (input.key === 'F12' || (input.control && input.shift && (input.key === 'I' || input.key === 'i'))) {
        mainWindow?.webContents.toggleDevTools();
        event.preventDefault();
      }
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
  let cachedLocalIp = '';
  let cachedLocalIpTime = 0;

  function detectLocalNetworkIpv4(): string {
    const now = Date.now();
    if (cachedLocalIp && now - cachedLocalIpTime < 4000) {
      return cachedLocalIp;
    }

    // 1. Primary: Instant In-Memory Enumeration via os.networkInterfaces() (0ms, Zero Process Spawning)
    try {
      const interfaces = os.networkInterfaces();
      const candidates: { address: string; name: string; priority: number }[] = [];

      for (const name of Object.keys(interfaces)) {
        const netAddrs = interfaces[name];
        if (!netAddrs) continue;
        const lowerName = name.toLowerCase();

        // Exclude virtual hypervisor/container bridges
        if (
          lowerName.includes('docker') ||
          lowerName.includes('veth') ||
          lowerName.includes('vethernet') ||
          lowerName.includes('vmnet') ||
          lowerName.includes('vmware') ||
          lowerName.includes('vbox') ||
          lowerName.includes('virtualbox') ||
          lowerName.includes('virbr') ||
          lowerName.includes('wsl') ||
          lowerName.includes('hyper-v') ||
          lowerName.includes('loopback') ||
          lowerName.includes('pseudo') ||
          lowerName.includes('br-')
        ) {
          continue;
        }

        for (const addr of netAddrs) {
          const isIpv4 = addr.family === 'IPv4' || (addr.family as any) === 4;
          if (!isIpv4 || addr.internal) continue;

          const ip = addr.address ? addr.address.trim() : '';
          if (!ip || ip === '127.0.0.1' || ip.startsWith('169.254.') || ip === '0.0.0.0') {
            continue;
          }

          let priority = 10;
          const isWifiOrHotspot =
            lowerName.includes('wi-fi') ||
            lowerName.includes('wifi') ||
            lowerName.includes('wlan') ||
            lowerName.includes('wlp') ||
            lowerName.includes('hotspot') ||
            lowerName.includes('ap') ||
            lowerName.includes('p2p') ||
            lowerName.includes('tether') ||
            lowerName.includes('rndis');
          const isEthernet =
            lowerName.includes('eth') ||
            lowerName.includes('en') ||
            lowerName.includes('ethernet') ||
            lowerName.includes('local area connection');

          const is192 = ip.startsWith('192.168.');
          const is10 = ip.startsWith('10.');
          const is172 = ip.startsWith('172.');

          if (isWifiOrHotspot && (is192 || is10 || is172)) {
            priority = 1;
          } else if (isEthernet && (is192 || is10 || is172)) {
            priority = 2;
          } else if (is192 || is10 || is172) {
            priority = 3;
          } else if (isWifiOrHotspot || isEthernet) {
            priority = 4;
          }

          candidates.push({ address: ip, name, priority });
        }
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => a.priority - b.priority);
        cachedLocalIp = candidates[0].address;
        cachedLocalIpTime = now;
        return cachedLocalIp;
      }
    } catch {}

    const isWindows = process.platform === 'win32';

    // 1. On Windows: query the OS kernel active default route via 'route print 0.0.0.0'
    // This accurately identifies the exact active adapter (Wi-Fi, Ethernet, or Mobile Hotspot)
    if (isWindows) {
      // 1. On Windows: route print 0.0.0.0 sorted by metric ascending (lowest metric = active gateway)
      try {
        const routeOutput = execSync('route print 0.0.0.0', {
          timeout: 1500,
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        const lines = routeOutput.split(/\r?\n/);
        const routes: { iface: string; metric: number }[] = [];
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('0.0.0.0')) {
            const parts = trimmed.split(/\s+/);
            if (parts.length >= 5 && parts[0] === '0.0.0.0') {
              const iface = parts[3];
              const metric = parseInt(parts[4], 10);
              if (iface && iface !== '127.0.0.1' && !iface.startsWith('169.254.') && iface !== '0.0.0.0' && !isNaN(metric)) {
                routes.push({ iface, metric });
              }
            }
          }
        }
        if (routes.length > 0) {
          routes.sort((a, b) => a.metric - b.metric);
          console.log(`[Electron] Active Windows default route IP from 'route print' (metric ${routes[0].metric}): ${routes[0].iface}`);
          return routes[0].iface;
        }
      } catch {}

      // 2. Windows: ipconfig section-by-section parser checking for active Default Gateway
      try {
        const ipconfigOutput = execSync('ipconfig', {
          timeout: 2000,
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'ignore'],
        });
        const sections = ipconfigOutput.split(/\r?\n(?=[A-Za-z0-9])/);
        const adapters: { ip: string; hasGateway: boolean; isPreferred: boolean; isVirtual: boolean }[] = [];

        for (const section of sections) {
          const lower = section.toLowerCase();
          if (lower.includes('media disconnected') || lower.includes('windows ip configuration')) {
            continue;
          }
          const ipMatch = section.match(/IPv4 Address[ .:]*:[ ]*([0-9.]+)/i);
          const gwMatch = section.match(/Default Gateway[ .:]*:[ ]*([0-9.]+)/i);
          if (ipMatch && ipMatch[1]) {
            const ip = ipMatch[1].trim();
            const hasGateway = !!(gwMatch && gwMatch[1] && gwMatch[1] !== '0.0.0.0');
            const isVirtual = /docker|vbox|virtual|vmware|wsl|hyper-v|loopback/i.test(lower);
            const isPreferred = /wi-fi|wifi|wireless|ethernet|lan|hotspot|ndis|rndis|tether|cellular/i.test(lower) && !isVirtual;
            if (ip !== '127.0.0.1' && !ip.startsWith('169.254.')) {
              adapters.push({ ip, hasGateway, isPreferred, isVirtual });
            }
          }
        }

        adapters.sort((a, b) => {
          if (a.hasGateway !== b.hasGateway) return a.hasGateway ? -1 : 1;
          if (a.isPreferred !== b.isPreferred) return a.isPreferred ? -1 : 1;
          if (a.isVirtual !== b.isVirtual) return a.isVirtual ? 1 : -1;
          return 0;
        });

        if (adapters.length > 0) {
          console.log(`[Electron] Active Windows interface IP from parsed ipconfig: ${adapters[0].ip}`);
          return adapters[0].ip;
        }
      } catch {}

      // 3. PowerShell query sorted by lowest metric (the active route)
      try {
        const psOutput = execSync(
          `powershell.exe -NoProfile -Command "(Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1 | Get-NetIPAddress -ErrorAction SilentlyContinue | Where-Object { $_.AddressFamily -eq 'IPv4' -and $_.IPAddress -notlike '169.254*' -and $_.IPAddress -ne '127.0.0.1' } | Select-Object -ExpandProperty IPAddress -First 1)"`,
          { timeout: 2000, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }
        ).trim();
        if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(psOutput)) {
          console.log(`[Electron] Active Windows default route IP from PowerShell: ${psOutput}`);
          return psOutput;
        }
      } catch {}
    } else {
      // Linux / macOS: query active default route
      try {
        const ipRouteOutput = execSync(`ip -4 route get 1.1.1.1 2>/dev/null | awk '{print $7}'`, {
          timeout: 1500,
          encoding: 'utf-8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }).trim();
        if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ipRouteOutput)) {
          console.log(`[Electron] Active default route IP from ip route: ${ipRouteOutput}`);
          return ipRouteOutput;
        }
      } catch {}
    }

    // 3. Fallback: Enumerate network interfaces using os.networkInterfaces()
    try {
      const interfaces = os.networkInterfaces();
      const candidates: { address: string; name: string; priority: number }[] = [];

      const interfaceNames = Object.keys(interfaces);
      for (let i = 0; i < interfaceNames.length; i++) {
        const name = interfaceNames[i];
        const netAddrs = interfaces[name];
        if (!netAddrs) continue;
        const lowerName = name.toLowerCase();

        // Exclude virtual hypervisor/container bridges
        if (
          lowerName.includes('docker') ||
          lowerName.includes('veth') ||
          lowerName.includes('vethernet') ||
          lowerName.includes('vmnet') ||
          lowerName.includes('vmware') ||
          lowerName.includes('vbox') ||
          lowerName.includes('virtualbox') ||
          lowerName.includes('virbr') ||
          lowerName.includes('wsl') ||
          lowerName.includes('hyper-v') ||
          lowerName.includes('loopback') ||
          lowerName.includes('pseudo') ||
          lowerName.includes('br-')
        ) {
          continue;
        }

        for (const addr of netAddrs) {
          const isIpv4 = addr.family === 'IPv4' || (addr.family as any) === 4;
          if (!isIpv4 || addr.internal) continue;

          const ip = addr.address ? addr.address.trim() : '';
          if (!ip || ip === '127.0.0.1' || ip.startsWith('169.254.') || ip === '0.0.0.0') {
            continue;
          }

          let priority = 10;
          const isWifiOrHotspot =
            lowerName.includes('wi-fi') ||
            lowerName.includes('wifi') ||
            lowerName.includes('wlan') ||
            lowerName.includes('wlp') ||
            lowerName.includes('hotspot') ||
            lowerName.includes('ap') ||
            lowerName.includes('p2p') ||
            lowerName.includes('tether') ||
            lowerName.includes('rndis');
          const isEthernet =
            lowerName.includes('eth') ||
            lowerName.includes('en') ||
            lowerName.includes('ethernet') ||
            lowerName.includes('local area connection');

          const is192 = ip.startsWith('192.168.');
          const is10 = ip.startsWith('10.');
          const is172 = ip.startsWith('172.');

          if (isWifiOrHotspot && (is192 || is10 || is172)) {
            priority = 1;
          } else if (isEthernet && (is192 || is10 || is172)) {
            priority = 2;
          } else if (is192 || is10 || is172) {
            priority = 3;
          } else if (isWifiOrHotspot || isEthernet) {
            priority = 4;
          }

          candidates.push({ address: ip, name, priority });
        }
      }

      if (candidates.length > 0) {
        candidates.sort((a, b) => a.priority - b.priority);
        console.log(`[Electron] Active local IP detected via os.networkInterfaces(): ${candidates[0].address} (${candidates[0].name})`);
        return candidates[0].address;
      }
    } catch (e: any) {
      console.warn(`[Electron] Error querying os.networkInterfaces():`, e?.message);
    }

    // Fallback: execute native network diagnostic command
    try {
      const isWindows = process.platform === 'win32';
      if (isWindows) {
        try {
          const psOutput = execSync(
            `powershell.exe -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '169.254*' -and $_.IPAddress -ne '127.0.0.1' -and $_.InterfaceAlias -notlike '*Loopback*' -and $_.InterfaceAlias -notlike '*vEthernet*' } | Select-Object -ExpandProperty IPAddress -First 1)"`,
            { timeout: 2000, encoding: 'utf-8', stdio: ['ignore', 'pipe', 'ignore'] }
          ).trim();
          if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(psOutput)) {
            console.log(`[Electron] Resolved local IP via PowerShell command fallback: ${psOutput}`);
            return psOutput;
          }
        } catch {}

        try {
          const ipconfigOutput = execSync('ipconfig', {
            timeout: 2000,
            encoding: 'utf-8',
            stdio: ['ignore', 'pipe', 'ignore'],
          });
          const match = ipconfigOutput.match(/IPv4 Address[ .:]*:[ ]*([0-9.]+)/);
          if (match && match[1] && match[1] !== '127.0.0.1') {
            console.log(`[Electron] Resolved local IP via ipconfig fallback: ${match[1]}`);
            return match[1];
          }
        } catch {}
      } else {
        try {
          const ipRouteOutput = execSync(`ip -4 route get 1.1.1.1 2>/dev/null | awk '{print $7}'`, {
            timeout: 2000,
            encoding: 'utf-8',
            stdio: ['ignore', 'pipe', 'ignore'],
          }).trim();
          if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(ipRouteOutput)) {
            console.log(`[Electron] Resolved local IP via ip route command fallback: ${ipRouteOutput}`);
            return ipRouteOutput;
          }
        } catch {}

        try {
          const hostnameOutput = execSync(`hostname -I | awk '{print $1}'`, {
            timeout: 2000,
            encoding: 'utf-8',
            stdio: ['ignore', 'pipe', 'ignore'],
          }).trim();
          if (/^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostnameOutput)) {
            console.log(`[Electron] Resolved local IP via hostname command fallback: ${hostnameOutput}`);
            return hostnameOutput;
          }
        } catch {}
      }
    } catch (err: any) {
      console.warn(`[Electron] Diagnostic command fallback failed:`, err?.message);
    }

    return '127.0.0.1';
  }

  /**
   * Sets up IPC handlers for frontend communication.
   */
  function setupIpc() {
    ipcMain.handle('get-diagnostics', () => ({
      webSocket:{...notificationDiagnostics.webSocket},
      notification:{supported:Notification.isSupported(),recent:[...notificationDiagnostics.recent]},
      backendPort:BACKEND_PORT,rendererDestroyed:!mainWindow || mainWindow.isDestroyed(),
      rendererVisible:!!mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible(),
      launchLogPath:LAUNCH_LOG_PATH,
      limitation:'Electron show event is measured; visible Windows toast is NOT VERIFIED',
    }));
    ipcMain.handle('ping-backend', async () => {
      return await checkBackendHealth();
    });

    ipcMain.handle('invoke-backend', async (_event, payload: { path: string; method?: string; headers?: Record<string, string>; body?: any }) => {
      return new Promise((resolve) => {
        const reqPath = payload?.path || '/api/health';
        const method = (payload?.method || 'GET').toUpperCase();
        const bodyData = payload?.body ? (typeof payload.body === 'string' ? payload.body : JSON.stringify(payload.body)) : null;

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
          },
          timeout: 6000,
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

    ipcMain.handle('get-local-ip', () => {
      return detectLocalNetworkIpv4();
    });

    ipcMain.handle('get-hostname', () => {
      const host = os.hostname() || process.env.COMPUTERNAME || process.env.HOSTNAME || '';
      if (host && !host.includes('127.0.0.1') && !/^\d+$/.test(host)) {
        return host;
      }
      return 'DESKTOP-LAN';
    });

    ipcMain.handle('get-all-adapters', () => {
      const isWindows = process.platform === 'win32';
      const results: { name: string; ip: string; hasGateway: boolean; isPreferred: boolean }[] = [];
      if (isWindows) {
        try {
          const ipconfigOutput = execSync('ipconfig', {
            timeout: 2000,
            encoding: 'utf-8',
            stdio: ['ignore', 'pipe', 'ignore'],
          });
          const sections = ipconfigOutput.split(/\r?\n(?=[A-Za-z0-9])/);
          for (const section of sections) {
            const lower = section.toLowerCase();
            if (lower.includes('media disconnected') || lower.includes('windows ip configuration')) {
              continue;
            }
            const lines = section.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            const header = lines[0] ? lines[0].replace(/:$/, '') : 'Network Adapter';
            const ipMatch = section.match(/IPv4 Address[ .:]*:[ ]*([0-9.]+)/i);
            const gwMatch = section.match(/Default Gateway[ .:]*:[ ]*([0-9.]+)/i);
            if (ipMatch && ipMatch[1]) {
              const ip = ipMatch[1].trim();
              const hasGateway = !!(gwMatch && gwMatch[1] && gwMatch[1] !== '0.0.0.0');
              const isVirtual = /docker|vbox|virtual|vmware|wsl|hyper-v|loopback/i.test(lower);
              const isPreferred = /wi-fi|wifi|wireless|ethernet|lan|hotspot|ndis|rndis|tether|cellular/i.test(lower) && !isVirtual;
              if (ip !== '127.0.0.1' && !ip.startsWith('169.254.')) {
                results.push({ name: header, ip, hasGateway, isPreferred });
              }
            }
          }
        } catch {}
      }

      // If ipconfig produced nothing or non-windows, fallback to os.networkInterfaces()
      if (results.length === 0) {
        const ifaces = os.networkInterfaces();
        for (const [name, addrs] of Object.entries(ifaces)) {
          if (!addrs) continue;
          for (const a of addrs) {
            if ((a.family === 'IPv4' || (a.family as any) === 4) && !a.internal && a.address !== '127.0.0.1' && !a.address.startsWith('169.254.')) {
              results.push({ name, ip: a.address, hasGateway: false, isPreferred: true });
            }
          }
        }
      }
      return results;
    });

    ipcMain.handle('get-network-interfaces', () => {
      return os.networkInterfaces();
    });

    ipcMain.handle('get-backend-status', () => {
      return {
        isProcessRunning: (backendProcess !== null && !backendProcess.killed) || isBackendReused,
        isReused: isBackendReused,
        port: BACKEND_PORT,
        healthUrl: HEALTH_URL,
      };
    });

    ipcMain.handle('test-tcp-connection', async (_event, payload: { host: string; port: number; timeoutMs?: number }) => {
      const host = payload?.host || '127.0.0.1';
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

    ipcMain.handle('is-maximized', () => mainWindow?.isMaximized() ?? false);

    ipcMain.handle('toggle-maximize', () => {
      if (!mainWindow) return false;
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
        return false;
      } else {
        mainWindow.maximize();
        return true;
      }
    });

    ipcMain.handle('minimize-window', () => {
      mainWindow?.minimize();
      return true;
    });

    ipcMain.handle('restore-window', () => {
      if (mainWindow?.isMinimized()) {
        mainWindow.restore();
      } else {
        mainWindow?.show();
      }
      mainWindow?.focus();
      return true;
    });

    ipcMain.handle('close-window', () => {
      mainWindow?.close();
      return true;
    });

    ipcMain.on('minimize-to-tray', () => {
      mainWindow?.hide();
      scheduleWindowDestroyOnHide();
    });

    ipcMain.on('set-close-action', (_event, action: 'minimize' | 'quit') => {
      if (action === 'minimize' || action === 'quit') {
        closeActionPreference = action;
        console.log(`[Electron] Close window behavior updated to: ${action}`);
      }
    });

    ipcMain.on('show-notification', (_event, payload: { title: string; body: string; peerId?: string }) => {
      if (Notification.isSupported()) {
        const notification = new Notification({
          title: payload.title || APP_CONFIG.name,
          body: payload.body || 'New message received',
          silent: false,
        });

        notification.on('click', () => {
          restoreAndFocusWindow(payload.peerId);
        });

        notification.show();
      }
    });

    ipcMain.on('set-tray-memory-reclaim', (_event, delayMs: number) => {
      trayMemoryReclaimDelayMs = typeof delayMs === 'number' ? delayMs : 60000;
      console.log(`[Electron] Tray memory reclaim delay set to: ${trayMemoryReclaimDelayMs}ms`);
    });

    ipcMain.handle('get-tray-memory-reclaim', () => trayMemoryReclaimDelayMs);

    ipcMain.handle('get-pending-chat', () => {
      const pid = pendingOpenChatPeerId;
      pendingOpenChatPeerId = null;
      return pid;
    });

    ipcMain.on('set-badge-count', (_event, count: number) => {
      unreadMessageCount = count;
      if (app.setBadgeCount) {
        app.setBadgeCount(count);
      }
    });

    ipcMain.handle('fix-firewall-elevation', async () => {
      if (process.platform !== 'win32') return { success: true };
      try {
        const tmpBat = path.join(os.tmpdir(), `lymora-firewall-${Date.now()}.bat`);
        const batContent = `@echo off\r\n` +
          `netsh advfirewall firewall delete rule name="${APP_CONFIG.name} TCP Messaging" >nul 2>&1\r\n` +
          `netsh advfirewall firewall delete rule name="${APP_CONFIG.name} UDP Discovery" >nul 2>&1\r\n` +
          `netsh advfirewall firewall add rule name="${APP_CONFIG.name} TCP Messaging" dir=in action=allow protocol=TCP localport=8889 profile=any\r\n` +
          `netsh advfirewall firewall add rule name="${APP_CONFIG.name} UDP Discovery" dir=in action=allow protocol=UDP localport=8888 profile=any\r\n` +
          `del "%~f0"\r\n`;
        fs.writeFileSync(tmpBat, batContent);
        execSync(`powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '${tmpBat}' -Verb RunAs -Wait"`, { stdio: 'ignore' });
        return { success: true };
      } catch (err: any) {
        console.error('[Electron] Failed to trigger firewall elevation:', err);
        return { success: false, error: err.message };
      }
    });

    // Requirement 10: Process Working Set and Memory Instrumentation
    ipcMain.handle('get-process-metrics', async () => {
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
          const req = http.get(`http://127.0.0.1:${BACKEND_PORT}/api/metrics/memory`, { agent: backendHttpAgent, timeout: 1200 }, (res) => {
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

  function ensureWindowsFirewallRules(): void {
    if (process.platform !== 'win32') return;
    try {
      execSync(`netsh advfirewall firewall add rule name="${APP_CONFIG.name} TCP Messaging" dir=in action=allow protocol=TCP localport=8889 profile=any`, { stdio: 'ignore' });
      execSync(`netsh advfirewall firewall add rule name="${APP_CONFIG.name} UDP Discovery" dir=in action=allow protocol=UDP localport=8888 profile=any`, { stdio: 'ignore' });
      console.log('[Electron] Windows Firewall inbound rules for 8888/8889 verified.');
    } catch {}
  }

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
    const body=JSON.stringify({...entry,source:'electron-main'});
    const req=http.request({hostname:'127.0.0.1',port:Number(BACKEND_PORT),path:'/api/diagnostics/events',method:'POST',agent:diagnosticHttpAgent,timeout:1500,headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},res=>res.resume());
    req.on('error',()=>{});req.on('timeout',()=>req.destroy());req.end(body);
  }

  function connectMainWebSocket() {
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
      const ws = new WebSocket(wsUrl, {perMessageDeflate:false});
      mainWs = ws;

      ws.onopen = () => {
        if (mainWs !== ws) return;
        notificationDiagnostics.webSocket.state='open';
        console.log('[Electron-Main] WebSocket connection established to Go backend.');
        ws.send("CONNECT\naccept-version:1.2\nheart-beat:10000,10000\n\n\0");
      };

      ws.onmessage = (event: WebSocket.MessageEvent) => {
        if (mainWs !== ws) return;
        const receivedAt=performance.now();
        const raw = typeof event.data === 'string' ? event.data : event.data?.toString() || '';
        if(raw.startsWith('CONNECTED')) {
          notificationDiagnostics.webSocket.state='stomp-connected';
          ws.send("SUBSCRIBE\nid:sub-main-messages\ndestination:/topic/messages\n\n\0");
        }
        if (!raw.includes('destination:/topic/messages')) return;
        const bodyIdx = raw.indexOf('\n\n');
        if (bodyIdx === -1) return;
        const jsonStr = raw.substring(bodyIdx + 2).replace(/\0.*$/, '').trim();
        try {
          const msg = JSON.parse(jsonStr);
          if (msg && !msg.outgoing && msg.type !== 'READ_RECEIPT') {
            handleMainProcessIncomingMessage(msg,receivedAt);
          }
        } catch {}
      };

      ws.onerror = (event) => {
        if (mainWs === ws) notificationDiagnostics.webSocket.lastError=event.message || 'WebSocket error';
      };
      ws.onclose = () => {
        if (mainWs !== ws) return;
        notificationDiagnostics.webSocket.state='closed';
        mainWs = null;
        if (!isQuitting) mainWsReconnect = setTimeout(connectMainWebSocket, 2000);
      };
    } catch(e:any) {
      notificationDiagnostics.webSocket.state='failed';
      notificationDiagnostics.webSocket.lastError=e.message;
      if (!isQuitting) mainWsReconnect = setTimeout(connectMainWebSocket, 2000);
    }
  }

  function handleMainProcessIncomingMessage(msg: any, receivedAt=performance.now()) {
    const eventId=msg.diagnosticId || msg.id;
    reportMainObservation(eventId,'main_ui_received',receivedAt,'local WebSocket callback -> parsed');
    const isUnfocused = !mainWindow || mainWindow.isDestroyed() || !mainWindow.isFocused() || !mainWindow.isVisible() || mainWindow.isMinimized();

    if(!isUnfocused)reportMainObservation(eventId,'notification_suppressed',receivedAt,'window focused: existing policy');
    if (isUnfocused) {
      unreadMessageCount++;
      if (app.setBadgeCount) {
        app.setBadgeCount(unreadMessageCount);
      }
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.flashFrame(true);
      }

      if (Notification.isSupported()) {
        reportMainObservation(eventId,'notification_created',receivedAt);
        const senderName = msg.displayName || msg.from || 'LAN Peer';
        const bodyText = msg.body && typeof msg.body === 'string'
          ? (msg.body.length > 80 ? msg.body.substring(0, 77) + '...' : msg.body)
          : 'New message received';

        const notification = new Notification({
          title: senderName,
          body: bodyText,
          icon: getAppIcon(),
          silent: false,
        });

        notification.on('show',()=>reportMainObservation(eventId,'notification_shown',receivedAt,'Electron show event; OS visibility NOT VERIFIED'));
        notification.on('failed',(_event,error)=>reportMainObservation(eventId,'notification_failed',receivedAt,String(error)));
        notification.on('click', () => {
          const peerId = msg.senderPeerId || msg.from;
          restoreAndFocusWindow(peerId);
        });

        notification.show();
        reportMainObservation(eventId,'notification_show_requested',receivedAt);
      } else {reportMainObservation(eventId,'notification_unsupported',receivedAt);}
    }
  }

  // App lifecycle
  app.whenReady().then(async () => {
    // Set AppUserModelId to match electron-builder appId for Windows desktop notifications
    app.setAppUserModelId('in.lymora.lan');
    ensureWindowsFirewallRules();

    // Requirement 3c: Reset connection pool when system resumes from sleep
    powerMonitor.on('resume', () => {
      console.log('[Electron] System resumed from sleep: resetting connection pool.');
      try {
        const resetReq = http.request({
          hostname: '127.0.0.1',
          port: parseInt(BACKEND_PORT, 10),
          path: '/api/connections/reset',
          method: 'POST',
          timeout: 2000,
        });
        resetReq.on('error', () => {});
        resetReq.end();
      } catch {}
    });
    // Configure Content-Security-Policy
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({
        responseHeaders: {
          ...details.responseHeaders,
          'Content-Security-Policy': [
            "default-src 'self' file: data: blob: 'unsafe-inline' 'unsafe-eval'; " +
            "connect-src 'self' http://localhost:8085 http://127.0.0.1:8085 ws://localhost:8085 ws://127.0.0.1:8085 http://localhost:3000 ws://localhost:3000 http: ws: file:; " +
            "script-src 'self' file: 'unsafe-inline' 'unsafe-eval'; " +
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

    setupIpc();
    createTray();
    await initBackend();

    // Wait for backend to be ready in background
    waitForBackend(20, 1000).then((isReady) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('backend-ready', { isReady });
      }
      if (isReady) {
        connectMainWebSocket();
      }
    });

    await createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      } else {
        mainWindow?.show();
      }
    });
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (mainWsReconnect) clearTimeout(mainWsReconnect);
    const closingSocket = mainWs;
    mainWs = null;
    closingSocket?.close();
    killBackendProcess();
  });

  app.on('will-quit', () => {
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
    killBackendProcess();
    process.exit(0);
  });

  process.on('SIGTERM', () => {
    killBackendProcess();
    process.exit(0);
  });

  process.on('exit', () => {
    killBackendProcess();
  });
}
