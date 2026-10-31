import { LockKeyhole } from 'lucide-react';
import type { Peer } from '../../types/messenger';
import { securityAction } from './api';
import { useDeviceConnections } from './DeviceConnections';
import { connectionForPeer } from './connections';
import PairingSession from './PairingSession';

export default function ConnectionNotice({ peer }: { peer: Peer }) {
  const { status, busy, error, action, refresh } = useDeviceConnections();
  const { session } = connectionForPeer(status, peer);
  return <section className="connection-notice" aria-label="Connect to device">
    {session ? <PairingSession key={session.id} session={session} action={action} busy={busy} candidates={status?.candidates} /> : <>
      <LockKeyhole size={20} aria-hidden="true" />
      <div><strong>{status ? `Connect with ${peer.displayName}` : 'Checking connection…'}</strong><p className="ui-muted">{status ? 'The other person accepts once. Then messages and files use an encrypted connection. Your local history stays here.' : 'Waiting for the local service.'}</p></div>
      <button className="ui-button ui-primary" disabled={busy || peer.status !== 'ONLINE'} onClick={() => void action(() => status ? securityAction('connect', { target: peer.id }) : refresh())}>{status ? 'Connect' : 'Try again'}</button>
    </>}
    {error && <p className="ui-error" role="alert">{error}</p>}
  </section>;
}
