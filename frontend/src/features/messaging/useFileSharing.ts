import {useRef,useState,useEffect} from 'react';
import {uploadFile} from '../../services/fileTransfer';
import {backendAddress} from '../../services/backendFetch';
import {errorMessage,isRecord,readMessage} from '../../types/guards';
import {useNotify} from '../../components/ui/Notifications';
import {mergeMessage} from './messages';
import type {useConversations} from './useConversations';
import type {MessagePayload} from '../../types/messenger';
import type {AttachmentSelection,TransferProgress} from './fileQueue';

type Options={selectedPeerId:string|null;setMessages?:ReturnType<typeof useConversations>['setMessages'];onQueued?:()=>void};
const pause=(signal:AbortSignal)=>new Promise<void>((resolve,reject)=>{
 const abort=()=>{clearTimeout(timer);reject(new DOMException('Stopped waiting','AbortError'))};
 const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve()},1000);
 if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
});
export function useFileSharing({selectedPeerId,setMessages,onQueued}:Options){
 const [fileUploadName,setFileUploadName]=useState('');
 const active=useRef<AbortController|null>(null),mounted=useRef(true),accepted=useRef(new Map<string,MessagePayload>()),notify=useNotify();
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;active.current?.abort()}},[]);
 useEffect(()=>()=>{active.current?.abort();accepted.current.clear()},[selectedPeerId]);
 const handleSendFile=async(selection:AttachmentSelection,id:string=crypto.randomUUID(),progress?:(value:TransferProgress)=>void):Promise<boolean>=>{
  if(!selectedPeerId||selectedPeerId==='self-station'||active.current)return false;
  const target=selectedPeerId,controller=new AbortController();active.current=controller;setFileUploadName(selection.name);
  let queued=false;
  try{
   let message=accepted.current.get(id);
   if(message){
    const response=await fetch(backendAddress('/api/files/'+encodeURIComponent(message.fileAttachment!.id)+'/send?'+new URLSearchParams({id,target})),{method:'POST',signal:controller.signal});
    if(!response.ok)throw new Error(await response.text()||'This file could not be queued again.');
    const refreshed=readMessage(await response.json());if(!refreshed)throw new Error('Invalid file response.');message=refreshed;
   }else message=await uploadFile(selection,target,id,controller.signal,progress);
   accepted.current.set(id,message);queued=true;
   if(!target.startsWith('group:'))setMessages?.(previous=>({...previous,[target]:mergeMessage(previous[target]||[],message)}));
   onQueued?.();progress?.({phase:'sending'});
   let failures=0;
   for(;;){
    if(controller.signal.aborted)throw new DOMException('Stopped waiting','AbortError');
    const route=target.startsWith('group:')?'/api/groups/'+encodeURIComponent(target.slice(6))+'/messages':'/api/messages/'+encodeURIComponent(target);
    let current:Record<string,unknown>|undefined;
    try{
     const response=await fetch(backendAddress(route),{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
     if(!response.ok)throw new Error('Delivery status unavailable');
     const rows:unknown=await response.json();current=Array.isArray(rows)?rows.find(row=>isRecord(row)&&row.id===message.id):undefined;
     if(!current)throw new Error('Waiting for message history');failures=0;
    }catch(error){if(controller.signal.aborted||++failures>=5)throw error;await pause(controller.signal);continue}
    if(current.status==='FAILED')throw new Error(typeof current.errorMessage==='string'?current.errorMessage:'File delivery failed. Use Retry on the message.');
    if(current.status==='DELIVERED'||current.status==='READ'){
     if(!target.startsWith('group:')){const delivered=readMessage(current);if(delivered)setMessages?.(previous=>({...previous,[target]:mergeMessage(previous[target]||[],delivered)}))}
     onQueued?.();accepted.current.delete(id);return true;
    }
    await pause(controller.signal);
   }
  }catch(error){if(mounted.current)notify(controller.signal.aborted?(queued?'Stopped waiting. Files already queued may still be delivered.':'Upload stopped. Nothing else in this batch was sent.'):errorMessage(error,'File could not be sent.'));return false}
  finally{if(active.current===controller)active.current=null;if(mounted.current)setFileUploadName('')}
 };
 return{handleSendFile,fileUploadName,cancelFileUpload:()=>active.current?.abort()};
}
