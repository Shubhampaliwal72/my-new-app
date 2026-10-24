import { startUIEvent, ensureUIEvent, newDiagnosticID, markUIEvent, uiElapsed, reportObservation } from './diagnostics';
import { HealthResponse } from '../types/health';
import { Peer, MessagePayload, SendMessageRequest, PooledConnectionInfo } from '../types/messenger';
import { CONFIG } from '../config/env';

const BACKEND_BASE_URL = CONFIG.backendUrl;

/**
 * Detailed API Error with actionable diagnosis information.
 */
export class ApiError extends Error {
  public status?: number;
  public statusText?: string;
  public isNetworkError: boolean;
  public isTimeout: boolean;
  public isCorsError: boolean;
  public url: string;

  constructor(
    message: string,
    options: {
      status?: number;
      statusText?: string;
      isNetworkError?: boolean;
      isTimeout?: boolean;
      isCorsError?: boolean;
      url: string;
    }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options.status;
    this.statusText = options.statusText;
    this.isNetworkError = !!options.isNetworkError;
    this.isTimeout = !!options.isTimeout;
    this.isCorsError = !!options.isCorsError;
    this.url = options.url;
  }
}

/**
 * MessengerApiClient: Provides typed communication methods with the local Go backend.
 * Features robust error categorization (CORS vs Timeout vs Network vs HTTP 4xx/5xx).
 */
export class MessengerApiClient {
  private baseUrl: string;

  constructor(baseUrl: string = BACKEND_BASE_URL) {
    this.baseUrl = baseUrl;
  }

  public getBaseUrl(): string {
    return this.baseUrl;
  }

  /**
   * Internal request wrapper with connection reuse.
   * In Electron, routes through electronAPI.invokeBackend which uses a shared keep-alive HTTP agent
   * to eliminate local TCP port exhaustion (avoiding TIME_WAIT socket accumulation).
   * In browser preview, uses fetch with keep-alive headers directly against baseUrl.
   */
  private async request<T>(path: string, options: RequestInit = {}, customTimeoutMs = 5000): Promise<T> {
    // 1. In Electron desktop runtime: prioritize IPC bridge with persistent keep-alive agent
    if (typeof window !== 'undefined' && (window as any).electronAPI?.invokeBackend) {
      try {
        const bodyPayload = options.body
          ? typeof options.body === 'string'
            ? JSON.parse(options.body)
            : options.body
          : undefined;

        const ipcRes = await (window as any).electronAPI.invokeBackend(path, {
          method: options.method || 'GET',
          headers: (options.headers as any) || {},
          body: bodyPayload,
        });

        if (ipcRes?.ok) {
          return ipcRes.data as T;
        }
        if (ipcRes?.status && ipcRes.status >= 400) {
          const errData = ipcRes.data || {};
          const msg = errData.errorMessage || errData.message || errData.error || `HTTP ${ipcRes.status}: ${ipcRes.statusText || 'Error'}`;
          const error = new ApiError(msg, {
            status: ipcRes.status,
            statusText: ipcRes.statusText,
            url: `backend:${path}`,
          });
          (error as any).payload = errData;
          throw error;
        }
      } catch (ipcErr: any) {
        if (ipcErr instanceof ApiError) throw ipcErr;
        // Fall back to direct fetch if IPC had an unexpected bridge issue
      }
    }

    // 2. Direct fetch with keep-alive
    const targetBase = this.baseUrl || 'http://127.0.0.1:8085';
    const url = `${targetBase}${path}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(new Error(`Request timed out after ${customTimeoutMs}ms`)), customTimeoutMs);

    if (options.signal) {
      if (options.signal.aborted) {
        controller.abort(options.signal.reason);
      } else {
        options.signal.addEventListener('abort', () => {
          controller.abort(options.signal?.reason);
        });
      }
    }

    let lastErr: any = null;
    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          Connection: 'keep-alive',
          ...(options.headers || {}),
        },
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        let errorDetails = '';
        let errorJson: any = null;
        try {
          errorJson = await response.json();
          errorDetails =
            errorJson.errorMessage ||
            errorJson.message ||
            errorJson.error ||
            (errorJson.status === 'FAILED' ? `Delivery failed: Target peer is unreachable on TCP port.` : '') ||
            JSON.stringify(errorJson);
        } catch {
          errorDetails = await response.text().catch(() => '');
        }

        const msg = errorDetails
          ? `HTTP ${response.status} (${response.statusText}): ${errorDetails}`
          : `HTTP ${response.status} (${response.statusText})`;

        const error = new ApiError(msg, {
          status: response.status,
          statusText: response.statusText,
          url,
        });
        (error as any).payload = errorJson;
        throw error;
      }

      const contentType = response.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        return (await response.json()) as T;
      }
      return (await response.text()) as unknown as T;
    } catch (err: any) {
      clearTimeout(timeoutId);
      lastErr = err;

      if (err instanceof ApiError) {
        throw err;
      }

      if (options.signal?.aborted) {
        throw new ApiError('Request cancelled by user.', { isTimeout: false, url });
      }
    }

    const isTimeout = lastErr?.name === 'AbortError' || lastErr?.name === 'TimeoutError' || lastErr?.message?.includes('timed out');
    const isFailedToFetch = lastErr?.name === 'TypeError' && (lastErr?.message === 'Failed to fetch' || lastErr?.message?.toLowerCase()?.includes('fetch'));

    let friendlyMessage = '';
    if (isTimeout) {
      friendlyMessage = `Connection timed out (${customTimeoutMs}ms) reaching backend or peer.`;
    } else if (isFailedToFetch) {
      friendlyMessage = `Cannot reach backend on port 8085. Verify the Go backend process is running.`;
    } else {
      friendlyMessage = `Network error: ${lastErr?.message || 'Unknown network error'}`;
    }

    throw new ApiError(friendlyMessage, {
      isTimeout,
      isNetworkError: !isTimeout,
      isCorsError: isFailedToFetch,
      url: `${this.baseUrl}${path}`,
    });
  }

  /**
   * Pings the /api/health endpoint on the Go backend.
   */
  async getHealth(): Promise<HealthResponse> {
    return this.request<HealthResponse>('/api/health');
  }

  /**
   * Diagnostics probe for UI status checks.
   */
  async checkHealthDetailed(): Promise<{ ok: boolean; status: string; url: string; error?: string }> {
    try {
      const health = await this.getHealth();
      return { ok: true, status: health.status, url: `${this.baseUrl}/api/health` };
    } catch (err: any) {
      return { ok: false, status: 'DOWN', url: `${this.baseUrl}/api/health`, error: err.message };
    }
  }

  /**
   * Fetches the current list of online LAN peers.
   */
  async getOnlinePeers(): Promise<Peer[]> {
    try {
      const peers = await this.request<Peer[]>('/api/peers');
      return Array.isArray(peers) ? peers : [];
    } catch {
      return [];
    }
  }

  /**
   * Fetches all known LAN peers (online and offline).
   */
  async getAllPeers(): Promise<Peer[]> {
    try {
      const peers = await this.request<Peer[]>('/api/peers/all');
      return Array.isArray(peers) ? peers : [];
    } catch {
      return [];
    }
  }

  /**
   * Triggers an immediate UDP broadcast rescan and subnet sweep.
   */
  async rescanPeers(): Promise<void> {
    await this.request<void>('/api/peers/rescan', { method: 'POST' });
  }

  /**
   * Pings an offline peer via direct UDP packet and fast TCP probe to attempt reconnection.
   */
  async pingPeer(ipAddress: string, tcpPort: number = 8889, peerId?: string): Promise<{
    success: boolean;
    ipAddress?: string;
    tcpPort?: number;
    reachable?: boolean;
    status?: string;
    timestamp?: number;
  }> {
    return this.request<{
      success: boolean;
      ipAddress?: string;
      tcpPort?: number;
      reachable?: boolean;
      status?: string;
      timestamp?: number;
    }>('/api/peers/ping', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ipAddress, tcpPort, peerId }),
    });
  }

  /**
   * Manually adds a peer by IP and port for testing/debugging.
   */
  async addManualPeer(ipAddress: string, displayName?: string, tcpPort: number = 8889): Promise<Peer> {
    return this.request<Peer>('/api/peers/manual', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ipAddress, displayName, tcpPort }),
    });
  }

  /**
   * Gets this user's identity profile.
   */
  async getProfile(): Promise<Peer> {
    return this.request<Peer>('/api/profile');
  }

  /**
   * Retrieves network interface diagnostics and resolved active IP details.
   */
  async getTimingDiagnostics(): Promise<any> { return this.request("/api/diagnostics"); }

  async getDiagnostics(): Promise<{
    status: string;
    engine?: string;
    backendReachable?: boolean;
    activeIp?: string;
    autoDetectedIp?: string;
    manualIpOverride?: string | null;
    hostname?: string;
    osName?: string;
    osVersion?: string;
    osArch?: string;
    udpBound?: boolean;
    tcpBound?: boolean;
    bindFailed?: boolean;
    interfaceName?: string;
    ipAddress?: string;
    broadcastIP?: string;
    broadcastInterface?: string;
    packetsSent?: number;
    packetsRecv?: number;
    lastRecvTime?: string;
    lastRecvIP?: string;
    lastRecvType?: string;
    lastSentTime?: string;
    lastSentTarget?: string;
    distinctSourceIPsCount?: number;
    uptimeSeconds?: number;
    lastDiscoveryPacketSent?: string;
    lastDiscoveryPacketRecv?: string;
    allPeersCount?: number;
    onlinePeersCount?: number;
    peersFound?: number;
    appearOffline?: boolean;
    pooledConnectionsCount?: number;
    pooledConnections?: Array<PooledConnectionInfo>;
    retriesPerformed?: number;
    adapters?: Array<{
      name: string;
      ip: string;
      hasGateway: boolean;
      isPreferred: boolean;
    }>;
  }> {
    return this.request('/api/diagnostics');
  }

  /**
   * Pre-warms TCP socket to a target peer in the background (Requirement 4).
   */
  async prewarmPeer(peerId: string): Promise<void> {
    try {
      await this.request<void>('/api/peers/prewarm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ peerId }),
      }, 2500);
    } catch {}
  }

  /**
   * Resets all pooled connections on network change or power resume (Requirement 3c).
   */
  async resetConnections(): Promise<void> {
    try {
      await this.request<void>('/api/connections/reset', {
        method: 'POST',
      }, 2500);
    } catch {}
  }

  /**
   * Updates this user's display name and/or manual IP override.
   */
  async updateProfile(
    displayName: string,
    manualIpOverride?: string | null
  ): Promise<{
    status: string;
    displayName: string;
    ipAddress: string;
    hostname: string;
    autoDetectedIp?: string;
    manualIpOverride?: string;
  }> {
    return this.request('/api/profile', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        displayName,
        manualIpOverride: manualIpOverride !== undefined ? manualIpOverride : null,
      }),
    });
  }

  /**
   * Sends a 1-to-1 message to a peer over TCP.
   * Uses a tight 4500ms deadline (with transparent 1-time retry on the backend).
   */
  async sendMessage(request: SendMessageRequest, signal?: AbortSignal, customTimeoutMs = 4500): Promise<MessagePayload> {
    const id=ensureUIEvent(request.id || newDiagnosticID(),'message',request.targetPeerId);
    markUIEvent(id,'http_request_started');
    const started=performance.now();
    try { return await this.request<MessagePayload>(
      '/api/messages',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({...request,diagnosticId:id,uiSendToRequestMs:uiElapsed(id)}),
        signal,
      },
      customTimeoutMs
    ); } catch(e:any) {markUIEvent(id,"http_error",e.message);throw e;} finally {
      markUIEvent(id,"http_completed");reportObservation(id,"ui_send_to_http_completed",uiElapsed(id),`request round trip ${performance.now()-started}ms; does not isolate acceptance`);
    }
  }

  /**
   * Marks conversation with a peer as read and optionally sends a read receipt.
   */
  async markAsRead(peerId: string, messageId?: string): Promise<void> {
    await this.request<void>(`/api/messages/${encodeURIComponent(peerId)}/read`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messageId }),
    });
  }

  /**
   * Broadcasts or relays typing status to a target peer.
   */
  async sendTypingStatus(targetPeerId: string, isTyping: boolean): Promise<void> {
    const diagnosticId=startUIEvent(newDiagnosticID(),"typing",targetPeerId);
    const started=performance.now();
    try {
      await this.request<void>('/api/messages/typing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ targetPeerId, isTyping, diagnosticId }),
      });
    } catch {} finally {markUIEvent(diagnosticId,'http_completed');reportObservation(diagnosticId,'typing_http_round_trip',performance.now()-started);}
  }

  /**
   * Retrieves conversation history with a peer.
   */
  async getConversation(peerId: string): Promise<MessagePayload[]> {
    return this.request<MessagePayload[]>(`/api/messages/${encodeURIComponent(peerId)}`);
  }

  /**
   * Clears all messages with a peer.
   * scope: 'me' deletes locally; 'everyone' deletes locally and sends command to delete on peer's station.
   */
  async clearConversation(peerId: string, scope: 'me' | 'everyone' = 'me'): Promise<void> {
    await this.request<void>(`/api/messages/${encodeURIComponent(peerId)}?scope=${scope}`, {
      method: 'DELETE',
    });
  }

  /**
   * Probes a peer target (IP or IP:port) via native Electron TCP socket or backend probe.
   */
  async probePeer(
    target: string,
    port = 8889
  ): Promise<{
    success: boolean;
    host: string;
    port: number;
    latencyMs?: number;
    error?: string | null;
    code?: string;
    message?: string;
  }> {
    let host = target.trim();
    let targetPort = port;
    if (host.includes(':')) {
      const parts = host.split(':');
      host = parts[0];
      targetPort = parseInt(parts[1], 10) || port;
    }

    // 1. Direct Electron TCP socket probe (same as PowerShell Test-NetConnection)
    if (typeof window !== 'undefined' && (window as any).electronAPI?.testTcpConnection) {
      try {
        const res = await (window as any).electronAPI.testTcpConnection(host, targetPort, 2500);
        return res;
      } catch (err: any) {
        return {
          success: false,
          host,
          port: targetPort,
          latencyMs: 0,
          error: err?.message || 'TCP test failed',
          code: 'ERR_ELECTRON_PROBE',
        };
      }
    }

    // 2. Fallback to backend /api/peers/ping endpoint
    try {
      const res = await this.request<{
        success: boolean;
        host?: string;
        port?: number;
        latencyMs?: number;
        error?: string | null;
        message?: string;
      }>('/api/peers/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ipAddress: host, tcpPort: targetPort, peerId: `${host}:${targetPort}` }),
      }, 3000);
      return {
        success: res.success !== false,
        host,
        port: targetPort,
        latencyMs: Math.max(1, res.latencyMs || 5),
        error: res.error || null,
        message: res.message || 'Peer probe completed',
      };
    } catch (err: any) {
      return {
        success: false,
        host,
        port: targetPort,
        error: err?.message || 'Target peer probe failed',
        code: 'ERR_PROBE_FAILED',
      };
    }
  }
}

export const messengerApi = new MessengerApiClient();
