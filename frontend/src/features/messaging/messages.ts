import { isRecord, readMessage } from '../../types/guards';
import type { ConversationMessages, Message, Peer } from '../../types/messenger';
import { canTransitionStatus } from '../../types/messenger';
import { peerForKey } from '../contacts/peerIdentity';
import {latestLocalEdit} from './localMessages';
import {latestSharedDelete,latestSharedEdit} from './sharedEdits';

export const MESSAGE_STORAGE_KEY = 'lan_messenger_persisted_messages';

/** Only a bare IPv4 address aliases its endpoint. Different ports remain distinct. */
export function sameConversation(a: string, b: string): boolean {
  if (a === b) return true;
  const bareIp = /^\d{1,3}(?:\.\d{1,3}){3}$/;
  return (bareIp.test(a) && b.split(':')[0] === a) ||
    (bareIp.test(b) && a.split(':')[0] === b);
}

export function resolveConversation(messages: ConversationMessages, peerId: string): string {
  return Object.hasOwn(messages, peerId) ? peerId :
    Object.keys(messages).find(key => sameConversation(key, peerId)) ?? peerId;
}

export function messageConversation(message: Message, peers: Peer[]): string {
  const key = message.outgoing ? message.targetPeerId || message.to : message.senderPeerId || message.from;
  return peerForKey(peers,key)?.id ??
    peers.find(peer => peer.displayName === key || sameConversation(peer.ipAddress, key) &&
      (!key.includes(':') || key === `${peer.ipAddress}:${peer.tcpPort}`))?.id ?? key;
}

/** Retain messages when a discovered device moves to its current address. */
export function reconcilePeerConversations(messages: ConversationMessages, peers: Peer[]): ConversationMessages {
  let result = messages;
  for (const peer of peers) {
    const aliases = (peer.aliases || []).filter(id => id !== peer.id && Object.hasOwn(result,id));
    if (!aliases.length) continue;
    if (result === messages) result = { ...messages };
    let combined = result[peer.id] || [];
    for (const alias of aliases) {
      combined = (result[alias] || []).reduce(mergeMessage,combined);
      delete result[alias];
    }
    result[peer.id] = [...combined].sort(compareMessages);
  }
  return result;
}

export function mergeMessage(list: Message[], incoming: Message): Message[] {
  const index = list.findIndex(message => message.id === incoming.id && (!message.historyInstance||!incoming.historyInstance||message.historyInstance===incoming.historyInstance));
  if (index < 0) return [...list, incoming];
  const current = list[index];
  const status = canTransitionStatus(current.status, incoming.status) ? incoming.status : current.status;
  const next = [...list];
  if(current.deletedAt||incoming.deletedAt){next[index]={...current,...incoming,status,deletedAt:Math.max(current.deletedAt||0,incoming.deletedAt||0),body:'',fileAttachment:undefined,sharedEdit:undefined,localEdit:undefined};return next;}
  if(current.sharedDelete?.terminal||incoming.sharedDelete?.terminal){const sharedDelete=latestSharedDelete(current.sharedDelete,incoming.sharedDelete);next[index]={...current,...incoming,status,body:'',fileAttachment:undefined,sharedEdit:undefined,localEdit:undefined,sharedDelete};return next;}
  next[index] = {
    ...current, ...incoming, status,
    localEdit:latestLocalEdit(current.localEdit,incoming.localEdit),
    sharedEdit:latestSharedEdit(current.sharedEdit,incoming.sharedEdit),
    sharedDelete:latestSharedDelete(current.sharedDelete,incoming.sharedDelete),
    reactions:incoming.reactions??current.reactions,
    reactionEligible:incoming.reactionEligible??current.reactionEligible,
    sharedPin:incoming.sharedPin??current.sharedPin,
    pinEligible:incoming.pinEligible??current.pinEligible,
    errorMessage: status === 'FAILED' ? incoming.errorMessage || current.errorMessage : undefined,
    errorCode: status === 'FAILED' ? incoming.errorCode || current.errorCode : undefined
  };
  return next;
}

export function compareMessages(a: Message, b: Message): number {
  if (a.from === b.from && a.seq && b.seq) return a.seq - b.seq;
  const timeA = !a.outgoing && a.localReceiveTimestamp ? a.localReceiveTimestamp : a.timestamp;
  const timeB = !b.outgoing && b.localReceiveTimestamp ? b.localReceiveTimestamp : b.timestamp;
  return timeA - timeB || (a.seq || 0) - (b.seq || 0);
}

export function mergeHistory(current: Message[], history: Message[]): Message[] {
  return [...history.reduce((list, message) => mergeMessage(list, {
    ...message, status: message.outgoing ? message.status || 'SENDING' : 'READ',
  }), current)].sort(compareMessages);
}

export function markConversationRead(messages: ConversationMessages, peerId: string): ConversationMessages {
  const key = resolveConversation(messages, peerId), list = messages[key];
  if (!list?.some(message => !message.outgoing && message.status !== 'READ')) return messages;
  return { ...messages, [key]: list.map(message => message.outgoing ? message : { ...message, status: 'READ' }) };
}

export function clearConversation(messages: ConversationMessages, peerId: string): ConversationMessages {
  return Object.fromEntries(Object.entries(messages).filter(([key]) => !sameConversation(key, peerId)));
}

export function unreadCounts(messages: ConversationMessages): Record<string, number> {
  return Object.fromEntries(Object.entries(messages).map(([key, list]) =>
    [key, list.filter(message => !message.deletedAt && !message.outgoing && message.status !== 'READ').length]));
}

export function readPersistedMessages(value: unknown): ConversationMessages {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, list]) => Array.isArray(list)).map(([key, list]) =>
    [key, (list as unknown[]).map(readMessage).filter((message): message is NonNullable<typeof message> => message !== null)]));
}
