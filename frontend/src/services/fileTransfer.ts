import {backendAddress} from './backendFetch';
import {readMessage} from '../types/guards';
import type {FileAttachment,MessagePayload} from '../types/messenger';
import {isFolder,validateSelection,type AttachmentSelection,type FolderUpload,type TransferProgress} from '../features/messaging/fileQueue';

export function folderFormData(selection:FolderUpload):FormData {
 const form=new FormData();
 for(const directory of selection.emptyDirectories||[])form.append('directory',directory);
 for(const entry of selection.entries){form.append('path',entry.path);form.append('file',entry.file)}
 return form;
}

/** XHR streams File/FormData and reports local upload progress without buffering file bytes. */
export function uploadFile(selection:AttachmentSelection,target:string,id:string,signal?:AbortSignal,progress?:(value:TransferProgress)=>void):Promise<MessagePayload>{
 return new Promise((resolve,reject)=>{
  const problem=validateSelection(selection);if(problem){reject(new Error(problem));return}
  const folder=isFolder(selection),params=new URLSearchParams({target,id,name:selection.name});
  const request=new XMLHttpRequest();
  request.open('POST',backendAddress('/api/files'+(folder?'/folder':'')+'?'+params));
  const abort=()=>request.abort();
  const clean=()=>signal?.removeEventListener('abort',abort);
  request.onerror=()=>{clean();reject(new Error('File could not be uploaded. Check the local service and available storage.'))};
  request.onabort=()=>{clean();reject(new DOMException('Upload cancelled','AbortError'))};
  request.upload.onprogress=event=>progress?.({phase:'uploading',percent:event.lengthComputable?Math.min(100,Math.floor(event.loaded/event.total*100)):undefined});
  request.upload.onload=()=>progress?.({phase:folder?'preparing':'sending'});
  request.onload=()=>{
   clean();
   if(request.status<200||request.status>=300){reject(new Error(request.responseText||'File could not be sent.'));return}
   try{const message=readMessage(JSON.parse(request.responseText));if(!message?.fileAttachment)throw new Error('Invalid file response.');resolve(message)}catch(error){reject(error)}
  };
  if(signal?.aborted){reject(new DOMException('Upload cancelled','AbortError'));return}
  signal?.addEventListener('abort',abort,{once:true});progress?.({phase:'uploading',percent:0});
  if(folder){
   request.send(folderFormData(selection));
  }else{request.setRequestHeader('Content-Type',selection.type||'application/octet-stream');request.send(selection)}
 });
}

export async function downloadFile(file:FileAttachment){
 const url=backendAddress(`/api/files/${encodeURIComponent(file.id)}`);
 const response=await fetch(url,{method:'HEAD',signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw new Error('This file is no longer available on this device.');
 // Chromium/Electron streams the download to disk and shows its native progress.
 const link=document.createElement('a');link.href=url;link.download=file.name;document.body.append(link);link.click();link.remove();
}
export function fileSize(size:number){
 const units=['B','KB','MB','GB','TB','PB'];let unit=0;
 while(size>=1024&&unit<units.length-1){size/=1024;unit++}
 return (unit===0?size.toString():size.toFixed(1))+' '+units[unit];
}
