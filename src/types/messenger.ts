export interface Peer {
  id: string;
  displayName: string;
  ipAddress: string;
  tcpPort: number;
  status: 'ONLINE' | 'AWAY' | 'OFFLINE';
  lastSeenEpochMs: number;
  avatarUrl?: string;
  hostname?: string;
  autoDetectedIp?: string;
  manualIpOverride?: string | null;
}

export type MessageStatus = 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

export interface MessagePayload {
  id: string;
  type: string;
  from: string;
  to: string;
  body: string;
  timestamp: number;
  outgoing: boolean;
  status?: MessageStatus;
  errorMessage?: string;
  transport?: string;
}

export interface SendMessageRequest {
  id?: string;
  targetPeerId: string;
  body: string;
  type?: string;
}

export interface ReceiptEvent {
  type: string;
  messageId: string;
  peerId: string;
  status: MessageStatus;
}
