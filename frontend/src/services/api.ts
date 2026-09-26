import { HealthResponse } from '../types/health';
import { Peer, MessagePayload, SendMessageRequest } from '../types/messenger';

const BACKEND_BASE_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:8080';

/**
 * MessengerApiClient: Provides typed communication methods with the local Spring Boot backend.
 */
export class MessengerApiClient {
  private baseUrl: string;

  constructor(baseUrl: string = BACKEND_BASE_URL) {
    this.baseUrl = baseUrl;
  }

  /**
   * Pings the /api/health endpoint on the Spring Boot backend.
   */
  async getHealth(): Promise<HealthResponse> {
    const response = await fetch(`${this.baseUrl}/api/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) {
      throw new Error(`Backend returned HTTP status ${response.status}: ${response.statusText}`);
    }

    return response.json();
  }

  /**
   * Fetches the current list of online LAN peers.
   */
  async getOnlinePeers(): Promise<Peer[]> {
    const response = await fetch(`${this.baseUrl}/api/peers`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  /**
   * Fetches all known LAN peers (online and offline).
   */
  async getAllPeers(): Promise<Peer[]> {
    const response = await fetch(`${this.baseUrl}/api/peers/all`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  /**
   * Triggers an immediate UDP broadcast rescan.
   */
  async rescanPeers(): Promise<void> {
    await fetch(`${this.baseUrl}/api/peers/rescan`, {
      method: 'POST',
      signal: AbortSignal.timeout(3000),
    });
  }

  /**
   * Manually adds a peer by IP and port for testing/debugging.
   */
  async addManualPeer(ipAddress: string, displayName?: string, tcpPort: number = 8889): Promise<Peer> {
    const response = await fetch(`${this.baseUrl}/api/peers/manual`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ ipAddress, displayName, tcpPort }),
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) {
      throw new Error(`Failed to add manual peer: HTTP ${response.status}`);
    }
    return response.json();
  }

  /**
   * Gets this user's identity profile.
   */
  async getProfile(): Promise<Peer> {
    const response = await fetch(`${this.baseUrl}/api/profile`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }

  /**
   * Sends a 1-to-1 message to a peer over TCP.
   */
  async sendMessage(request: SendMessageRequest): Promise<MessagePayload> {
    const response = await fetch(`${this.baseUrl}/api/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to send message: ${errorText}`);
    }
    return response.json();
  }

  /**
   * Retrieves conversation history with a peer.
   */
  async getConversation(peerId: string): Promise<MessagePayload[]> {
    const response = await fetch(`${this.baseUrl}/api/messages/${encodeURIComponent(peerId)}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  }
}

export const messengerApi = new MessengerApiClient();
