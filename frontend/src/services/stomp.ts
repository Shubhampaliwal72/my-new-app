import { observeSocketPayload } from './diagnostics';
/**
 * Lightweight, zero-dependency STOMP-over-WebSocket client for the Go STOMP endpoint.
 * Connects directly to the configured /ws-messenger endpoint with auto-reconnect.
 */

import { CONFIG } from '../config/env';

type MessageHandler = (payload: any) => void;

export interface TypingEventPayload {
  peerId: string;
  targetPeerId?: string;
  isTyping: boolean;
  from?: string;
  timestamp?: number;
}

export class SimpleStompClient {
  private url: string;
  private ws: WebSocket | null = null;
  private subscriptions: Map<string, { destination: string; handler: MessageHandler }> = new Map();
  private eventListeners: Map<string, Set<MessageHandler>> = new Map();
  private subCounter = 0;
  private isConnected = false;
  private reconnectTimeout: any = null;
  private isDestroyed = false;
  private hasTypingSubscription = false;

  private reconnectAttempts = 0;
  private lastEventTime: number = 0;

  constructor(url: string = CONFIG.wsUrl) {
    this.url = url;
  }

  public getDiagnosticState() {return {url:this.url,readyState:this.ws?.readyState ?? null,stompConnected:this.isConnected,reconnectAttempts:this.reconnectAttempts,destroyed:this.isDestroyed};}

  public getConnected(): boolean {
    return this.isConnected && this.ws?.readyState === WebSocket.OPEN;
  }

  public getLastEventTime(): number {
    return this.lastEventTime;
  }

  public connect(onConnected?: () => void) {
    if (this.isDestroyed) return;

    // Prevent duplicate connection attempts while already CONNECTING or OPEN
    if (this.ws) {
      if (this.ws.readyState === WebSocket.CONNECTING) {
        return;
      }
      if (this.ws.readyState === WebSocket.OPEN) {
        if (this.isConnected && onConnected) {
          onConnected();
        }
        return;
      }
      // If CLOSING or CLOSED, clean up handlers
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onclose = null;
        this.ws.onerror = null;
        this.ws.close();
      } catch {}
      this.ws = null;
    }

    try {
      const socket = new WebSocket(this.url);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.reconnectAttempts = 0;
        if (socket.readyState === WebSocket.OPEN) {
          try {
            // Send STOMP CONNECT frame
            const connectFrame = 'CONNECT\naccept-version:1.1,1.2\nheart-beat:10000,10000\n\n\0';
            socket.send(connectFrame);
          } catch (err) {
            console.warn('Socket connect frame send ignored:', err);
          }
        }
      };

      socket.onmessage = (event) => {
        if (this.ws !== socket) return;
        const raw = event.data?.toString() || '';
        this.handleFrame(raw, onConnected);
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.isConnected = false;
        this.scheduleReconnect();
      };

      socket.onerror = () => {
        if (this.ws !== socket) return;
        this.isConnected = false;
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private triggerListeners(event: string, data: any) {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach((handler) => {
        try {
          handler(data);
        } catch (err) {
          console.error(`Error in listener for ${event}:`, err);
        }
      });
    }
  }

  private handleFrame(raw: string, onConnected?: () => void) {
    const diagnosticStarted=performance.now();
    const trimmed = raw.trim();

    // Check for raw JSON frames
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        const eventName = parsed.event || parsed.type;
        if (eventName) {
          this.triggerListeners(eventName, parsed);
        }
      } catch {}
    }

    const lines = raw.split('\n');
    const command = lines[0].trim();

    if (command === 'CONNECTED') {
      this.isConnected = true;
      this.lastEventTime = Date.now();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('lan_socket_reconnected'));
      }
      if (onConnected) onConnected();

      // Ensure standard topics are subscribed
      this.sendSubscribe('sub-messages', '/topic/messages');
      this.sendSubscribe('sub-peers', '/topic/peers');
      this.sendSubscribe('sub-typing', '/topic/typing');
      this.sendSubscribe('sub-messages-cleared', '/topic/messages/cleared');

      // Re-subscribe all registered destinations
      for (const [id, sub] of this.subscriptions.entries()) {
        this.sendSubscribe(id, sub.destination);
      }
    } else if (command === 'MESSAGE') {
      this.lastEventTime = Date.now();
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
          observeSocketPayload(parsed,dest,diagnosticStarted);
          for (const sub of this.subscriptions.values()) {
            if (sub.destination === dest) {
              sub.handler(parsed);
            }
          }
          if (dest === '/topic/typing') {
            this.triggerListeners('typing', parsed);
          } else if (dest === '/topic/messages') {
            this.triggerListeners('message', parsed);
          } else if (dest === '/topic/messages/cleared') {
            this.triggerListeners('messages_cleared', parsed);
          } else if (dest === '/topic/peers') {
            this.triggerListeners('peers', parsed);
          } else if (parsed.event) {
            this.triggerListeners(parsed.event, parsed);
          }
        } catch {
          // Non-JSON payload
        }
      }
    }
  }

  /**
   * Emits a socket event over STOMP/WebSocket and dispatches directly to local listeners.
   */
  public emit(event: string, payload: any) {
    const data = typeof payload === 'object' && payload !== null ? payload : { value: payload };
    const eventPayload = { event, type: event, ...data, timestamp: Date.now() };

    // 1. Send over WebSocket if connected
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        if (this.isConnected) {
          const dest = event === 'typing' ? '/topic/typing' : `/topic/${event}`;
          const frame = `SEND\ndestination:${dest}\ncontent-type:application/json\n\n${JSON.stringify(eventPayload)}\0`;
          this.ws.send(frame);
        } else {
          this.ws.send(JSON.stringify(eventPayload));
        }
      } catch (err) {
        console.warn('Socket emit ignored:', err);
      }
    }

    // 2. Dispatch to internal in-memory listeners
    this.triggerListeners(event, eventPayload);
  }

  /**
   * Subscribes to a socket event.
   */
  public on(event: string, handler: MessageHandler): () => void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }
    this.eventListeners.get(event)!.add(handler);

    // Auto-subscribe STOMP topic if subscribing to typing
    if (event === 'typing' && !this.hasTypingSubscription) {
      this.hasTypingSubscription = true;
      this.subscribe('/topic/typing', (payload) => {
        this.triggerListeners('typing', payload);
      });
    }

    return () => {
      this.eventListeners.get(event)?.delete(handler);
    };
  }

  public send(destination: string, payload: any) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.isConnected) {
      try {
        const body = typeof payload === 'string' ? payload : JSON.stringify(payload);
        const frame = `SEND\ndestination:${destination}\ncontent-type:application/json\n\n${body}\0`;
        this.ws.send(frame);
      } catch (err) {
        console.warn('Socket send ignored:', err);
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
      try {
        const frame = `SUBSCRIBE\nid:${subId}\ndestination:${destination}\nack:auto\n\n\0`;
        this.ws.send(frame);
      } catch (err) {
        console.warn('Socket subscribe ignored:', err);
      }
    }
  }

  public unsubscribe(subId: string) {
    this.subscriptions.delete(subId);
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(`UNSUBSCRIBE\nid:${subId}\n\n\0`);
      } catch (err) {
        console.warn('Socket unsubscribe ignored:', err);
      }
    }
  }

  private scheduleReconnect() {
    if (this.isDestroyed || this.reconnectTimeout) return;
    this.reconnectAttempts++;
    // Reconnect immediately with capped backoff (maximum 2 seconds)
    const delay = Math.min(200 * Math.pow(1.5, Math.min(this.reconnectAttempts, 5)), 2000);
    this.reconnectTimeout = setTimeout(() => {
      this.reconnectTimeout = null;
      this.connect();
    }, delay);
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

/**
 * Shared singleton WebSocket / socket instance for the LAN Messenger client.
 */
export const messengerSocket = new SimpleStompClient();
