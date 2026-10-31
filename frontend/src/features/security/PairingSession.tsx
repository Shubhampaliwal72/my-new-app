import { useId, useState } from 'react';
import { readableFingerprint, securityAction, type PairSession, type SecurityStatus } from './api';

export default function PairingSession({ session, candidates, action }: { session: PairSession; candidates: SecurityStatus['candidates']; action: (operation: () => Promise<unknown>) => void }) {
  const field = useId();
  const [matched, setMatched] = useState(false);
  const [linked, setLinked] = useState(false);
  const [link, setLink] = useState(session.address);
  const choices = candidates.filter(peer => /^\d+\.\d+\.\d+\.\d+:\d+$/.test(peer.id));
  return <article className="security-request">
    <strong>{session.name || session.address || 'Pairing request'}</strong>
    {session.state === 'compare' ? <>
      <p>Open Paired devices on the other PC. Compare every group of characters below on both screens.</p>
      <code className="security-fingerprint" aria-label="Full pairing verification fingerprint">{readableFingerprint(session.comparison)}</code>
      <label className="security-check"><input type="checkbox" checked={matched} onChange={event => setMatched(event.target.checked)} />The full verification fingerprint matches on both PCs.</label>
      <label className="ui-field" htmlFor={field}>Conversation to link<select id={field} value={link} onChange={event => { setLink(event.target.value); setLinked(false); }}>
        {!choices.some(peer => peer.id === session.address) && <option value={session.address}>New conversation ({session.address})</option>}
        {choices.map(peer => <option key={peer.id} value={peer.id}>{peer.displayName} ({peer.id})</option>)}
      </select></label>
      <label className="security-check"><input type="checkbox" checked={linked} onChange={event => setLinked(event.target.checked)} />Link this verified device to the selected conversation. Old messages remain historical records.</label>
      <div className="ui-actions"><button className="ui-button" onClick={() => action(() => securityAction('cancel', { id: session.id }))}>Reject</button><button className="ui-button ui-primary" disabled={!matched || !linked} onClick={() => action(() => securityAction('confirm', { id: session.id, link }))}>Confirm match</button></div>
    </> : <><p role="status">{session.state === 'paired' ? 'Pairing completed. The other PC must also finish confirmation before communication can work.' : session.error || (session.state === 'waiting' || session.state === 'confirming' ? 'Waiting for confirmation on the other PC.' : 'Pairing ' + session.state + '.')}</p><button className="ui-button" onClick={() => action(() => securityAction('cancel', { id: session.id }))}>{session.state === 'waiting' || session.state === 'confirming' ? 'Cancel pairing' : 'Dismiss'}</button></>}
  </article>;
}
