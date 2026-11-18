import { useEffect, useState } from 'react';
import Dialog from '../../components/ui/Dialog';
import { errorMessage } from '../../types/guards';
import { securityAction, isPaired, type SecurityStatus } from './api';
import {useNotify} from '../../components/ui/Notifications';
import {useDeviceSecurity} from './DeviceSecurityProvider';
import PairingRequests from './PairingRequests';
import {contactMatchesTarget} from './securitySummary';

export function DevicePrivacyContent({ status, busy, confirm, setConfirm, action, target, onReset }: {
 status: SecurityStatus; busy: boolean; confirm: string; setConfirm: (value: string) => void;
 action: (operation: () => Promise<unknown>) => void; target?: string; onReset?:()=>void;
}) {
 const contacts=status.contacts.filter(c=>!target||contactMatchesTarget(c,target));
 const pairingTarget=contacts.find(c=>c.deviceId===target)?.address||target;
 const candidates=(status.candidates||[]).filter(peer=>peer.deviceId!==status.deviceId&&(!target||peer.id===pairingTarget));
 return <>
  {target&&contacts.some(c=>c.revoked)&&<p>This device is blocked. Review its saved key before pairing a replacement.</p>}
  <p>Compare the pairing code and approve on both PCs before sharing messages or files. Existing chats stay here.</p>
  <p className="ui-muted">Previously saved keys need re-verification. Update Lymora on both PCs; older automatic connections cannot be used.</p>
  <PairingRequests status={status} busy={busy} action={action} target={target}/>
  <section><h3>Known devices</h3>{!contacts.length&&<p className="ui-muted">No approved key for this conversation yet.</p>}
   {contacts.map(contact=><article key={contact.deviceId} className="security-request">
    <strong>{contact.name}</strong><span className="ui-muted">{contact.revoked?'Blocked':isPaired(contact)?'Paired · codes confirmed':'Needs re-verification'}</span>
    <details><summary>Device fingerprint</summary><code className="pairing-fingerprint">{contact.fingerprint}</code></details>
    {isPaired(contact)&&<p className="ui-muted">Codes confirmed on this PC: {new Date(contact.approvedAt!).toLocaleString()}. This saved approval does not confirm an active connection.</p>}
    {contact.revoked?<button className="ui-button" disabled={busy||contact.verification==='reset'} onClick={()=>action(()=>securityAction('unblock',{id:contact.deviceId}))}>Unblock device</button>:<>
     {!isPaired(contact)&&<button className="ui-button" disabled={busy} onClick={()=>action(()=>securityAction('pair',{target:contact.address}))}>Pair device</button>}
     <button className="ui-button" disabled={busy} onClick={()=>action(()=>securityAction('revoke',{id:contact.deviceId}))}>Block device</button>
    </>}
    {contact.conversation&&<details className="ui-advanced" open={confirm===contact.deviceId||undefined}><summary>Device key changed after reinstalling?</summary>
     {confirm===contact.deviceId?<><p>Reset only after checking with the other person. Your history stays here; the old key remains blocked. Pair the replacement on both PCs, then choose Retry. Messages will not be resent until you choose Retry.</p><div className="ui-actions"><button className="ui-button" disabled={busy} onClick={()=>setConfirm('')}>Keep saved key</button><button className="ui-button" disabled={busy} onClick={()=>action(async()=>{await securityAction('forget',{id:contact.deviceId});setConfirm('');onReset?.()})}>{target?'Reconnect device':'Reset saved key'}</button></div></>:<button className="ui-button" disabled={busy} onClick={()=>setConfirm(contact.deviceId)}>Review saved key reset</button>}
    </details>}
   </article>)}
  </section>
  <section><h3>Nearby devices</h3>{candidates.map(peer=><article key={peer.id} className="security-request"><strong>{peer.displayName}</strong><span className="ui-muted">{peer.id}</span><button className="ui-button" disabled={busy||contacts.some(c=>(c.conversation===peer.id||c.address===peer.id)&&isPaired(c))} onClick={()=>action(()=>securityAction('pair',{target:peer.id}))}>Pair device</button></article>)}
   {pairingTarget&&!candidates.some(p=>p.id===pairingTarget)&&<button className="ui-button" disabled={busy} onClick={()=>action(()=>securityAction('pair',{target:pairingTarget}))}>Request pairing for this device</button>}
  </section>
  <details className="ui-advanced"><summary>How pairing works</summary><p>Both people compare the same code through a trusted channel and approve the current request. Later connections check the saved key. Blocking preserves your history. Local history is not encrypted on disk.</p>{status.fingerprint&&<><p>Your device fingerprint</p><code className="pairing-fingerprint">{status.fingerprint}</code></>}</details>
 </>;
}

export default function SecurityCenter(){
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[confirm,setConfirm]=useState('');
 const [target,setTarget]=useState<string>(),[resetRequested,setResetRequested]=useState(false),model=useDeviceSecurity(),notify=useNotify();
 useEffect(()=>{
  const show=(event:Event)=>{const detail=(event as CustomEvent<{target?:string;reset?:boolean}|string|undefined>).detail;setTarget(typeof detail==='string'?detail:detail?.target);setResetRequested(typeof detail==='object'&&detail?.reset===true);setError('');setConfirm('');setOpen(true);window.dispatchEvent(new Event('lymora:security-refresh'))};
  window.addEventListener('lymora:security',show);return()=>window.removeEventListener('lymora:security',show);
 },[]);
 useEffect(()=>{if(open&&target&&resetRequested){const c=model?.status?.contacts.find(c=>c.conversation===target&&!c.revoked);if(c)setConfirm(c.deviceId)}},[open,target,resetRequested,model?.status?.contacts]);
 const action=(operation:()=>Promise<unknown>)=>{if(busy)return;setBusy(true);setError('');void operation().catch(failure=>setError(errorMessage(failure))).finally(()=>setBusy(false))};
 return open?<Dialog title="Device privacy" description="Review device pairing, fingerprints and blocked keys." onClose={()=>setOpen(false)} busy={busy} className="security-dialog">
  {model?.status?<DevicePrivacyContent status={model.status} busy={busy} confirm={confirm} setConfirm={setConfirm} action={action} target={target} onReset={()=>{notify('Old key blocked. Pair the replacement device, then retry explicitly.','info')}}/>:<p role="status">{model?.error||'Loading device pairing settings…'}</p>}
  {error&&<p className="ui-error" role="alert">{error}</p>}
 </Dialog>:null;
}
