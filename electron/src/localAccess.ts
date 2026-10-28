import { randomBytes } from 'node:crypto';
import type { BrowserWindow, Session, IpcMainEvent, IpcMainInvokeEvent } from 'electron';

export function createLocalToken() { return randomBytes(32).toString('hex'); }
export function localHeaders(token: string) { return { Authorization: `Bearer ${token}` }; }
export function localTarget(url: string, port: string) {
  try {
    const target = new URL(url);
    return ['http:', 'ws:'].includes(target.protocol) && ['localhost', '127.0.0.1'].includes(target.hostname) && target.port === port && !target.username && !target.password;
  } catch { return false; }
}
export function assertTrustedIpc(event: IpcMainEvent | IpcMainInvokeEvent, window: BrowserWindow | null, owned: (url: string) => boolean) {
  if (!window || window.isDestroyed() || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame || !owned(event.senderFrame.url)) throw new Error('This action is available only in the app window.');
}
export function installRendererAccess(session: Session, getWindow: () => BrowserWindow | null, owned: (url: string) => boolean, consent: () => boolean, token: string, port: string | (() => string)) {
  session.webRequest.onBeforeSendHeaders({ urls: ['http://127.0.0.1:*/*', 'http://localhost:*/*', 'ws://127.0.0.1:*/*', 'ws://localhost:*/*'] }, (details, callback) => {
    const window = getWindow();
    const fromApp = window && !window.isDestroyed() && details.webContentsId === window.webContents.id && owned(window.webContents.getURL()) && (!details.frame || details.frame === window.webContents.mainFrame);
    const headers = { ...details.requestHeaders };
    for (const name of Object.keys(headers)) if (name.toLowerCase() === 'authorization') delete headers[name];
    const activePort = typeof port === 'function' ? port() : port;
    if (fromApp && consent() && localTarget(details.url, activePort)) Object.assign(headers, localHeaders(token));
    callback({ requestHeaders: headers });
  });
}
export function backendRequest(payload: unknown) {
  const value = payload as { path?: unknown; method?: unknown; headers?: Record<string, unknown>; body?: unknown };
  if (!value || typeof value.path !== 'string' || !value.path.startsWith('/api/') || /[\r\n\\]/.test(value.path)) throw new Error('Invalid local API path.');
  const url = new URL(value.path, 'http://127.0.0.1');
  if (url.origin !== 'http://127.0.0.1' || !url.pathname.startsWith('/api/')) throw new Error('Invalid local API destination.');
  const method = typeof value.method === 'string' ? value.method.toUpperCase() : 'GET';
  if (!['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD'].includes(method)) throw new Error('Invalid local API method.');
  const headers: Record<string, string> = {};
  for (const [name, entry] of Object.entries(value.headers || {})) {
    if (['accept', 'content-type', 'pragma', 'cache-control', 'x-requested-with'].includes(name.toLowerCase()) && typeof entry === 'string' && entry.length < 4096 && !/[\r\n]/.test(entry)) headers[name] = entry;
  }
  return { path: url.pathname + url.search, method, headers, body: value.body };
}
