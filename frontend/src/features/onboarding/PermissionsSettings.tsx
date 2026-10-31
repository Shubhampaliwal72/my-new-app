import { useState } from 'react';
import { ShieldCheck, Wifi } from 'lucide-react';
import { electronBridge } from '../../integrations/electron/bridge';
import { errorMessage, isRecord } from '../../types/guards';
import { revokeNetwork } from './preferences';
import { openDeviceSecurity } from '../security/api';

export default function PermissionsSettings({onOpenSecurity}:{onOpenSecurity?:()=>void}={}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[confirm,setConfirm]=useState(false),[firewall,setFirewall]=useState('');
  const allowFirewall=async()=>{setBusy(true);setError('');setFirewall('');try{const result=await electronBridge.fixFirewallElevation?.();if(!isRecord(result)||result.success!==true)throw new Error(isRecord(result)&&typeof result.error==='string'?result.error:'Firewall setup was not completed.');setFirewall('Lymora is allowed through Windows Firewall on private local networks.')}catch(failure){setError(errorMessage(failure))}finally{setBusy(false)}};
  const revoke=async()=>{setBusy(true);setError('');try{await revokeNetwork()}catch(failure){setError(errorMessage(failure));setBusy(false)}};
  return <section className="permissions-settings" aria-labelledby="permissions-heading"><h3 id="permissions-heading">Privacy & permissions</h3>
    <button className="ui-button" onClick={()=>{onOpenSecurity?.();openDeviceSecurity()}}><ShieldCheck size={16}/>Device connections</button>
    <div className="ui-setting-row"><Wifi size={18}/><div><strong>Local-network messaging</strong><p className="ui-muted">Your name, device name and local address are shared with nearby peers.</p></div></div>
    {!confirm?<button className="ui-button" disabled={busy} onClick={()=>setConfirm(true)}>Review network access</button>:<div className="permission-revoke"><p>Turn off Lymora's local-network access and quit? Your history stays on this device. Setup will ask for permission next time.</p><div className="ui-actions"><button className="ui-button" disabled={busy} onClick={()=>setConfirm(false)}>Keep access</button><button className="ui-button" disabled={busy} onClick={()=>void revoke()}>Turn off and quit</button></div></div>}
    {electronBridge.platform==='win32'&&<div><button className="ui-button" disabled={busy} onClick={()=>void allowFirewall()}><ShieldCheck size={16}/>Allow through Windows Firewall</button><p className="ui-muted">Only if needed: allow Lymora on private local networks. Windows will ask for administrator approval.</p></div>}
    {firewall&&<p role="status" className="ui-muted">{firewall}</p>}{error&&<p role="alert" className="ui-error">{error}</p>}
    <small className="ui-muted">Files are accessed when you choose or download them. Lymora does not request camera, microphone, location or contacts access.</small>
  </section>;
}
