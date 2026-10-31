import { useEffect, useState } from 'react';
import Dialog from '../../components/ui/Dialog';
import { errorMessage } from '../../types/guards';
import { securityAction, securityStatus, type SecurityStatus } from './api';

export function DevicePrivacyContent({ status, busy, confirm, setConfirm, action }: {
  status: SecurityStatus; busy: boolean; confirm: string; setConfirm: (value: string) => void;
  action: (operation: () => Promise<unknown>) => void;
}) {
  return <>
    <p>Choose a nearby device and start messaging. Messages and files use encrypted connections automatically.</p>
    <p className="ui-muted">Nearby devices can message you while LAN access is enabled. Names are not verified identities. Use a network you trust.</p>
    <section><h3>Known devices</h3>
      {!status.contacts.some(contact => contact.conversation) && <p className="ui-muted">Devices appear here after their first encrypted connection.</p>}
      {status.contacts.filter(contact => contact.conversation).map(contact => <article key={contact.deviceId} className="security-request">
        <strong>{contact.name}</strong><span className="ui-muted">{contact.revoked ? 'Blocked' : 'Saved device key'}</span>
        {contact.revoked ? <button className="ui-button" disabled={busy} onClick={() => action(() => securityAction('unblock', { id: contact.deviceId }))}>Unblock device</button> : <button className="ui-button" disabled={busy} onClick={() => action(() => securityAction('revoke', { id: contact.deviceId }))}>Block device</button>}
        <details className="ui-advanced"><summary tabIndex={0}>Device key changed after reinstalling?</summary>
          {confirm === contact.deviceId ? <><p>Reset the saved key for this conversation? The next device key will be learned automatically. Do this only after checking the device with its owner. Your history stays here; the old key remains blocked.</p><div className="ui-actions"><button className="ui-button" disabled={busy} onClick={() => setConfirm('')}>Keep saved key</button><button className="ui-button" disabled={busy} onClick={() => action(async () => { await securityAction('forget', { id: contact.deviceId }); setConfirm(''); })}>Reset saved key</button></div></> : <button className="ui-button" disabled={busy} onClick={() => setConfirm(contact.deviceId)}>Review saved key reset</button>}
        </details>
      </article>)}
    </section>
    <details className="ui-advanced"><summary tabIndex={0}>How encryption works</summary><p>The first encrypted connection saves the device's public key automatically. Later connections check that same key. This does not independently verify who controls a device on the first connection. Local history is not encrypted on disk.</p></details>
  </>;
}

export default function SecurityCenter() {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [confirm, setConfirm] = useState('');
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  useEffect(() => {
    const show = () => { setError(''); setConfirm(''); setOpen(true); };
    window.addEventListener('lymora:security', show);
    return () => window.removeEventListener('lymora:security', show);
  }, []);
  useEffect(() => {
    if (!open) return;
    let disposed = false;
    void securityStatus().then(value => { if (!disposed) setStatus(value); }).catch(failure => { if (!disposed) setError(errorMessage(failure, 'The local service is unavailable.')); });
    return () => { disposed = true; };
  }, [open]);
  const action = (operation: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError('');
    void operation().then(async () => setStatus(await securityStatus())).catch(failure => setError(errorMessage(failure))).finally(() => setBusy(false));
  };
  return open ? <Dialog title="Device privacy" description="Messaging works directly. Manage blocked devices here if needed." onClose={() => setOpen(false)} busy={busy} className="security-dialog">
    {status ? <DevicePrivacyContent status={status} busy={busy} confirm={confirm} setConfirm={setConfirm} action={action}/> : <p role="status">Loading device privacy settings…</p>}
    {error && <p className="ui-error" role="alert">{error}</p>}
  </Dialog> : null;
}
