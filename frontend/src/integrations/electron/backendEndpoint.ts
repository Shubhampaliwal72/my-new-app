import { electronBridge } from './bridge';
import { CONFIG } from '../../config/env';

export async function configureDesktopBackend() {
  if (!electronBridge.getBackendEndpoint) return;
  const endpoint = await electronBridge.getBackendEndpoint();
  if (!Number.isInteger(endpoint.httpPort) || endpoint.httpPort < 1 || endpoint.httpPort > 65535) throw new Error('Messaging is still starting. Please try again.');
  CONFIG.httpPort = String(endpoint.httpPort);
  CONFIG.backendUrl = `http://127.0.0.1:${endpoint.httpPort}`;
  CONFIG.loopbackBackendUrl = CONFIG.backendUrl;
  CONFIG.wsUrl = `ws://127.0.0.1:${endpoint.httpPort}/ws-messenger`;
}
