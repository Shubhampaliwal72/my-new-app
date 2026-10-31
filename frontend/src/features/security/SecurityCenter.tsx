import { useEffect, useState } from 'react';
import { ShieldCheck, UserPlus } from 'lucide-react';
import Dialog from '../../components/ui/Dialog';
import { readableFingerprint, securityAction } from './api';
import { useDeviceConnections } from './DeviceConnections';
import { activeRequest } from './connections';
import PairingSession from './PairingSession';

export default function SecurityCenter() {
  const { status, busy, error, refresh, action } = useDeviceConnections();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState('');
  const [revoke, setRevoke] = useState('');
  useEffect(() => {
    const show = (event: Event) => { const detail = (event as CustomEvent<unknown>).detail; if (typeof detail === 'string') setTarget(detail); setOpen(true); void refresh().catch(() => {}); };
    window.addEventListener('lymora:security', show);
    return () => window.removeEventListener('lymora:security', show);
  }, [refresh]);
  const pending = status?.sessions.filter(session => activeRequest(session.state)) || [];
  const incoming = pending.filter(session => session.state === 'compare' && !session.outgoing);
  return <>
    {!open && incoming.length > 0 && <button className="security-banner ui-button" onClick={() => setOpen(true)}><UserPlus size={18} />{incoming.length === 1 ? `${incoming[0].name || 'A nearby device'} wants to connect` : `${incoming.length} connection requests`}</button>}
    {open && <Dialog title="Device connections" description="Connect once. Chat and share files over your local network." onClose={() => { setOpen(false); setRevoke(''); }} busy={busy} className="security-dialog">
      {!status ? <p role="status">Waiting for Lymora's local service. Please try again in a moment.</p> : <>
        {status.sessions.filter(session => session.state !== 'paired').map(session => <PairingSession key={session.id} session={session} action={action} busy={busy} candidates={status.candidates} />)}
        <form onSubmit={event => { event.preventDefault(); void action(() => securityAction('connect', { target })); }} className="security-pair-form">
          <label className="ui-field">Nearby device<select required value={target} onChange={event => setTarget(event.target.value)}><option value="">Choose a device</option>{status.candidates.filter(peer => /^\d+\.\d+\.\d+\.\d+:\d+$/.test(peer.id)).map(peer => <option key={peer.id} value={peer.id}>{peer.displayName}</option>)}</select></label>
          <button className="ui-button ui-primary" disabled={busy || !target || pending.some(session => session.address === target)}>Connect</button>
          <p className="ui-muted">The other person accepts once. Only accept devices you recognize.</p>
        </form>
        <section><h3>Connected devices</h3>{!status.contacts.some(contact => !contact.revoked) && <p className="ui-muted">No connected devices yet.</p>}
          {status.contacts.filter(contact => !contact.revoked).map(contact => <article key={contact.deviceId} className="security-request">
            <strong>{contact.name}</strong><span className="ui-muted">Saved connection</span>
            <details className="ui-advanced"><summary>Connection details</summary><code className="security-fingerprint">{readableFingerprint(contact.fingerprint)}</code></details>
            {revoke === contact.deviceId ? <><p>Disconnect this device? Your history stays on this PC. Connecting again will need acceptance.</p><div className="ui-actions"><button className="ui-button" disabled={busy} onClick={() => setRevoke('')}>Keep connected</button><button className="ui-button" disabled={busy} onClick={() => void action(async () => { await securityAction('revoke', { id: contact.deviceId }); setRevoke(''); })}>Disconnect device</button></div></> : <button className="ui-button" disabled={busy} onClick={() => setRevoke(contact.deviceId)}>Disconnect device</button>}
          </article>)}
        </section>
        <details className="ui-advanced"><summary>Privacy & technical details</summary><h3><ShieldCheck size={18}/>Your device fingerprint</h3><code className="security-fingerprint">{readableFingerprint(status.fingerprint)}</code><p>Chats and file transfers use encrypted connections. Without comparing fingerprints on both PCs, the first connection cannot rule out device impersonation. Saved device keys are checked on later connections. Local history is not encrypted on disk.</p></details>
      </>}
      {error && <p className="ui-error" role="alert">{error}</p>}
    </Dialog>}
  </>;
}
