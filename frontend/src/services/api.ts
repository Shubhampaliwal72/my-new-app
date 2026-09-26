import { HealthResponse } from '../types/health';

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
      headers: {
        Accept: 'application/json',
      },
      // Timeout after 3 seconds for local loopback
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) {
      throw new Error(`Backend returned HTTP status ${response.status}: ${response.statusText}`);
    }

    return response.json();
  }
}

export const messengerApi = new MessengerApiClient();
