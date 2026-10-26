import { useState } from 'react';
import { Crown, RefreshCw } from 'lucide-react';
import Dialog from '../../components/ui/Dialog';
import Presence from '../../components/ui/Presence';
import { getInitials } from '../../components/IdentityCard';
import type { Peer } from '../../types/messenger';
import { errorMessage } from '../../types/guards';
import { peerForKey } from '../contacts/peerIdentity';
import { groupsApi } from './api';
import type { Group } from './types';

export default function GroupMembersDialog({ group, peers, close, reload }: { group: Group; peers: Peer[]; close: () => void; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const retry = async () => { setBusy(true); setError(''); try { await groupsApi.retryInvitations(group.id); await reload(); } catch (failure) { setError(errorMessage(failure)); } finally { setBusy(false); } };
  const canRetry = group.selfId === group.ownerId && Object.values(group.invitations).some(status => status === 'FAILED');
  return <Dialog title={group.name} description={`${group.members.length} members · shared LAN group`} onClose={close} busy={busy} footer={canRetry ? <button className="ui-button" disabled={busy} onClick={() => void retry()}><RefreshCw size={15} />Resend failed invitations</button> : undefined}>
    <div className="group-member-list">{group.members.map(member => {
      const self = member.id === group.selfId, online = self || peerForKey(peers, member.id)?.status === 'ONLINE';
      const invitation = group.invitations[member.id];
      return <div key={member.id} className="group-member-row"><span className="ui-avatar" aria-hidden="true">{getInitials(member.displayName)}</span><div><strong>{member.displayName}{self ? ' (You)' : ''}</strong><Presence online={online} self={self} />{!self && invitation && <small className={invitation === 'FAILED' ? 'text-error' : 'text-muted'}>{invitation === 'DELIVERED' ? 'Invitation delivered' : invitation === 'FAILED' ? 'Invitation not delivered' : 'Sending invitation…'}</small>}</div>{member.id === group.ownerId && <span className="group-creator"><Crown size={13} aria-hidden="true" />Creator</span>}</div>;
    })}</div>
    {error && <p role="alert" className="ui-error">{error}</p>}
  </Dialog>;
}
