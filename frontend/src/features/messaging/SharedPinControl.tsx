'use client';

import { useState } from 'react';
import { Pin } from 'lucide-react';
import { BackendHttpClient } from '../../services/httpClient';
import { useNotify } from '../../components/ui/Notifications';
import { errorMessage } from '../../types/guards';
import type { SharedPin } from '../../types/messenger';

const http=new BackendHttpClient();

export default function SharedPinControl({target,messageId,pin,eligible=false}:{target:string;messageId:string;pin?:SharedPin;eligible?:boolean}){
 const [busy,setBusy]=useState(false),notify=useNotify();
 if(!eligible&&!pin?.pinned)return null;
 const toggle=async()=>{if(busy||!eligible)return;setBusy(true);try{await http.request('/api/message-pins',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({peerId:target,messageId,active:!pin?.pinnedByMe})});window.dispatchEvent(new CustomEvent('lan_history_scope_changed',{detail:{peerId:target}}));}catch(error){notify(errorMessage(error,'The shared pin could not be updated.'))}finally{setBusy(false)}};
 const sync=pin?.state==='pending'?(pin.intended>1?`Syncing · ${pin.confirmed}/${pin.intended}`:'Syncing'):pin?.state==='not-confirmed'?'Not confirmed':undefined;
 return <div className="shared-pin-control">{pin?.pinned&&<span className="shared-pin-marker" aria-label={`Pinned by ${pin.count} participant${pin.count===1?'':'s'}`}><Pin size={12} fill="currentColor"/>Pinned{pin.count>1&&<span>{pin.count}</span>}</span>}{sync&&<span className="shared-pin-sync" role="status">{sync}</span>}{eligible&&<button type="button" className="shared-pin-action" onClick={()=>void toggle()} disabled={busy} aria-pressed={pin?.pinnedByMe||false} aria-label={pin?.pinnedByMe?'Remove your shared pin':'Pin for everyone'}><Pin size={13}/>{busy?'Saving…':pin?.pinnedByMe?'Unpin':'Pin'}</button>}</div>;
}
