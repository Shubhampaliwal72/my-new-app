import {BackendHttpClient} from '../../services/httpClient';

export type InboundTransfer={id:string;messageId:string;conversationId:string;senderName:string;fileName:string;receivedBytes:number;totalBytes:number};
const http=new BackendHttpClient();

export async function listInboundTransfers(conversation:string,signal?:AbortSignal):Promise<InboundTransfer[]> {
 const rows=await http.request<unknown>('/api/files/transfers?conversation='+encodeURIComponent(conversation),{signal},2500);
 if(!Array.isArray(rows))return [];
 return rows.filter((row):row is InboundTransfer=>!!row&&typeof row==='object'&&typeof (row as InboundTransfer).id==='string'&&typeof (row as InboundTransfer).messageId==='string'&&typeof (row as InboundTransfer).conversationId==='string'&&typeof (row as InboundTransfer).senderName==='string'&&typeof (row as InboundTransfer).fileName==='string'&&Number.isFinite((row as InboundTransfer).receivedBytes)&&Number.isFinite((row as InboundTransfer).totalBytes));
}

export async function cancelInboundTransfer(id:string,conversation:string):Promise<void> {
 await http.request<void>('/api/files/transfers/'+encodeURIComponent(id)+'?conversation='+encodeURIComponent(conversation),{method:'DELETE'},4000);
}
