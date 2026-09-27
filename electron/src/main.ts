import { app, BrowserWindow, ipcMain, Tray, Menu, session } from 'electron';
import * as path from 'path';
import * as http from 'http';
import { spawn, ChildProcess } from 'child_process';
import * as fs from 'fs';

let mainWindow: BrowserWindow | null = null;
let backendProcess: ChildProcess | null = null;
let tray: Tray | null = null;
let isQuitting = false;

const BACKEND_PORT = process.env.SERVER_PORT || '8080';
const HEALTH_URL = `http://localhost:${BACKEND_PORT}/api/health`;
const IS_DEV = process.env.NODE_ENV !== 'production' && !app.isPackaged;

/**
 * Checks if the Spring Boot backend is healthy by issuing an HTTP GET to /api/health.
 */
function checkBackendHealth(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.get(HEALTH_URL, (res) => {
      let rawData = '';
      res.on('data', (chunk) => { rawData += chunk; });
      res.on('end', () => {
        try {
          if (res.statusCode === 200) {
            const json = JSON.parse(rawData);
            resolve(json.status === 'UP');
          } else {
            resolve(false);
          }
        } catch {
          resolve(false);
        }
      });
    });

    req.on('error', () => {
      resolve(false);
    });

    req.setTimeout(1500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

/**
 * Polls the backend /api/health until it responds with UP or times out.
 */
async function waitForBackend(maxRetries = 30, intervalMs = 1000): Promise<boolean> {
  console.log(`[Electron] Waiting for Spring Boot backend on ${HEALTH_URL}...`);
  for (let i = 0; i < maxRetries; i++) {
    const isUp = await checkBackendHealth();
    if (isUp) {
      console.log(`[Electron] Backend verified UP on attempt ${i + 1}`);
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  console.error('[Electron] Backend health check timed out.');
  return false;
}

/**
 * Spawns the Spring Boot JAR as an embedded child process.
 */
function spawnBackendProcess() {
  // Determine path to JAR depending on environment
  let jarPath: string;

  if (IS_DEV) {
    jarPath = path.resolve(__dirname, '../../backend/target/messenger-backend-0.0.1-SNAPSHOT.jar');
  } else {
    jarPath = path.join(process.resourcesPath, 'backend', 'messenger-backend-0.0.1-SNAPSHOT.jar');
  }

  if (!fs.existsSync(jarPath)) {
    console.warn(`[Electron] Backend JAR not found at: ${jarPath}`);
    console.warn(`[Electron] Running in frontend-only or external backend mode.`);
    return;
  }

  console.log(`[Electron] Spawning Spring Boot backend from: ${jarPath}`);

  backendProcess = spawn('java', ['-jar', jarPath, `--server.port=${BACKEND_PORT}`], {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: false,
  });

  backendProcess.stdout?.on('data', (data) => {
    console.log(`[Spring Boot] ${data.toString().trim()}`);
  });

  backendProcess.stderr?.on('data', (data) => {
    console.error(`[Spring Boot ERROR] ${data.toString().trim()}`);
  });

  backendProcess.on('close', (code) => {
    console.log(`[Electron] Backend process exited with code ${code}`);
    backendProcess = null;
  });

  backendProcess.on('error', (err) => {
    console.error(`[Electron] Failed to start backend child process:`, err);
  });
}

/**
 * Kills the backend child process cleanly on quit.
 */
function killBackendProcess() {
  if (backendProcess && !backendProcess.killed) {
    console.log('[Electron] Terminating Spring Boot backend process...');
    backendProcess.kill('SIGTERM');
    backendProcess = null;
  }
}

/**
 * Creates the primary application window.
 */
async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1100,
    height: 720,
    minWidth: 800,
    minHeight: 600,
    backgroundColor: '#0A0A0A',
    show: false, // Wait until ready
    titleBarStyle: 'default',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  // Load frontend: in dev load localhost:3000, in prod load exported out/index.html
  if (IS_DEV) {
    mainWindow.loadURL('http://localhost:3000');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../frontend/out/index.html'));
  }

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  // Handle minimize to tray when closed instead of full quit (per spec Section 4.5)
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

/**
 * Sets up IPC handlers for frontend communication.
 */
function setupIpc() {
  ipcMain.handle('ping-backend', async () => {
    return await checkBackendHealth();
  });

  ipcMain.handle('get-backend-status', () => {
    return {
      isProcessRunning: backendProcess !== null && !backendProcess.killed,
      port: BACKEND_PORT,
      healthUrl: HEALTH_URL,
    };
  });

  ipcMain.on('minimize-to-tray', () => {
    mainWindow?.hide();
  });
}

// App lifecycle
app.whenReady().then(async () => {
  // Configure Content-Security-Policy: strictly scope connect-src to backend ports
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self' file: data: 'unsafe-inline' 'unsafe-eval'; " +
          "connect-src 'self' http://localhost:8080 http://127.0.0.1:8080 ws://localhost:8080 ws://127.0.0.1:8080 http://localhost:3000 ws://localhost:3000 http: ws: file:; " +
          "script-src 'self' file: 'unsafe-inline' 'unsafe-eval'; " +
          "style-src 'self' file: 'unsafe-inline'; " +
          "img-src 'self' file: data:;"
        ],
      },
    });
  });

  setupIpc();
  spawnBackendProcess();

  // Wait for backend to be ready in background
  waitForBackend(20, 1000).then((isReady) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('backend-ready', { isReady });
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
  killBackendProcess();
});

app.on('will-quit', () => {
  killBackendProcess();
});

process.on('SIGINT', () => {
  killBackendProcess();
  process.exit(0);
});

process.on('SIGTERM', () => {
  killBackendProcess();
  process.exit(0);
});
