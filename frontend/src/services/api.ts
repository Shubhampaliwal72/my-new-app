import { HealthResponse } from '../types/health';
import { Peer, MessagePayload, SendMessageRequest } from '../types/messenger';

const BACKEND_BASE_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8080';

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
 * MessengerApiClient: Provides typed communication methods with the local Spring Boot backend.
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
   * Internal request wrapper with detailed error diagnostics.
   */
  private async request<T>(path: string, options: RequestInit = {}, customTimeoutMs = 4000): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), customTimeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          ...(options.headers || {}),
        },
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        let errorDetails = '';
        try {
          const errorJson = await response.json();
          errorDetails = errorJson.message || errorJson.error || JSON.stringify(errorJson);
        } catch {
          errorDetails = await response.text().catch(() => '');
        }

        const msg = errorDetails
          ? `HTTP ${response.status} (${response.statusText}): ${errorDetails}`
          : `HTTP ${response.status} (${response.statusText})`;

        console.error(`[LAN Messenger API Error] ${options.method || 'GET'} ${url} failed:`, {
          status: response.status,
          statusText: response.statusText,
          details: errorDetails,
        });

        throw new ApiError(msg, {
          status: response.status,
          statusText: response.statusText,
          url,
        });
      }

      // Check content type
      const contentType = response.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        return (await response.json()) as T;
      }
      return (await response.text()) as unknown as T;
    } catch (err: any) {
      clearTimeout(timeoutId);

      if (err instanceof ApiError) {
        throw err;
      }

      const isTimeout = err.name === 'AbortError' || err.name === 'TimeoutError';
      const isFailedToFetch =
        err.name === 'TypeError' &&
        (err.message === 'Failed to fetch' || err.message.toLowerCase().includes('fetch'));

      let friendlyMessage = '';
      if (isTimeout) {
        friendlyMessage = `Connection timed out (${customTimeoutMs}ms) reaching backend at ${this.baseUrl}. The backend may be booting up or unreachable.`;
      } else if (isFailedToFetch) {
        friendlyMessage = `Cannot reach backend at ${this.baseUrl} (Connection refused or CORS restriction). Verify the Spring Boot backend process is running on port 8080.`;
      } else {
        friendlyMessage = `Network error: ${err.message || 'Unknown network error'}`;
      }

      console.error(`[LAN Messenger Network Failure] ${options.method || 'GET'} ${url}:`, {
        originalError: err,
        isTimeout,
        isFailedToFetch,
        friendlyMessage,
      });

      throw new ApiError(friendlyMessage, {
        isTimeout,
        isNetworkError: !isTimeout,
        isCorsError: isFailedToFetch,
        url,
      });
    }
  }

  /**
   * Pings the /api/health endpoint on the Spring Boot backend.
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
    return this.request<Peer[]>('/api/peers');
  }

  /**
   * Fetches all known LAN peers (online and offline).
   */
  async getAllPeers(): Promise<Peer[]> {
    return this.request<Peer[]>('/api/peers/all');
  }

  /**
   * Triggers an immediate UDP broadcast rescan and subnet sweep.
   */
  async rescanPeers(): Promise<void> {
    await this.request<void>('/api/peers/rescan', { method: 'POST' });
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
  async getDiagnostics(): Promise<{
    status: string;
    activeIp: string;
    autoDetectedIp: string;
    manualIpOverride: string | null;
    hostname: string;
    resolvedViaNetworkUtils: string;
    osName: string;
    osVersion: string;
    osArch: string;
    interfaces: Array<{
      name: string;
      displayName: string;
      isUp: boolean;
      isLoopback: boolean;
      isVirtual: boolean;
      isEligible: boolean;
      ipv4Addresses: string[];
    }>;
  }> {
    return this.request('/api/diagnostics');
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
   */
  async sendMessage(request: SendMessageRequest): Promise<MessagePayload> {
    return this.request<MessagePayload>(
      '/api/messages',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      },
      6000
    );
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
   * Retrieves conversation history with a peer.
   */
  async getConversation(peerId: string): Promise<MessagePayload[]> {
    return this.request<MessagePayload[]>(`/api/messages/${encodeURIComponent(peerId)}`);
  }
}

export const messengerApi = new MessengerApiClient();
