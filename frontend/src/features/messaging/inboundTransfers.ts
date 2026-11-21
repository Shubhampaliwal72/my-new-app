import {BackendHttpClient} from '../../services/httpClient';

export type InboundTransfer={id:string;messageId:string;conversationId:string;senderName:string;fileName:string;receivedBytes:number;totalBytes:number};
export type ResumableTransfer={id:string;messageId:string;conversationId:string;direction:'send'|'receive';state:string;fileName:string;totalBytes:number;confirmedBytes:number;controlAction?:string;controlStatus?:'pending'|'confirmed'|'not-confirmed';paused:boolean;mode?:string;canSendFromBeginning?:boolean;error?:string};
export type ResumableSettings={budgetBytes:number};
const http=new BackendHttpClient();

export async function listInboundTransfers(conversation:string,signal?:AbortSignal):Promise<InboundTransfer[]> {
 const rows=await http.request<unknown>('/api/files/transfers?conversation='+encodeURIComponent(conversation),{signal},2500);
 if(!Array.isArray(rows))return [];
 return rows.filter((row):row is InboundTransfer=>!!row&&typeof row==='object'&&typeof (row as InboundTransfer).id==='string'&&typeof (row as InboundTransfer).messageId==='string'&&typeof (row as InboundTransfer).conversationId==='string'&&typeof (row as InboundTransfer).senderName==='string'&&typeof (row as InboundTransfer).fileName==='string'&&Number.isFinite((row as InboundTransfer).receivedBytes)&&Number.isFinite((row as InboundTransfer).totalBytes));
}

export async function listResumableTransfers(conversation:string,signal?:AbortSignal):Promise<ResumableTransfer[]> {
 const rows=await http.request<unknown>('/api/files/resumable?conversation='+encodeURIComponent(conversation),{signal},2500);
 if(!Array.isArray(rows))return [];
 return rows.filter((row):row is ResumableTransfer=>!!row&&typeof row==='object'&&typeof (row as ResumableTransfer).id==='string'&&typeof (row as ResumableTransfer).messageId==='string'&&typeof (row as ResumableTransfer).conversationId==='string'&&((row as ResumableTransfer).direction==='send'||(row as ResumableTransfer).direction==='receive')&&typeof (row as ResumableTransfer).state==='string'&&typeof (row as ResumableTransfer).fileName==='string'&&Number.isFinite((row as ResumableTransfer).totalBytes)&&Number.isFinite((row as ResumableTransfer).confirmedBytes)&&typeof (row as ResumableTransfer).paused==='boolean'&&((row as ResumableTransfer).canSendFromBeginning===undefined||typeof (row as ResumableTransfer).canSendFromBeginning==='boolean'));
}

export async function controlResumableTransfer(id:string,conversation:string,action:'pause'|'resume'|'cancel'):Promise<void> {
 await http.request<void>('/api/files/resumable/'+encodeURIComponent(id)+'?conversation='+encodeURIComponent(conversation),{method:'POST',body:JSON.stringify({action})},8000);
}

export async function sendTransferFromBeginning(id:string,conversation:string):Promise<void> {
 await http.request<void>('/api/files/resumable/'+encodeURIComponent(id)+'?conversation='+encodeURIComponent(conversation),{method:'POST',body:JSON.stringify({action:'send-from-beginning'})},8000);
}

export async function getResumableSettings():Promise<ResumableSettings> {
 const value=await http.request<unknown>('/api/files/resumable/settings',{},2500);
 if(!value||typeof value!=='object'||!Number.isSafeInteger((value as ResumableSettings).budgetBytes)||(value as ResumableSettings).budgetBytes<0)throw new Error('Invalid transfer settings');
 return value as ResumableSettings;
}

export async function setResumableBudget(budgetBytes:number):Promise<ResumableSettings> {
 const value=await http.request<unknown>('/api/files/resumable/settings',{method:'PUT',body:JSON.stringify({budgetBytes})},8000);
 if(!value||typeof value!=='object'||!Number.isSafeInteger((value as ResumableSettings).budgetBytes))throw new Error('Invalid transfer settings');
 return value as ResumableSettings;
}

export async function discardResumableTransfer(id:string,conversation:string):Promise<void> {
 await http.request<void>('/api/files/resumable/'+encodeURIComponent(id)+'?conversation='+encodeURIComponent(conversation),{method:'DELETE'},8000);
}

export async function cancelInboundTransfer(id:string,conversation:string):Promise<void> {
 await http.request<void>('/api/files/transfers/'+encodeURIComponent(id)+'?conversation='+encodeURIComponent(conversation),{method:'DELETE'},4000);
}
