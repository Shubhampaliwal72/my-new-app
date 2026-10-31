import { useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import Dialog from '../../components/ui/Dialog';
import { errorMessage } from '../../types/guards';
import { readableFingerprint, securityAction, securityStatus, type SecurityStatus } from './api';
import PairingSession from './PairingSession';

export default function SecurityCenter() {
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [revoke, setRevoke] = useState('');
  useEffect(() => {
    let disposed = false, loading = false;
    const refresh = async () => {
      if (loading || document.visibilityState === 'hidden') return;
      loading = true;
      try { const value = await securityStatus(); if (!disposed && Array.isArray(value?.contacts) && Array.isArray(value?.sessions)) setStatus(value); } catch { /* Service startup/consent gate: do not fabricate trust state. */ }
      finally { loading = false; }
    };
    const show = (event: Event) => { const detail = (event as CustomEvent<unknown>).detail; if (typeof detail === 'string') setTarget(detail); setOpen(true); void refresh(); };
    window.addEventListener('lymora:security', show);
    document.addEventListener('visibilitychange', refresh);
    void refresh();
    const timer = window.setInterval(refresh, 2500);
    return () => { disposed = true; clearInterval(timer); window.removeEventListener('lymora:security', show); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  const action = (operation: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError('');
    void operation().then(async () => setStatus(await securityStatus())).catch(failure => setError(errorMessage(failure, 'The security action could not be completed.'))).finally(() => setBusy(false));
  };
  const pending = status?.sessions.filter(session => ['compare', 'waiting', 'confirming'].includes(session.state)) || [];
  return <>
    {!open && pending.length > 0 && <button className="security-banner ui-button" onClick={() => setOpen(true)}><ShieldAlert size={18} />Device pairing needs your review</button>}
    {open && <Dialog title="Paired devices" description="Pair offline by comparing the full verification fingerprint on both PCs." onClose={() => { setOpen(false); setRevoke(''); }} busy={busy} className="security-dialog">
      {!status ? <p role="status">Device security is unavailable. Wait for the local service to start, then reopen this panel.</p> : <>
        <p className="ui-muted">Nearby names and addresses are discovery hints. Existing contacts are unpaired until you verify them.</p>
        {status.sessions.map(session => <PairingSession key={session.id} session={session} candidates={status.candidates} action={action} />)}
        <form onSubmit={event => { event.preventDefault(); action(() => securityAction('pair', { target })); }} className="security-pair-form"><label className="ui-field">Choose a nearby device<select required value={target} onChange={event => setTarget(event.target.value)}><option value="">Select a device</option>{status.candidates.filter(peer => /^\d+\.\d+\.\d+\.\d+:\d+$/.test(peer.id)).map(peer => <option key={peer.id} value={peer.id}>{peer.displayName} ({peer.id})</option>)}</select></label><button className="ui-button ui-primary" disabled={busy || !target}>Request pairing</button></form>
        <details className="ui-advanced"><summary>Your device identity</summary><h3><ShieldCheck size={18}/>Public key fingerprint</h3><code className="security-fingerprint">{readableFingerprint(status.fingerprint)}</code><p className="ui-muted">This identifies your key. Compare the session fingerprint in a pairing request to approve that connection.</p></details>
        <section><h3>Verified devices</h3>{!status.contacts.length && <p className="ui-muted">No devices paired yet. Update both PCs before pairing.</p>}{status.contacts.map(contact => <article key={contact.deviceId} className="security-request"><strong>{contact.name}</strong><span className="ui-muted">{contact.revoked ? 'Unpaired' : 'Verified device key'}</span><code className="security-fingerprint">{readableFingerprint(contact.fingerprint)}</code>{!contact.revoked && (revoke === contact.deviceId ? <><p>Disconnect this device and stop communication? History stays on this PC. Already delivered files cannot be recalled.</p><div className="ui-actions"><button className="ui-button" onClick={() => setRevoke('')}>Keep paired</button><button className="ui-button" disabled={busy} onClick={() => action(async () => { await securityAction('revoke', { id: contact.deviceId }); setRevoke(''); })}>Unpair device</button></div></> : <button className="ui-button" onClick={() => setRevoke(contact.deviceId)}>Unpair device</button>)}</article>)}</section>
        <p className="ui-muted">Pairing protects supported LAN connections. Local history is not encrypted on disk. It does not protect a compromised PC or recall another person's copy.</p>
      </>}
      {error && <p className="ui-error" role="alert">{error}</p>}
    </Dialog>}
  </>;
}
