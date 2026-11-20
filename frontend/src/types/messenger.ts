export interface Peer {
	securityProtocol?: number;
	deviceId?: string;
	aliases?: string[];
  id: string;
  displayName: string;
  ipAddress: string;
  tcpPort: number;
  status: 'ONLINE' | 'AWAY' | 'OFFLINE';
  lastSeenEpochMs: number;
  deviceType?: 'laptop' | 'desktop' | 'mobile';
  avatarUrl?: string;
  hostname?: string;
  autoDetectedIp?: string;
  manualIpOverride?: string | null;
}

export type MessageStatus = 'SENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';

export const STATUS_PRIORITY: Record<MessageStatus, number> = {
  SENDING: 1,
  SENT: 2,
  DELIVERED: 3,
  READ: 4,
  FAILED: 0,
};

/**
 * Strict monotonic message state transition logic.
 * Forward transitions only (SENDING -> SENT -> DELIVERED -> READ), except to FAILED.
 * Once DELIVERED or READ, it can never be downgraded to FAILED or earlier by a late HTTP response.
 * FAILED can transition back to SENDING on user/automatic retry.
 */
export function canTransitionStatus(
  currentStatus: MessageStatus | string | undefined,
  nextStatus: MessageStatus | string | undefined
): boolean {
  if (!currentStatus) return true;
  if (!nextStatus) return false;
  if (currentStatus === nextStatus) return true;

  // Once DELIVERED or READ, it cannot be downgraded to FAILED or earlier
  if ((currentStatus === 'DELIVERED' || currentStatus === 'READ') && nextStatus === 'FAILED') {
    return false;
  }

  // If currently FAILED, it can transition to SENDING (on retry) or DELIVERED/READ
  if (currentStatus === 'FAILED') {
    return nextStatus === 'SENDING' || nextStatus === 'DELIVERED' || nextStatus === 'READ';
  }

  // To FAILED is allowed from SENDING or SENT
  if (nextStatus === 'FAILED') {
    return currentStatus === 'SENDING' || currentStatus === 'SENT';
  }

  const currPrio = STATUS_PRIORITY[currentStatus as MessageStatus] || 0;
  const nextPrio = STATUS_PRIORITY[nextStatus as MessageStatus] || 0;
  return nextPrio >= currPrio;
}


export interface FileAttachment {id:string;name:string;size:number;type:string;sha256:string}
export interface LocalMessageEdit { body:string; revision:number; editedAt:number }
export interface SharedMessageEdit { original:string;eligible:boolean;body:string;revision:string;editedAt:number;confirmed:number;intended:number;excluded:number;state:'original'|'received'|'pending'|'confirmed'|'not-confirmed'|'paused' }
export interface SharedMessageDelete { original:string;eligible:boolean;terminal:boolean;state:'original'|'received'|'pending'|'confirmed'|'not-confirmed'|'paused';outcome?:string;confirmed:number;intended:number;excluded:number }
export interface MessageReaction { emoji:string;count:number;reactedByMe:boolean }
export interface SharedPin { pinned:boolean;pinnedByMe:boolean;count:number;state:'none'|'received'|'pending'|'confirmed'|'not-confirmed';confirmed:number;intended:number }

export interface Message {
 historyInstance?:string;
  localEdit?: LocalMessageEdit;
  sharedEdit?: SharedMessageEdit;
  sharedDelete?: SharedMessageDelete;
  reactions?: MessageReaction[];
  reactionEligible?: boolean;
  sharedPin?: SharedPin;
  pinEligible?: boolean;
  deletedAt?: number;
  replyToMessageId?: string;
  editedAt?: number;
  groupId?: string;
  groupName?: string;
  id: string;
  seq?: number;
  localReceiveTimestamp?: number;
  type?: string;
  from: string;
  to: string;
  body: string;
  timestamp: number;
  outgoing: boolean;
  status?: MessageStatus;
  errorMessage?: string;
  errorCode?: string;
  transport?: string;
  senderPeerId?: string;
  targetPeerId?: string;
  diagnosticId?: string;
  fileAttachment?: FileAttachment;
}

export interface MessagePayload extends Message { type: string; }
export type ConversationMessages = Record<string, Message[]>;
export type ActiveTab = 'chats' | 'diagnostics' | 'groups';
export type ChatFilter = 'all' | 'unread' | 'favorites' | 'online';
export interface SharedFile {
  id: string; name: string; size: string; sender: string; senderIp: string; timestamp: number;
  status: 'completed' | 'transferring' | 'available'; progress?: number;
}

export interface PooledConnectionInfo {
  peerId: string;
  targetAddr: string;
  ageSeconds: number;
  idleSeconds: number;
  lastHeartbeatTime: string;
  missedPings: number;
  roundTripMs: number;
  status: string;
}

export interface SendMessageRequest {
  replyToMessageId?: string;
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
