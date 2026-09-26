export interface Peer {
  id: string;
  displayName: string;
  ipAddress: string;
  tcpPort: number;
  status: 'ONLINE' | 'AWAY' | 'OFFLINE';
  lastSeenEpochMs: number;
  avatarUrl?: string;
}

export interface MessagePayload {
  id: string;
  type: string;
  from: string;
  to: string;
  body: string;
  timestamp: number;
  outgoing: boolean;
}

export interface SendMessageRequest {
  targetPeerId: string;
  body: string;
  type?: string;
}
