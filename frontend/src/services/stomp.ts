/**
 * Lightweight, zero-dependency STOMP-over-WebSocket client tailored for Spring Boot.
 * Connects directly to ws://localhost:8080/ws-messenger with auto-reconnect.
 */

import { CONFIG } from '../config/env';

type MessageHandler = (payload: any) => void;

export class SimpleStompClient {
  private url: string;
  private ws: WebSocket | null = null;
  private subscriptions: Map<string, { destination: string; handler: MessageHandler }> = new Map();
  private subCounter = 0;
  private isConnected = false;
  private reconnectTimeout: any = null;
  private isDestroyed = false;

  constructor(url: string = CONFIG.wsUrl) {
    this.url = url;
  }

  public connect(onConnected?: () => void) {
    if (this.isDestroyed) return;

    try {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        // Send STOMP CONNECT frame
        const connectFrame = 'CONNECT\naccept-version:1.1,1.2\nheart-beat:10000,10000\n\n\0';
        this.ws?.send(connectFrame);
      };

      this.ws.onmessage = (event) => {
        const raw = event.data.toString();
        this.handleFrame(raw, onConnected);
      };

      this.ws.onclose = () => {
        this.isConnected = false;
        this.scheduleReconnect();
      };

      this.ws.onerror = () => {
        this.isConnected = false;
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private handleFrame(raw: string, onConnected?: () => void) {
    const lines = raw.split('\n');
    const command = lines[0].trim();

    if (command === 'CONNECTED') {
      this.isConnected = true;
      if (onConnected) onConnected();

      // Re-subscribe all registered destinations
      for (const [id, sub] of this.subscriptions.entries()) {
        this.sendSubscribe(id, sub.destination);
      }
    } else if (command === 'MESSAGE') {
      let bodyIndex = -1;
      let dest = '';

      for (let i = 1; i < lines.length; i++) {
        if (lines[i].startsWith('destination:')) {
          dest = lines[i].substring('destination:'.length).trim();
        } else if (lines[i] === '' || lines[i] === '\r') {
          bodyIndex = i + 1;
          break;
        }
      }

      if (bodyIndex !== -1) {
        const rawBody = lines.slice(bodyIndex).join('\n').replace(/\0.*$/, '').trim();
        try {
          const parsed = JSON.parse(rawBody);
          for (const sub of this.subscriptions.values()) {
            if (sub.destination === dest) {
              sub.handler(parsed);
            }
          }
        } catch {
          // Non-JSON payload
        }
      }
    }
  }

  public subscribe(destination: string, handler: MessageHandler): string {
    const subId = `sub-${this.subCounter++}`;
    this.subscriptions.set(subId, { destination, handler });

    if (this.isConnected) {
      this.sendSubscribe(subId, destination);
    }
    return subId;
  }

  private sendSubscribe(subId: string, destination: string) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const frame = `SUBSCRIBE\nid:${subId}\ndestination:${destination}\nack:auto\n\n\0`;
      this.ws.send(frame);
    }
  }

  public unsubscribe(subId: string) {
    this.subscriptions.delete(subId);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(`UNSUBSCRIBE\nid:${subId}\n\n\0`);
    }
  }

  private scheduleReconnect() {
    if (this.isDestroyed || this.reconnectTimeout) return;
    this.reconnectTimeout = setTimeout(() => {
      this.reconnectTimeout = null;
      this.connect();
    }, 4000);
  }

  public disconnect() {
    this.isDestroyed = true;
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
    }
    this.ws = null;
  }
}
