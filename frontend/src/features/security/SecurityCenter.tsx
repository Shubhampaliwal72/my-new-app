import { useEffect, useState } from 'react';
import Dialog from '../../components/ui/Dialog';
import { errorMessage } from '../../types/guards';
import { securityAction, securityStatus, type SecurityStatus } from './api';
import {useNotify} from '../../components/ui/Notifications';

export function DevicePrivacyContent({ status, busy, confirm, setConfirm, action, target, onReset }: {
  status: SecurityStatus; busy: boolean; confirm: string; setConfirm: (value: string) => void;
  action: (operation: () => Promise<unknown>) => void;
  target?: string; onReset?:()=>void;
}) {
  return <>
    {target?<p>{status.contacts.some(contact=>contact.conversation===target&&contact.revoked)?'This device is blocked. Unblock it below to resume messaging.':!status.contacts.some(contact=>contact.conversation===target)?'The saved connection is already reset. Close this window and choose Retry on your message.':'The saved connection for this device changed. Check with the other person before reconnecting.'}</p>:<><p>Choose a nearby device and start messaging. Messages and files use encrypted connections automatically.</p><p className="ui-muted">Nearby devices can message you while LAN access is enabled. Names are not verified identities. Use a network you trust.</p></>}
    <section><h3>{target?'Device connection':'Known devices'}</h3>
      {!status.contacts.some(contact => contact.conversation) && <p className="ui-muted">Devices appear here after their first encrypted connection.</p>}
      {status.contacts.filter(contact => contact.conversation&&(!target||contact.conversation===target)).map(contact => <article key={contact.deviceId} className="security-request">
        <strong>{contact.name}</strong><span className="ui-muted">{contact.revoked ? 'Blocked' : 'Saved device key'}</span>
        {contact.revoked ? <button className="ui-button" disabled={busy} onClick={() => action(() => securityAction('unblock', { id: contact.deviceId }))}>Unblock device</button> : !target&&<button className="ui-button" disabled={busy} onClick={() => action(() => securityAction('revoke', { id: contact.deviceId }))}>Block device</button>}
        <details className="ui-advanced" open={confirm===contact.deviceId||undefined}><summary tabIndex={0}>Device key changed after reinstalling?</summary>
          {confirm === contact.deviceId ? <><p>Reconnect only after checking with the other person that this is their device. Your history stays here; the old key remains blocked. Messages will not be resent until you choose Retry.</p><div className="ui-actions"><button className="ui-button" disabled={busy} onClick={() => setConfirm('')}>Keep saved key</button><button className="ui-button" disabled={busy} onClick={() => action(async () => { await securityAction('forget', { id: contact.deviceId }); setConfirm('');onReset?.(); })}>{target?'Reconnect device':'Reset saved key'}</button></div></> : <button className="ui-button" disabled={busy} onClick={() => setConfirm(contact.deviceId)}>Review saved key reset</button>}
        </details>
      </article>)}
    </section>
    {!target&&<details className="ui-advanced"><summary tabIndex={0}>How encryption works</summary><p>The first encrypted connection saves the device's public key automatically. Later connections check that same key. This does not independently verify who controls a device on the first connection. Local history is not encrypted on disk.</p></details>}
  </>;
}

export default function SecurityCenter() {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [confirm, setConfirm] = useState('');
  const [target,setTarget]=useState<string>(),notify=useNotify();
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  useEffect(() => {
    const show = (event:Event) => { const value=(event as CustomEvent<unknown>).detail;setTarget(typeof value==='string'?value:undefined);setError(''); setConfirm('');setStatus(null); setOpen(true); };
    window.addEventListener('lymora:security', show);
    return () => window.removeEventListener('lymora:security', show);
  }, []);
  useEffect(() => {
    if (!open) return;
    let disposed = false;
    void securityStatus().then(value => { if (!disposed) {setStatus(value);const contact=value.contacts.find(contact=>contact.conversation===target&&!contact.revoked);if(contact)setConfirm(contact.deviceId)} }).catch(failure => { if (!disposed) setError(errorMessage(failure, 'The local service is unavailable.')); });
    return () => { disposed = true; };
  }, [open,target]);
  const action = (operation: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError('');
    void operation().then(async () => setStatus(await securityStatus())).catch(failure => setError(errorMessage(failure))).finally(() => setBusy(false));
  };
  return open ? <Dialog title="Device privacy" description="Messaging works directly. Manage blocked devices here if needed." onClose={() => setOpen(false)} busy={busy} className="security-dialog">
    {status ? <DevicePrivacyContent status={status} busy={busy} confirm={confirm} setConfirm={setConfirm} action={action} target={target} onReset={()=>{setOpen(false);notify('Connection reset. Choose Retry on the message to send it again.','info')}}/> : <p role="status">Loading device privacy settings…</p>}
    {error && <p className="ui-error" role="alert">{error}</p>}
  </Dialog> : null;
}
