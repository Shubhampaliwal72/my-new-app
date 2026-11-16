import { CONFIG } from '../config/env';
import { electronBridge } from '../integrations/electron/bridge';
import { errorMessage } from '../types/guards';
import { HealthResponse } from '../types/health';
import { MessagePayload, Peer, SendMessageRequest } from '../types/messenger';
import { ensureUIEvent, markUIEvent, newDiagnosticID, reportObservation, startUIEvent, uiElapsed } from './diagnostics';

import type { BackendDiagnostics } from '../types/diagnostics';
import { readMessage, readPeer } from '../types/guards';
import {validClearBoundary} from '../features/messaging/clearHistory';
import {isRecord} from '../types/guards';
import { BackendHttpClient } from './httpClient';
export { ApiError } from './httpClient';

export class MessengerApiClient {
  private http: BackendHttpClient;
  constructor(baseUrl = CONFIG.backendUrl) { this.http = new BackendHttpClient(baseUrl); }
  getBaseUrl() { return this.http.getBaseUrl(); }


  /**
   * Pings the /api/health endpoint on the Go backend.
   */
  async getHealth(): Promise<HealthResponse> {
    return this.http.request<HealthResponse>('/api/health');
  }


  /**
   * Diagnostics probe for UI status checks.
   */
  async checkHealthDetailed(): Promise<{ ok: boolean; status: string; url: string; error?: string }> {
    try {
      const health = await this.getHealth();
      return { ok: true, status: health.status, url: `${this.getBaseUrl()}/api/health` };
    } catch (err: unknown) {
      return { ok: false, status: 'DOWN', url: `${this.getBaseUrl()}/api/health`, error: errorMessage(err) };
    }
  }


  /**
   * Fetches the current list of online LAN peers.
   */
  async getOnlinePeers(): Promise<Peer[]> {
    try {
      const peers = await this.http.request<unknown>('/api/peers');
      return Array.isArray(peers) ? peers.map(readPeer).filter((p): p is Peer => p !== null) : [];
    } catch {
      return [];
    }
  }


  /**
   * Fetches all known LAN peers (online and offline).
   */
  async getAllPeers(): Promise<Peer[]> {
    try {
      const peers = await this.http.request<unknown>('/api/peers/all');
      return Array.isArray(peers) ? peers.map(readPeer).filter((p): p is Peer => p !== null) : [];
    } catch {
      return [];
    }
  }


  /**
   * Triggers an immediate UDP broadcast rescan and subnet sweep.
   */
  async rescanPeers(): Promise<void> {
    await this.http.request<void>('/api/peers/rescan', { method: 'POST' });
  }


  /**
   * Pings an offline peer via direct UDP packet and fast TCP probe to attempt reconnection.
   */
  async pingPeer(ipAddress: string, tcpPort: number = CONFIG.tcpMessagePort, peerId?: string): Promise<{
    success: boolean;
    ipAddress?: string;
    tcpPort?: number;
    reachable?: boolean;
    status?: string;
    timestamp?: number;
  }> {
    return this.http.request<{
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
  async addManualPeer(ipAddress: string, displayName?: string, tcpPort: number = CONFIG.tcpMessagePort): Promise<Peer> {
    return this.http.request<Peer>('/api/peers/manual', {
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
    return this.http.request<Peer>('/api/profile');
  }


  /**
   * Retrieves network interface diagnostics and resolved active IP details.
   */
  async getDiagnostics(): Promise<BackendDiagnostics> { return this.http.request('/api/diagnostics'); }

  async getAppearOffline(): Promise<boolean> { const result=await this.http.request<{appearOffline:boolean}>('/api/settings/appear-offline'); return result.appearOffline===true; }
  async setAppearOffline(appearOffline: boolean): Promise<void> {
    await this.http.request('/api/settings/appear-offline', {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({appearOffline}),
    });
  }

  /**
   * Pre-warms TCP socket to a target peer in the background (Requirement 4).
   */
  async prewarmPeer(peerId: string): Promise<void> {
    try {
      await this.http.request<void>('/api/peers/prewarm', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ peerId }),
      }, 2500);
    } catch { }
  }


  /**
   * Resets all pooled connections on network change or power resume (Requirement 3c).
   */
  async resetConnections(): Promise<void> {
    try {
      await this.http.request<void>('/api/connections/reset', {
        method: 'POST',
      }, 2500);
    } catch { }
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
    return this.http.request('/api/profile', {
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
    const id = ensureUIEvent(request.id || newDiagnosticID(), 'message', request.targetPeerId);
    markUIEvent(id, 'http_request_started');
    const started = performance.now();
    try {
      const response = await this.http.request<unknown>(
        '/api/messages',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ...request, id: request.id || id, diagnosticId: id, uiSendToRequestMs: uiElapsed(id) }),
          signal,
        },
        customTimeoutMs
      );
      const message = readMessage(response);
      if (!message) throw new Error('Invalid send response from backend');
      return message;
    } catch (e: unknown) { markUIEvent(id, "http_error", errorMessage(e)); throw e; } finally {
      markUIEvent(id, "http_completed"); reportObservation(id, "ui_send_to_http_completed", uiElapsed(id), `request round trip ${performance.now() - started}ms; does not isolate acceptance`);
    }
  }


  /**
   * Marks conversation with a peer as read and optionally sends a read receipt.
   */
  async markAsRead(peerId: string, messageId?: string): Promise<void> {
    await this.http.request<void>(`/api/messages/${encodeURIComponent(peerId)}/read`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ messageId }),
    });
  }

  async resendFile(fileId:string,target:string,id:string):Promise<MessagePayload>{
    const response=await this.http.request<unknown>(`/api/files/${encodeURIComponent(fileId)}/send?target=${encodeURIComponent(target)}&id=${encodeURIComponent(id)}`,{method:'POST'});
    const message=readMessage(response);if(!message)throw new Error('Invalid file send response');return message;
  }


  /**
   * Broadcasts or relays typing status to a target peer.
   */
  async sendTypingStatus(targetPeerId: string, isTyping: boolean, counter?: number): Promise<void> {
    const diagnosticId = startUIEvent(newDiagnosticID(), "typing", targetPeerId);
    const started = performance.now();
    try {
      await this.http.request<void>('/api/messages/typing', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ targetPeerId, isTyping, diagnosticId, counter }),
      });
    } catch { } finally { markUIEvent(diagnosticId, 'http_completed'); reportObservation(diagnosticId, 'typing_http_round_trip', performance.now() - started); }
  }


  /**
   * Retrieves conversation history with a peer.
   */
  async getConversation(peerId: string): Promise<MessagePayload[]> {
    const history = await this.http.request<unknown>(`/api/messages/${encodeURIComponent(peerId)}`);
    if (!Array.isArray(history)) throw new Error('Invalid conversation response');
    return history.map(readMessage).filter((message): message is MessagePayload => message !== null);
  }


  /**
   * Clears all messages with a peer.
   * scope: 'me' deletes locally; 'everyone' deletes locally and sends command to delete on peer's station.
   */
  async clearConversation(_peerId: string, _scope: 'me'|'everyone'='me'): Promise<void> { throw new Error('Prepare and confirm a fixed clear scope using the Clear conversation dialog.'); }
  async getConversationState(peerId:string):Promise<{messages:MessagePayload[];epoch:string;through:string}> {
    const value=await this.http.request<unknown>('/api/messages/'+encodeURIComponent(peerId)+'?sync=true');
    if(!isRecord(value)||!Array.isArray(value.messages)||typeof value.epoch!=='string'||typeof value.through!=='string'||!validClearBoundary({epoch:value.epoch,through:value.through}))throw new Error('Invalid scoped history response');
    return {messages:value.messages.map(readMessage).filter((m):m is MessagePayload=>m!==null),epoch:value.epoch,through:value.through};
  }


  /**
   * Probes a peer target (IP or IP:port) via native Electron TCP socket or backend probe.
   */
  async probePeer(
    target: string,
    port = CONFIG.tcpMessagePort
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
    if (typeof window !== 'undefined' && electronBridge?.testTcpConnection) {
      try {
        const res = await electronBridge.testTcpConnection(host, targetPort, 2500);
        return res;
      } catch (err: unknown) {
        return {
          success: false,
          host,
          port: targetPort,
          latencyMs: 0,
          error: errorMessage(err, 'TCP test failed'),
          code: 'ERR_ELECTRON_PROBE',
        };
      }
    }

    // 2. Fallback to backend /api/peers/ping endpoint
    try {
      const res = await this.http.request<{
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
        latencyMs: res.latencyMs,
        error: res.error || null,
        message: res.message || 'Peer probe completed',
      };
    } catch (err: unknown) {
      return {
        success: false,
        host,
        port: targetPort,
        error: errorMessage(err, 'Target peer probe failed'),
        code: 'ERR_PROBE_FAILED',
      };
    }
  }
}
export const messengerApi = new MessengerApiClient();
