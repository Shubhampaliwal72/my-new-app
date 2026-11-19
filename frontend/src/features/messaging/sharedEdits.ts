import type {SharedMessageDelete,SharedMessageEdit} from '../../types/messenger';
import {BackendHttpClient} from '../../services/httpClient';

export function latestSharedEdit(a?:SharedMessageEdit,b?:SharedMessageEdit) {
 if(!a)return b;if(!b)return a;
 if(a.original!==b.original)return b;
 const newer=a.revision.length!==b.revision.length?a.revision.length>b.revision.length:a.revision>b.revision;
 if(a.revision!==b.revision)return newer?a:b;
 if(a.body!==b.body)return a;
 const rank={original:0,received:0,pending:1,'not-confirmed':2,paused:3,confirmed:4};
 return {...b,confirmed:Math.max(a.confirmed,b.confirmed),state:rank[a.state]>rank[b.state]?a.state:b.state};
}
export function latestSharedDelete(a?:SharedMessageDelete,b?:SharedMessageDelete) {
 if(!a)return b;if(!b)return a;if(a.original!==b.original)return b;
 if(a.terminal||b.terminal){const terminal=b.terminal?b:a,rank={received:0,pending:1,'not-confirmed':2,paused:3,confirmed:4,original:-1};const state=rank[a.state]>rank[b.state]?a.state:b.state;return {...terminal,eligible:false,terminal:true,state:state==='original'?'pending':state,confirmed:Math.max(a.confirmed,b.confirmed),intended:Math.max(a.intended,b.intended),excluded:Math.max(a.excluded,b.excluded)}}
 return b;
}
export function sharedText(message:{body:string;sharedEdit?:SharedMessageEdit}) {return message.sharedEdit&&message.sharedEdit.revision!=='0'?message.sharedEdit.body:message.body}
export function sharedEditLabel(edit:SharedMessageEdit) {
 const count=`${edit.confirmed}/${edit.intended}`;
 if(edit.state==='confirmed')return `Edited · Confirmed ${count}`;
 if(edit.state==='pending')return `Edited · Pending ${count}`;
 if(edit.state==='not-confirmed')return `Edited · Not confirmed ${count}`;
 if(edit.state==='paused')return `Edited · Paused ${count}`;
 return 'Edited';
}
const http=new BackendHttpClient();
export async function saveSharedEdit(target:string,id:string,body:string,expectedAuthorRevision:string) {
 await http.request('/api/message-edits',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({peerId:target,messageId:id,body,expectedAuthorRevision})});
 window.dispatchEvent(new Event('lan_history_scope_changed'));
 window.dispatchEvent(new CustomEvent('lan_local_history_changed',{detail:{target,id}}));
}
