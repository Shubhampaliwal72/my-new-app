import {useState} from 'react';
import {securityAction,type SecurityStatus} from './api';

export default function PairingRequests({status,busy,action,target}:{status:SecurityStatus;busy:boolean;action:(operation:()=>Promise<unknown>)=>void;target?:string}){
 const matching=(status.sessions||[]).filter(s=>!target||s.address===target||s.deviceId===target||status.contacts.some(c=>c.deviceId===s.deviceId&&(c.conversation===target||c.address===target)));
 const sessions=matching.filter(s=>['compare','confirming','waiting'].includes(s.state)&&s.expiresAt>Date.now());
 const [selected,setSelected]=useState(''),[comparedId,setComparedId]=useState('');
 const current=sessions.find(s=>s.id===selected)||sessions[0];
 const compared=!!current&&comparedId===current.id;
 if(!current){const issue=matching.filter(s=>s.state==='failed'||s.state==='expired'||['compare','confirming','waiting'].includes(s.state)&&s.expiresAt<=Date.now()).sort((a,b)=>b.expiresAt-a.expiresAt)[0];return issue?<details><summary>Recent pairing issue</summary><p>{issue.error||'Pairing ended. Request pairing again when both PCs are ready.'}</p></details>:null}
 const contact=status.contacts.find(c=>c.deviceId===current.deviceId);
 const link=contact?.conversation||current.address;
 return <section aria-label="Pairing requests"><h3>Pairing requests ({sessions.length})</h3>
  {sessions.length>1&&<label>Request<select value={current.id} onChange={event=>setSelected(event.target.value)}>{sessions.map(s=><option key={s.id} value={s.id}>{s.name||s.address}</option>)}</select></label>}
  <article className="security-request"><strong>{current.name||current.address}</strong><p className="ui-muted">Device names are not verified identities. Compare this code directly with the other person on the other PC.</p>
   <code className="pairing-comparison" aria-label="Pairing comparison code">{current.comparison?.match(/.{1,8}/g)?.join(' ')}</code>
   <details><summary>Full device fingerprint</summary><code className="pairing-fingerprint">{current.fingerprint}</code></details>
   {current.state==='compare'?<><label className="pairing-confirm"><input type="checkbox" checked={compared} onChange={event=>setComparedId(event.target.checked?current.id:'')}/>I compared the code on both PCs and it matches.</label><button className="ui-button ui-primary" disabled={busy||!compared||current.expiresAt<=Date.now()} onClick={()=>action(()=>securityAction('confirm',{id:current.id,link}))}>Confirm matching code</button></>:<p role="status">Waiting for the other PC to confirm. This request does not grant messaging permission yet.</p>}
   <div className="ui-actions"><button className="ui-button" disabled={busy} onClick={()=>action(()=>securityAction('cancel',{id:current.id}))}>{current.outgoing?'Cancel request':'Decline request'}</button><button className="ui-button" disabled={busy} onClick={()=>action(()=>securityAction('block-request',{id:current.id}))}>Block requesting device</button></div>
  </article>
 </section>;
}
