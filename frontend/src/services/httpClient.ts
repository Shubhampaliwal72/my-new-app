import { CONFIG } from '../config/env';
import { electronBridge } from '../integrations/electron/bridge';
import { errorMessage } from '../types/guards';
import { backendAddress } from './backendFetch';

type ErrorOptions = {
  url: string; status?: number; statusText?: string; isNetworkError?: boolean;
  isTimeout?: boolean; isCorsError?: boolean; payload?: unknown;
};

export class ApiError extends Error {
  readonly status?: number;
  readonly statusText?: string;
  readonly isNetworkError: boolean;
  readonly isTimeout: boolean;
  readonly isCorsError: boolean;
  readonly url: string;
  readonly payload?: unknown;
  constructor(message: string, options: ErrorOptions) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status;
    this.statusText = options.statusText;
    this.isNetworkError = !!options.isNetworkError;
    this.isTimeout = !!options.isTimeout;
    this.isCorsError = !!options.isCorsError;
    this.url = options.url;
    this.payload = options.payload;
  }
}

/** A renderer cancellation stops waiting; it cannot cancel a send already accepted by Go. */
function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) { reject(signal.reason); return; }
    signal.addEventListener('abort', abort, { once: true });
    operation.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
  });
}

/** Electron's shared HTTP agent and browser fetch implement the same request boundary. */
export class BackendHttpClient {
  constructor(private baseUrl = CONFIG.backendUrl) { }
  getBaseUrl() { return electronBridge.getBackendEndpoint ? CONFIG.backendUrl : this.baseUrl; }

  async request<T>(path: string, options: RequestInit = {}, timeoutMs = 5000): Promise<T> {
    const url = backendAddress(path, this.getBaseUrl());
    const controller = new AbortController();
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    const cancel = () => controller.abort(options.signal?.reason);
    if (options.signal?.aborted) cancel();
    else options.signal?.addEventListener('abort', cancel, { once: true });
    const headers = Object.fromEntries(new Headers({ Accept: 'application/json', ...Object.fromEntries(new Headers(options.headers)) }));
    try {
      controller.signal.throwIfAborted();
      if (electronBridge.invokeBackend) {
        try {
          const reply = await abortable(electronBridge.invokeBackend(path, {
            method: options.method || 'GET', headers,
            body: typeof options.body === 'string' ? JSON.parse(options.body) : options.body,
          }), controller.signal);
          if (reply.ok) return reply.data as T;
          if (reply.status && reply.status >= 400) throw new ApiError(errorMessage(reply.data, `HTTP ${reply.status}`), {
            status: reply.status, statusText: reply.statusText, payload: reply.data, url,
          });
        } catch (error) {
          if (error instanceof ApiError || controller.signal.aborted) throw error;
          // An unavailable preload bridge can fall back to HTTP with the same message ID.
        }
      }
      const response = await fetch(url, { ...options, headers, signal: controller.signal });
      const raw = await response.text();
      let data: unknown = raw;
      if (response.headers.get('content-type')?.includes('application/json') && raw) data = JSON.parse(raw);
      if (!response.ok) throw new ApiError(errorMessage(data, `HTTP ${response.status} (${response.statusText})`), {
        status: response.status, statusText: response.statusText, payload: data, url,
      });
      return data as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (options.signal?.aborted) throw new ApiError('Request cancelled by user.', { url });
      if (timedOut) throw new ApiError(`Connection timed out (${timeoutMs}ms) reaching backend or peer.`, { url, isTimeout: true });
      throw new ApiError(`Network error: ${errorMessage(error, 'Cannot reach backend')}`, {
        url, isNetworkError: true, isCorsError: error instanceof TypeError,
      });
    } finally {
      clearTimeout(timeout);
      options.signal?.removeEventListener('abort', cancel);
    }
  }
}
