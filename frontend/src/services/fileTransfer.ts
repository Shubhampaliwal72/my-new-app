import {backendAddress} from './backendFetch';
import {readMessage} from '../types/guards';
import type {FileAttachment,MessagePayload} from '../types/messenger';

export const MAX_FILE_SIZE=25*1024*1024;
export async function uploadFile(file:File,target:string,id:string,signal?:AbortSignal):Promise<MessagePayload>{
  if(file.size>MAX_FILE_SIZE)throw new Error('Choose a file smaller than 25 MB.');
  const form=new FormData();form.append('file',file);
  const response=await fetch(backendAddress(`/api/files?target=${encodeURIComponent(target)}&id=${encodeURIComponent(id)}`),{method:'POST',body:form,signal:signal?AbortSignal.any([signal,AbortSignal.timeout(60000)]):AbortSignal.timeout(60000)});
  if(!response.ok)throw new Error(await response.text()||'File could not be sent.');
  const message=readMessage(await response.json());if(!message?.fileAttachment)throw new Error('Invalid file response.');return message;
}
export async function downloadFile(file:FileAttachment){
  const response=await fetch(backendAddress(`/api/files/${encodeURIComponent(file.id)}`),{signal:AbortSignal.timeout(60000)});
  if(!response.ok)throw new Error('This file is no longer available on this device.');
  const blob=await response.blob();const url=URL.createObjectURL(blob);
  const link=document.createElement('a');link.href=url;link.download=file.name;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function fileSize(size:number){return size<1024?`${size} B`:size<1024*1024?`${(size/1024).toFixed(1)} KB`:`${(size/1024/1024).toFixed(1)} MB`;}
