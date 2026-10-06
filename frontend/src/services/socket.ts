/**
 * Socket Client Service for LAN Messenger
 * Provides event-based communication over WebSocket with fallback to local event bus.
 */

import { messengerSocket, SimpleStompClient, TypingEventPayload } from './stomp';

export { messengerSocket, SimpleStompClient };
export type { TypingEventPayload };
export default messengerSocket;
