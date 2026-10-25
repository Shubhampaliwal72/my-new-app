import appConfig from '../../../backend-go/app-config.json';
import { electronBridge } from '../integrations/electron/bridge';
/**
 * LAN Messenger - Centralized Environment & App Configuration
 * Reads Vite configuration, preload addresses, and legacy NEXT_PUBLIC compatibility variables.
 */

function readEnv(key: string, fallback: string): string {
  // 1. Next.js / Node process.env (NEXT_PUBLIC_* or standard)
  if (typeof process !== 'undefined' && process.env) {
    if (process.env[`NEXT_PUBLIC_${key}`] !== undefined && process.env[`NEXT_PUBLIC_${key}`] !== '') {
      return String(process.env[`NEXT_PUBLIC_${key}`]);
    }
    if (process.env[key] !== undefined && process.env[key] !== '') {
      return String(process.env[key]);
    }
  }
  // 2. Browser / Vite import.meta.env (NEXT_PUBLIC_* or standard)
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    const metaEnv = import.meta.env;
    if (metaEnv[`NEXT_PUBLIC_${key}`] !== undefined && metaEnv[`NEXT_PUBLIC_${key}`] !== '') {
      return String(metaEnv[`NEXT_PUBLIC_${key}`]);
    }
    if (metaEnv[key] !== undefined && metaEnv[key] !== '') {
      return String(metaEnv[key]);
    }
    if (metaEnv[`VITE_${key}`] !== undefined && metaEnv[`VITE_${key}`] !== '') {
      return String(metaEnv[`VITE_${key}`]);
    }
  }
  return fallback;
}

const httpPort = readEnv('HTTP_PORT', '8085');
const udpDiscoveryPort = parseInt(readEnv('UDP_DISCOVERY_PORT', '8888'), 10);
const tcpMessagePort = parseInt(readEnv('TCP_MESSAGE_PORT', '8889'), 10);
const appName = readEnv('APP_NAME', appConfig.name);
const defaultDisplayNameSource = readEnv('DEFAULT_DISPLAY_NAME_SOURCE', 'hostname');
const defaultTheme = (readEnv('DEFAULT_THEME', 'dark') === 'light' ? 'light' : 'dark') as 'dark' | 'light';
const defaultAccentColor = readEnv('DEFAULT_ACCENT_COLOR', '#c2410c');

function getComputedBackendUrl(port: string): string {
  const explicit = readEnv('BACKEND_URL', '');
  if (explicit) return explicit;

  // 1. If running under Electron with preload bridge, use local loopback backend URL
  if (typeof window !== 'undefined' && electronBridge?.backendUrl) {
    return electronBridge.backendUrl;
  }

  if (typeof window !== 'undefined' && window.location) {
    // 2. If running under file:// (packaged Electron), ALWAYS call http://127.0.0.1:<port>
    if (window.location.protocol === 'file:') {
      return `http://127.0.0.1:${port}`;
    }

    // 3. In browser environments (whether localhost or accessed via LAN/hotspot IP:3000),
    // always return '' so requests are relative (/api/...) and cleanly handled by Vite proxy.
    // This completely avoids cross-origin CORS errors, private network access blocks,
    // and remote firewall port 8085 blocks between devices!
    return '';
  }
  return `http://127.0.0.1:${port}`;
}

function getComputedWsUrl(port: string): string {
  const explicit = readEnv('WS_URL', '');
  if (explicit) return explicit;

  const explicitBackend = readEnv('BACKEND_URL', '');
  if (explicitBackend) return `${explicitBackend.replace(/^http/, 'ws').replace(/\/$/, '')}/ws-messenger`;

  // 1. If running under Electron with preload bridge, always use local WS URL
  if (typeof window !== 'undefined' && electronBridge?.wsUrl) {
    return electronBridge.wsUrl;
  }

  if (typeof window !== 'undefined' && window.location) {
    // 2. If running under file:// (packaged Electron), ALWAYS connect to ws://127.0.0.1:<port>/ws-messenger
    if (window.location.protocol === 'file:') {
      return `ws://127.0.0.1:${port}/ws-messenger`;
    }

    // 3. In browser, connect WebSocket via the page's current host so Vite dev server proxies it seamlessly
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws-messenger`;
  }
  return `ws://127.0.0.1:${port}/ws-messenger`;
}

const backendUrl = getComputedBackendUrl(httpPort);
const wsUrl = getComputedWsUrl(httpPort);

export const CONFIG = {
  appName,
  httpPort,
  backendUrl,
  loopbackBackendUrl: `http://127.0.0.1:${httpPort}`,
  wsUrl,
  udpDiscoveryPort,
  tcpMessagePort,
  defaultDisplayNameSource,
  defaultTheme,
  defaultAccentColor
};
