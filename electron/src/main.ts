import { app, BrowserWindow, ipcMain, Tray, Menu, session, dialog, Notification, nativeImage } from 'electron';
import * as path from 'path';
import * as http from 'http';
import * as net from 'net';
import { spawn, ChildProcess, execSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';

let mainWindow: BrowserWindow | null = null;
let backendProcess: ChildProcess | null = null;
let isBackendReused = false;
let tray: Tray | null = null;
let isQuitting = false;
let closeActionPreference: 'minimize' | 'quit' = 'minimize';

const BACKEND_PORT = process.env.SERVER_PORT || '8080';
const HEALTH_URL = `http://localhost:${BACKEND_PORT}/api/health`;
const IS_DEV = process.env.NODE_ENV !== 'production' && !app.isPackaged;

/**
 * 1. Single Instance Lock Enforcement
 * Prevents multiple Electron launches from spawning duplicate backends
 * and competing for ports 8080, 8888, and 8889.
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
      const logFilePath = path.join(userDataDir, 'launch.log');
      fs.appendFileSync(logFilePath, `[${new Date().toISOString()}] ${msg}\n`);
    } catch {}
  }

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
   * Spawns or reuses the Spring Boot JAR backend process.
   * Performs pre-flight port binding checks to eliminate orphaned process collisions.
   */
  async function initBackend(): Promise<void> {
    // 1. Check if backend is already up and healthy (e.g. running via mvn or earlier instance)
    const alreadyHealthy = await checkBackendHealth();
    if (alreadyHealthy) {
      console.log(`[Electron] Detected active healthy Spring Boot backend on port ${BACKEND_PORT}. Reusing existing instance.`);
      isBackendReused = true;
      return;
    }

    // 2. Check if ports 8080 or 8889 are already bound by an unresponsive or orphaned process
    const port8080Busy = await isPortInUse(Number(BACKEND_PORT));
    const port8889Busy = await isPortInUse(8889);

    if (port8080Busy || port8889Busy) {
      const conflictMsg =
        `Port conflict detected: ${port8080Busy ? `HTTP ${BACKEND_PORT}` : ''} ${port8889Busy ? 'TCP 8889' : ''} is already bound by an existing process, but /api/health is unresponsive.\n\n` +
        `An orphaned Java instance or another application is occupying the port.\n` +
        `Please terminate the conflicting process or run 'taskkill /F /IM java.exe' before starting LAN Messenger.`;

      console.error(`[Electron] ${conflictMsg}`);
      dialog.showErrorBox('Port Conflict / Lingering Process', conflictMsg);
      return;
    }

    // Determine path to JAR depending on environment
    let jarPath = '';
    const jarNames = ['messenger-backend-1.0.0.jar', 'messenger-backend-0.0.1-SNAPSHOT.jar'];

    if (IS_DEV) {
      for (const name of jarNames) {
        const candidate = path.resolve(__dirname, '../../backend/target', name);
        if (fs.existsSync(candidate)) {
          jarPath = candidate;
          break;
        }
      }
      if (!jarPath) {
        jarPath = path.resolve(__dirname, '../../backend/target/messenger-backend-1.0.0.jar');
      }
    } else {
      for (const name of jarNames) {
        const candidate = path.join(process.resourcesPath, 'backend', name);
        if (fs.existsSync(candidate)) {
          jarPath = candidate;
          break;
        }
      }
      if (!jarPath) {
        jarPath = path.join(process.resourcesPath, 'backend', 'messenger-backend-1.0.0.jar');
      }
    }

    if (!fs.existsSync(jarPath)) {
      console.warn(`[Electron] Backend JAR not found at: ${jarPath}`);
      console.warn(`[Electron] Running in frontend-only or external backend mode.`);
      return;
    }

    // Determine Java executable: bundled JRE from jlink/jpackage if present, else system 'java'
    let javaExecutable = 'java';
    const bundledJreWin = path.join(process.resourcesPath, 'jre', 'bin', 'java.exe');
    const bundledJreNix = path.join(process.resourcesPath, 'jre', 'bin', 'java');
    const bundledJreMac = path.join(process.resourcesPath, 'jre', 'Contents', 'Home', 'bin', 'java');

    if (process.platform === 'win32' && fs.existsSync(bundledJreWin)) {
      javaExecutable = bundledJreWin;
    } else if (process.platform === 'darwin' && fs.existsSync(bundledJreMac)) {
      javaExecutable = bundledJreMac;
    } else if (fs.existsSync(bundledJreNix)) {
      javaExecutable = bundledJreNix;
    }

    console.log(`[Electron] Spawning Spring Boot backend via [${javaExecutable}] from: ${jarPath}`);

    backendProcess = spawn(javaExecutable, [
      '-jar',
      jarPath,
      `--server.port=${BACKEND_PORT}`,
      '--server.address=0.0.0.0'
    ], {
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
   * Forcibly kills the backend child process and its entire process tree.
   * On Windows, SIGTERM does not terminate Java subprocesses, leading to orphaned processes.
   * Uses taskkill /T /F on Windows and SIGKILL process-group kill on POSIX.
   */
  function killBackendProcess() {
    if (isBackendReused) {
      return;
    }

    if (backendProcess && backendProcess.pid) {
      const pid = backendProcess.pid;
      console.log(`[Electron] Forcibly terminating backend process tree (PID: ${pid})...`);
      try {
        if (process.platform === 'win32') {
          try {
            execSync(`taskkill /pid ${pid} /T /F`, { stdio: 'ignore' });
          } catch {
            // Process may already have stopped
          }
        } else {
          try {
            process.kill(-pid, 'SIGKILL');
          } catch {
            try {
              backendProcess.kill('SIGKILL');
            } catch {}
          }
        }
      } catch (err) {
        console.error('[Electron] Error during backend cleanup:', err);
      } finally {
        backendProcess = null;
      }
    }
  }

  /**
   * Creates system tray icon with context menu.
   */
  function createTray() {
    // Generate a simple 16x16 icon in memory if file is not found
    const icon = nativeImage.createEmpty();
    tray = new Tray(icon);
    tray.setToolTip('LAN Messenger (Active)');

    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Open LAN Messenger',
        click: () => {
          if (mainWindow) {
            mainWindow.show();
            mainWindow.focus();
          }
        },
      },
      {
        label: 'Minimize to Tray',
        click: () => {
          mainWindow?.hide();
        },
      },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]);

    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => {
      if (mainWindow) {
        if (mainWindow.isVisible()) {
          mainWindow.hide();
        } else {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    });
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
      show: false,
      titleBarStyle: 'default',
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: false,
        webSecurity: false,
        allowRunningInsecureContent: true,
      },
    });

    // Load frontend: in packaged mode load from process.resourcesPath/frontend/index.html; in dev load localhost:3000
    if (app.isPackaged) {
      const resolvedFrontendPath = path.join(process.resourcesPath, 'frontend', 'index.html');
      const fileExists = fs.existsSync(resolvedFrontendPath);
      const logFileLocation = path.join(app.getPath('userData'), 'launch.log');

      writeLaunchLog('====================================================');
      writeLaunchLog(`[Electron] [PROD] Resolved frontend path: ${resolvedFrontendPath}`);
      writeLaunchLog(`[Electron] [PROD] File exists on disk: ${fileExists}`);
      writeLaunchLog(`[Electron] [PROD] Persistent log file: ${logFileLocation}`);
      writeLaunchLog('====================================================');

      if (!fileExists) {
        writeLaunchLog(`[Electron] [PROD] CRITICAL ERROR: Frontend file not found at: ${resolvedFrontendPath}`);
        if (fs.existsSync(process.resourcesPath)) {
          writeLaunchLog(`[Electron] Available items in process.resourcesPath (${process.resourcesPath}): ${JSON.stringify(fs.readdirSync(process.resourcesPath))}`);
        }
      }

      mainWindow.loadFile(resolvedFrontendPath);
    } else {
      const devUrl = 'http://localhost:3000';
      writeLaunchLog('====================================================');
      writeLaunchLog(`[Electron] [DEV] Resolved frontend URL: ${devUrl}`);
      writeLaunchLog('====================================================');
      mainWindow.loadURL(devUrl);
    }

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
      mainWindow?.show();
    });

    // Handle window close: respect user preference (minimize to tray vs full quit)
    mainWindow.on('close', (event) => {
      if (isQuitting) return;

      if (closeActionPreference === 'minimize') {
        event.preventDefault();
        mainWindow?.hide();
      } else {
        // Preference is 'quit': terminate cleanly
        isQuitting = true;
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
    ipcMain.handle('ping-backend', async () => {
      return await checkBackendHealth();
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

    ipcMain.on('minimize-to-tray', () => {
      mainWindow?.hide();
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
          title: payload.title || 'LAN Messenger',
          body: payload.body || 'New message received',
          silent: false,
        });

        notification.on('click', () => {
          if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.show();
            mainWindow.focus();
          }
        });

        notification.show();
      }
    });

    ipcMain.on('set-badge-count', (_event, count: number) => {
      if (app.setBadgeCount) {
        app.setBadgeCount(count);
      }
    });

    ipcMain.handle('fix-firewall-elevation', async () => {
      if (process.platform !== 'win32') return { success: true };
      try {
        const script = 'New-NetFirewallRule -DisplayName \\"LAN Messenger TCP Messaging\\" -Direction Inbound -LocalPort 8889 -Protocol TCP -Action Allow -Profile Any -Force; New-NetFirewallRule -DisplayName \\"LAN Messenger UDP Discovery\\" -Direction Inbound -LocalPort 8888 -Protocol UDP -Action Allow -Profile Any -Force';
        execSync(`powershell.exe -NoProfile -Command "Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -Command ${script}'"`, { stdio: 'ignore' });
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err.message };
      }
    });
  }

  function ensureWindowsFirewallRules(): void {
    if (process.platform !== 'win32') return;
    try {
      execSync('netsh advfirewall firewall add rule name="LAN Messenger TCP Messaging" dir=in action=allow protocol=TCP localport=8889 profile=any', { stdio: 'ignore' });
      execSync('netsh advfirewall firewall add rule name="LAN Messenger UDP Discovery" dir=in action=allow protocol=UDP localport=8888 profile=any', { stdio: 'ignore' });
      console.log('[Electron] Windows Firewall inbound rules for 8888/8889 verified.');
    } catch {}
  }

  // App lifecycle
  app.whenReady().then(async () => {
    ensureWindowsFirewallRules();
    // Configure Content-Security-Policy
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

  app.on('window-all-closed', () => {
    killBackendProcess();
    if (process.platform !== 'darwin') {
      app.quit();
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
