import { CONFIG } from '../config/env';
import { isRecord } from '../types/guards';
import { observeSocketPayload } from './diagnostics';
import type { SocketEventName, SocketEvents } from './socketEvents';
import { readSocketEvent, TOPICS } from './socketEvents';

export type { TypingEventPayload } from './socketEvents';

type Listener = (payload: unknown) => void;

/** One socket and one subscription per topic, shared by the screen's event owner. */
export class SimpleStompClient {
  private ws: WebSocket | null = null;
  private listeners = new Map<SocketEventName, Set<Listener>>();
  private reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private connected = false;
  private reconnectAttempts = 0;
  private lastEventTime = 0;
  private lastError = '';
  private onConnected?: () => void;

  constructor(private url?: string) { }

  getDiagnosticState() {
    return {
      url: this.url ?? CONFIG.wsUrl, readyState: this.ws?.readyState ?? null, stompConnected: this.connected,
      reconnectAttempts: this.reconnectAttempts, destroyed: this.stopped, lastError: this.lastError
    };
  }
  getConnected(): boolean { return this.connected && this.ws?.readyState === 1; }
  getLastEventTime(): number { return this.lastEventTime; }

  connect(onConnected?: () => void) {
    if (onConnected) this.onConnected = onConnected;
    this.stopped = false;
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    this.reconnectTimeout = null;
    try {
      const socket = new WebSocket(this.url ?? CONFIG.wsUrl);
      this.ws = socket;
      socket.onopen = () => {
        if (this.ws !== socket) return;
        socket.send('CONNECT\naccept-version:1.1,1.2\nheart-beat:10000,10000\n\n\0');
      };
      socket.onmessage = event => {
        if (this.ws !== socket || typeof event.data !== 'string') return;
        for (const frame of event.data.split('\0')) this.handleFrame(frame);
      };
      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.ws = null;
        this.connected = false;
        this.scheduleReconnect();
      };
      socket.onerror = () => {
        if (this.ws !== socket) return;
        this.connected = false;
        this.lastError = 'WebSocket connection error';
      };
    } catch {
      this.lastError = 'WebSocket connection could not be created';
      this.scheduleReconnect();
    }
  }

  on<K extends SocketEventName>(event: K, handler: (payload: SocketEvents[K]) => void): () => void {
    let listeners = this.listeners.get(event);
    if (!listeners) this.listeners.set(event, listeners = new Set());
    // dispatch validates the event before it reaches this typed boundary.
    const listener: Listener = payload => handler(payload as SocketEvents[K]);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }

  emit<K extends SocketEventName>(event: K, payload: SocketEvents[K]) {
    const data = { ...payload, event, type: event, timestamp: Date.now() };
    if (this.ws?.readyState === 1) {
      try {
        this.ws.send(this.connected
          ? `SEND\ndestination:${TOPICS[event]}\ncontent-type:application/json\n\n${JSON.stringify(data)}\0`
          : JSON.stringify(data));
      } catch { this.lastError = 'WebSocket send failed'; }
    }
    this.dispatch(event, data);
  }

  disconnect() {
    this.stopped = true;
    this.connected = false;
    if (this.reconnectTimeout) clearTimeout(this.reconnectTimeout);
    this.reconnectTimeout = null;
    const socket = this.ws;
    this.ws = null;
    socket?.close();
  }

  private dispatch(event: SocketEventName, payload: unknown) {
    const parsed = readSocketEvent(event, payload);
    if (parsed === null) { this.lastError = `Ignored invalid ${event} event`; return; }
    this.listeners.get(event)?.forEach(listener => {
      try { listener(parsed); }
      catch { this.lastError = `Listener failed for ${event}`; }
    });
  }

  private handleFrame(raw: string) {
    const started = performance.now();
    const frame = raw.replace(/^\s+/, '');
    if (!frame) return;
    if (frame.startsWith('{')) {
      try {
        const parsed: unknown = JSON.parse(frame);
        if (isRecord(parsed)) {
          const name = parsed.event || parsed.type;
          if (typeof name === 'string' && Object.hasOwn(TOPICS, name)) this.dispatch(name as SocketEventName, parsed);
        }
      } catch { this.lastError = 'Ignored malformed JSON event'; }
      return;
    }
    const command = frame.split('\n', 1)[0].trim();
    if (command === 'CONNECTED') {
      if (this.connected) return;
      this.connected = true;
      this.reconnectAttempts = 0;
      this.lastEventTime = Date.now();
      for (const [event, destination] of Object.entries(TOPICS)) {
        this.ws?.send(`SUBSCRIBE\nid:sub-${event}\ndestination:${destination}\n\n\0`);
      }
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('lan_socket_reconnected'));
      this.onConnected?.();
      return;
    }
    if (command !== 'MESSAGE') return;
    const split = /\r?\n\r?\n/.exec(frame);
    if (!split || split.index === undefined) return;
    const destination = /^destination:(.*)$/m.exec(frame.slice(0, split.index))?.[1]?.trim();
    const name = (Object.keys(TOPICS) as SocketEventName[]).find(key => TOPICS[key] === destination);
    if (!name || !destination) return;
    try {
      const parsed: unknown = JSON.parse(frame.slice(split.index + split[0].length));
      this.lastEventTime = Date.now();
      observeSocketPayload(parsed, destination, started);
      this.dispatch(name, parsed);
    } catch { this.lastError = 'Ignored malformed STOMP payload'; }
  }

  private scheduleReconnect() {
    if (this.stopped || this.reconnectTimeout) return;
    this.reconnectAttempts++;
    const delay = Math.min(200 * Math.pow(1.5, Math.min(this.reconnectAttempts, 5)), 2000);
    this.reconnectTimeout = setTimeout(() => { this.reconnectTimeout = null; this.connect(); }, delay);
  }
}
export const messengerSocket = new SimpleStompClient();
