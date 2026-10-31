import type { Peer } from '../../types/messenger';
import type { SecurityStatus } from './api';

export const activeRequest = (state: string) => ['compare', 'waiting', 'confirming'].includes(state);

export function connectionForPeer(status: SecurityStatus | null, peer: Pick<Peer, 'id' | 'deviceId'>) {
  const contact = status?.contacts.find(contact => !contact.revoked &&
    (contact.conversation === peer.id || !!peer.deviceId && contact.deviceId === peer.deviceId));
  const matches = (session: SecurityStatus['sessions'][number]) => contact
    ? session.deviceId === contact.deviceId
    : session.address === peer.id || !!peer.deviceId && session.deviceId === peer.deviceId;
  const pending = status?.sessions.find(session => activeRequest(session.state) && matches(session));
  const session = pending || (!contact ? status?.sessions.find(session => session.state !== 'paired' && matches(session)) : undefined);
  return { connected: !!contact && !pending, session };
}
