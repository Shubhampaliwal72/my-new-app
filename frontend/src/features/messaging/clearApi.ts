import {BackendHttpClient} from '../../services/httpClient';
import {isRecord} from '../../types/guards';

export type ClearScope='me'|'everyone';
export type ClearView={requestId:string;revision:string;scope:ClearScope;state:'idle'|'preparing'|'prepared'|'pending'|'confirmed'|'not-confirmed';localCount:number;peerCount:number;localCleared:boolean;peerConfirmed:boolean;expiresAt:number};
const client=new BackendHttpClient();
export function newClearID():string {
  const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);
  return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
export function readClearView(value:unknown):ClearView {
  if(!isRecord(value)||typeof value.requestId!=='string'||value.requestId!==''&&!/^[a-f0-9]{32}$/.test(value.requestId)||typeof value.revision!=='string'||!/^(0|[1-9][0-9]{0,19})$/.test(value.revision)||BigInt(value.revision)>18446744073709551615n||(value.scope!=='me'&&value.scope!=='everyone')||typeof value.state!=='string'||!['idle','preparing','prepared','pending','confirmed','not-confirmed'].includes(value.state)||typeof value.localCount!=='number'||!Number.isSafeInteger(value.localCount)||value.localCount<0||typeof value.peerCount!=='number'||!Number.isSafeInteger(value.peerCount)||value.peerCount<0||typeof value.localCleared!=='boolean'||typeof value.peerConfirmed!=='boolean'||typeof value.expiresAt!=='number'||!Number.isSafeInteger(value.expiresAt))throw new Error('Invalid clear operation response');
  if(value.peerConfirmed&&(value.scope!=='everyone'||value.state!=='confirmed'||!value.localCleared))throw new Error('Invalid peer confirmation');
  if(value.state==='pending'&&(value.scope!=='everyone'||!value.localCleared||value.peerConfirmed)||value.state==='confirmed'&&(!value.localCleared||value.scope==='everyone'&&!value.peerConfirmed)||value.state==='prepared'&&(value.localCleared||value.peerConfirmed))throw new Error('Inconsistent clear operation outcome');
  return value as ClearView;
}
export const clearApi={
  async status(peer:string,scope:ClearScope):Promise<ClearView>{return readClearView(await client.request(`/api/clear?peerId=${encodeURIComponent(peer)}&scope=${scope}`));},
  async prepare(peer:string,scope:ClearScope,id:string,revision:string):Promise<ClearView>{return readClearView(await client.request('/api/clear',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'prepare',peerId:peer,scope,requestId:id,expectedRevision:revision})},12000));},
  async commit(peer:string,scope:ClearScope,id:string):Promise<ClearView>{return readClearView(await client.request('/api/clear',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'commit',peerId:peer,scope,requestId:id})},12000));}
};

export function clearStatusText(view:ClearView):string {
  if(view.peerConfirmed)return 'Confirmed: the other device acknowledged this prepared scope. The two devices cleared separately.';
  if(view.state==='confirmed'&&view.scope==='me')return 'Confirmed: the prepared messages were cleared only on this device.';
  if(view.state==='pending')return 'Pending: cleared on this device. Waiting for the other device.';
  if(view.state==='not-confirmed')return view.localCleared?'Not Confirmed: local messages were cleared; the other device may or may not have completed the operation.':'Not Confirmed: a prepared scope is unavailable or expired. No messages were cleared.';
  return 'Only messages in this prepared scope will be cleared. Newer messages are kept.';
}
