import type { Peer } from '../../types/messenger';
import type { TypingEventPayload } from '../../services/socketEvents';
import { peerForKey } from '../contacts/peerIdentity';

/** Name collisions and retired offline rows cannot suppress a live endpoint. */
export function typingIdentity(peers: Peer[], profile: { ipAddress?: string; tcpPort?: number }, event: TypingEventPayload): string[] {
  const self = `${profile.ipAddress}:${profile.tcpPort}`;
  if (event.peerId === self || event.peerId === 'self-station') return [];
  const peer = peerForKey(peers, event.peerId) || peerForKey(peers, event.senderIp) || peerForKey(peers, event.from);
  if (peer) return peer.status === 'OFFLINE' ? [] : [peer.id];
  if (event.senderIp === profile.ipAddress && !event.peerId.includes(':')) return [];
  return event.peerId.includes(':') ? [event.peerId] : [];
}
