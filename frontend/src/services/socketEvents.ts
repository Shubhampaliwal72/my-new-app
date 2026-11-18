import { isRecord, readMessage, readPeer } from '../types/guards';
import type { MessagePayload, Peer } from '../types/messenger';

export interface TypingEventPayload {
  peerId: string;
  counter?: number;
  targetPeerId?: string;
  isTyping: boolean;
  from?: string;
  senderIp?: string;
  timestamp?: number;
  diagnosticId?: string;
}

export interface SocketEvents {
  message: MessagePayload;
  typing: TypingEventPayload;
  peers: Peer[];
  messages_cleared: { peerId: string;scoped?:boolean;epoch?:string;through?:string };
  groups: { groupId: string };
  messages_edited: {peerId:string};
}

export const TOPICS = {
  message: '/topic/messages', peers: '/topic/peers',
  typing: '/topic/typing', messages_cleared: '/topic/messages/cleared',
  groups: '/topic/groups',
  messages_edited:'/topic/messages/edited',
} satisfies Record<keyof SocketEvents, string>;
export type SocketEventName = keyof SocketEvents;

export function readSocketEvent(name: SocketEventName, value: unknown): SocketEvents[SocketEventName] | null {
  if (name === 'message') return readMessage(value);
  if (name === 'peers') {
    if (!Array.isArray(value)) return null;
    return value.map(readPeer).filter((peer): peer is Peer => peer !== null);
  }
  if (!isRecord(value)) return null;
  if(name==='messages_edited')return typeof value.peerId==='string'?{peerId:value.peerId}:null;
  if (name === 'groups') return typeof value.groupId === 'string' && /^[a-f0-9]{32}$/.test(value.groupId) ? {groupId:value.groupId} : null;
  if (name === 'messages_cleared') {
 if(typeof value.peerId!=='string')return null;
 if(value.scoped===true){if(typeof value.epoch!=='string'||!/^[a-f0-9]{32}$/.test(value.epoch)||typeof value.through!=='string'||!/^(0|[1-9][0-9]{0,19})$/.test(value.through))return null;return {peerId:value.peerId,scoped:true,epoch:value.epoch,through:value.through}}
 return {peerId:value.peerId};
 }
  const peerId = typeof value.peerId === 'string' ? value.peerId : typeof value.from === 'string' ? value.from : '';
  if (!peerId || typeof value.isTyping !== 'boolean') return null;
  return {
    peerId, isTyping: value.isTyping,
    counter: typeof value.counter === 'number' ? value.counter : undefined,
    from: typeof value.from === 'string' ? value.from : undefined,
    targetPeerId: typeof value.targetPeerId === 'string' ? value.targetPeerId : undefined,
    senderIp: typeof value.senderIp === 'string' ? value.senderIp : undefined,
    timestamp: typeof value.timestamp === 'number' ? value.timestamp : undefined,
    diagnosticId: typeof value.diagnosticId === 'string' ? value.diagnosticId : undefined,
  };
}
