import {BackendHttpClient} from '../../services/httpClient';
import {isRecord,readSharedDelete} from '../../types/guards';
import type {SharedMessageDelete} from '../../types/messenger';

export interface DeleteReview {peerId:string;messageId:string;original:string;token:string;preview:string;intended:number;excluded:number;terminal:boolean}
export interface DeleteStatus {peerId:string;messageId:string;original:string;view:SharedMessageDelete}
const http=new BackendHttpClient();
function readReview(value:unknown):DeleteReview {
 if(!isRecord(value)||typeof value.peerId!=='string'||typeof value.messageId!=='string'||typeof value.original!=='string'||!/^[a-f0-9]{64}$/.test(value.original)||typeof value.token!=='string'||!/^[a-f0-9]{64}$/.test(value.token)||typeof value.preview!=='string'||typeof value.intended!=='number'||!Number.isInteger(value.intended)||value.intended<1||value.intended>31||typeof value.excluded!=='number'||!Number.isInteger(value.excluded)||value.excluded<0||value.excluded>31||typeof value.terminal!=='boolean')throw new Error('The deletion review could not be verified.');
 return value as unknown as DeleteReview;
}
export async function reviewSharedDelete(peerId:string,messageId:string,original:string) {
 const query=new URLSearchParams({peerId,messageId,original});
 return readReview(await http.request(`/api/message-deletions?${query}`));
}
export async function saveSharedDelete(review:DeleteReview) {
 await http.request('/api/message-deletions',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({peerId:review.peerId,messageId:review.messageId,original:review.original,expectedReview:review.token})});
 window.dispatchEvent(new Event('lan_history_scope_changed'));
 window.dispatchEvent(new CustomEvent('lan_local_history_changed',{detail:{target:review.peerId,id:review.messageId}}));
}
export async function sharedDeleteStatuses(peerId:string):Promise<DeleteStatus[]> {
 const query=new URLSearchParams({peerId});const value=await http.request<unknown>(`/api/message-deletions?${query}`);
 if(!Array.isArray(value))return [];
 return value.flatMap(item=>{if(!isRecord(item)||item.peerId!==peerId||typeof item.messageId!=='string'||typeof item.original!=='string'||!/^[a-f0-9]{64}$/.test(item.original))return [];const view=readSharedDelete(item.view);return view?.terminal&&view.original===item.original&&view.state!=='original'?[{peerId,messageId:item.messageId,original:item.original,view}]:[]});
}
export function deleteStatusLabel(state:SharedMessageDelete['state']) {
 return ({original:'Available',received:'Removed by author',pending:'Pending',confirmed:'Confirmed', 'not-confirmed':'Not confirmed',paused:'Paused'})[state];
}
