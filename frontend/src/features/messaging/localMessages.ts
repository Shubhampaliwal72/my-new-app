import type {SharedMessageDelete,SharedMessageEdit,LocalMessageEdit} from '../../types/messenger';
import {sharedText} from './sharedEdits';
import {readLocalEdit} from '../../types/guards';
import {BackendHttpClient} from '../../services/httpClient';

export type LocalEditableMessage={id:string;body:string;localEdit?:LocalMessageEdit;sharedEdit?:SharedMessageEdit;sharedDelete?:SharedMessageDelete;outgoing:boolean;status?:string;fileAttachment?:unknown;deletedAt?:number};
export function messageText(message:{body:string;localEdit?:LocalMessageEdit;sharedEdit?:SharedMessageEdit}) {return message.localEdit?.body??sharedText(message)}
export function canEditLocally(message:LocalEditableMessage) {return message.outgoing&&!message.fileAttachment&&!message.deletedAt&&(message.status==='DELIVERED'||message.status==='READ')}
export function latestLocalEdit(a?:LocalMessageEdit,b?:LocalMessageEdit) {return (a?.revision||0)>(b?.revision||0)?a:b}

const http=new BackendHttpClient();
export async function saveLocalEdit(target:string,message:LocalEditableMessage,body:string) {
 const edit=readLocalEdit(await http.request('/api/local-messages',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({peerId:target,messageId:message.id,body,expectedRevision:message.localEdit?.revision||0})}));
 if(!edit)throw new Error('The local service returned an invalid edit. Update the service and try again.');
 window.dispatchEvent(new CustomEvent('lan_local_history_changed',{detail:{target,id:message.id,localEdit:edit}}));
 return edit;
}
export async function deleteLocalGroupMessage(target:string,id:string) {
 await http.request('/api/local-messages',{method:'DELETE',headers:{'Content-Type':'application/json'},body:JSON.stringify({peerId:target,messageId:id})});
 window.dispatchEvent(new CustomEvent('lan_local_history_changed',{detail:{target,id,deletedAt:Date.now()}}));
}
