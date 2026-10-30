import {backendAddress} from './backendFetch';
import {isRecord,readMessage} from '../types/guards';
import type {Message} from '../types/messenger';

export type HistoryHit={conversationId:string;group:boolean;title:string;message:Message};
export type HistoryFilters={text:string;sender:string;kind:string;conversation:string;after:string;before:string};
/** One local history-search boundary reused by direct, group and optional all-chat search. */
export async function searchHistory(filters:HistoryFilters,offset:number,signal:AbortSignal){
 const {text,sender,kind,conversation,after,before}=filters;
 const query=new URLSearchParams({q:text,sender,kind,conversation,offset:String(offset)});
 if(after)query.set('after',String(new Date(after+'T00:00:00').getTime()));
 if(before)query.set('before',String(new Date(before+'T23:59:59.999').getTime()));
 const response=await fetch(backendAddress('/api/search?'+query),{signal});
 if(!response.ok)throw new Error('History search could not be completed. Check the filters and retry.');
 const data:unknown=await response.json();
 if(!isRecord(data)||!Array.isArray(data.results)||typeof data.total!=='number')throw new Error('Update the local messaging service to use history search.');
 const results:HistoryHit[]=data.results.flatMap(value=>{
  if(!isRecord(value)||typeof value.conversationId!=='string'||typeof value.title!=='string')return[];
  const message=readMessage(value.message);return message?[{conversationId:value.conversationId,group:value.group===true,title:value.title,message}]:[];
 });
 return {results,total:data.total};
}
