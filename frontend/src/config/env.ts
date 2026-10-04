/**
 * LAN Messenger - Centralized Environment & App Configuration
 * Reads from Next.js (process.env.NEXT_PUBLIC_*) and browser/Vite environment variables with safe fallbacks.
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
  if (typeof import.meta !== 'undefined' && (import.meta as any).env) {
    const metaEnv = (import.meta as any).env;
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

const httpPort = readEnv('HTTP_PORT', '8080');
const udpDiscoveryPort = parseInt(readEnv('UDP_DISCOVERY_PORT', '8888'), 10);
const tcpMessagePort = parseInt(readEnv('TCP_MESSAGE_PORT', '8889'), 10);
const appName = readEnv('APP_NAME', 'LAN Messenger');
const defaultDisplayNameSource = readEnv('DEFAULT_DISPLAY_NAME_SOURCE', 'hostname');
const defaultTheme = (readEnv('DEFAULT_THEME', 'dark') === 'light' ? 'light' : 'dark') as 'dark' | 'light';
const defaultAccentColor = readEnv('DEFAULT_ACCENT_COLOR', '#4F46E5');
function getComputedBackendUrl(port: string): string {
  const explicit = readEnv('BACKEND_URL', '');
  if (explicit) return explicit;
  if (typeof window !== 'undefined' && window.location && window.location.hostname) {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `http://${host}:${port}`;
    }
  }
  return `http://localhost:${port}`;
}

function getComputedWsUrl(port: string): string {
  const explicit = readEnv('WS_URL', '');
  if (explicit) return explicit;
  if (typeof window !== 'undefined' && window.location && window.location.hostname) {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `ws://${host}:${port}/ws-messenger`;
    }
  }
  return `ws://localhost:${port}/ws-messenger`;
}

const backendUrl = getComputedBackendUrl(httpPort);
const wsUrl = getComputedWsUrl(httpPort);

export const CONFIG = {
  appName,
  httpPort,
  backendUrl,
  wsUrl,
  udpDiscoveryPort,
  tcpMessagePort,
  defaultDisplayNameSource,
  defaultTheme,
  defaultAccentColor,
};
