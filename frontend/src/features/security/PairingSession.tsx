import { useId, useState } from 'react';
import { readableFingerprint, securityAction, type PairSession } from './api';
import type { SecurityStatus } from './api';

type Props = { session: PairSession; action: (operation: () => Promise<unknown>) => void; busy?: boolean; candidates?: SecurityStatus['candidates'] };

export default function PairingSession({ session, action, busy, candidates = [] }: Props) {
  const field = useId(), [link, setLink] = useState(session.address);
  const pending = ['waiting', 'confirming'].includes(session.state);
  return <article className="security-request">
    <strong>{session.name || 'Nearby device'}</strong>
    {session.state === 'compare' ? <>
      <p>{session.outgoing ? 'Connect to this device for encrypted chats?' : 'Wants to connect for encrypted chats. Accept only if you expect this request.'}</p>
      <p className="ui-muted">Your local conversation history stays on this PC.</p>
      <details className="ui-advanced"><summary>Optional: compare connection fingerprints</summary>
        <p>For extra protection against someone impersonating a device, compare every group below on both screens before accepting. Reject if they differ.</p>
        <code className="security-fingerprint" aria-label="Full connection verification fingerprint">{readableFingerprint(session.comparison)}</code>
      </details>
      {candidates.some(peer => peer.id !== session.address) && <details className="ui-advanced"><summary>Use a previous conversation</summary><p>Only choose this if the device belongs to the same person. Old messages stay historical records.</p><label className="ui-field" htmlFor={field}>Local conversation<select id={field} value={link} onChange={event => setLink(event.target.value)}><option value={session.address}>Current conversation</option>{candidates.filter(peer => peer.id !== session.address && /^\d+\.\d+\.\d+\.\d+:\d+$/.test(peer.id)).map(peer => <option key={peer.id} value={peer.id}>{peer.displayName}</option>)}</select></label></details>}
      <div className="ui-actions">
        <button className="ui-button" disabled={busy} onClick={() => action(() => securityAction('cancel', { id: session.id }))}>Decline</button>
        <button className="ui-button ui-primary" disabled={busy} onClick={() => action(() => securityAction('accept', { id: session.id, link }))}>{session.outgoing ? 'Connect' : 'Accept connection'}</button>
      </div>
    </> : <>
      <p role="status">{session.state === 'paired' ? 'Connected. You can start messaging.' : session.error || (pending ? 'Waiting for the other PC to accept. You only need to connect once.' : 'Connection ' + session.state + '.')}</p>
      {pending && <details className="ui-advanced"><summary>Optional: compare connection fingerprints</summary><p>Compare every group with the other PC before it accepts. Cancel if they differ.</p><code className="security-fingerprint">{readableFingerprint(session.comparison)}</code></details>}
      <button className="ui-button" disabled={busy} onClick={() => action(() => securityAction('cancel', { id: session.id }))}>{pending ? 'Cancel request' : 'Dismiss'}</button>
    </>}
  </article>;
}
