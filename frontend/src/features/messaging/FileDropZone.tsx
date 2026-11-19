import {createContext,useContext,useEffect,useRef,useState,type DragEvent,type ReactNode} from 'react';
import {FileUp,Folder,Loader2,X} from 'lucide-react';
import {useNotify} from '../../components/ui/Notifications';
import {errorMessage} from '../../types/guards';
import {fileSize} from '../../services/fileTransfer';
import {isFolder,readDroppedSelections,selectionSize,validateQueuedFiles,validateSelection,type AttachmentSelection,type TransferProgress} from './fileQueue';
import {FILE_LIMITS} from './filePolicy';
import {cancelInboundTransfer,listInboundTransfers,type InboundTransfer} from './inboundTransfers';

type Pending={id:string;selection:AttachmentSelection;progress?:TransferProgress};
type Queue={add:(files:AttachmentSelection[])=>void;disabled:boolean;busy:boolean};
const AttachmentQueue=createContext<Queue>({add:()=>{},disabled:true,busy:false});
export const useAttachmentQueue=()=>useContext(AttachmentQueue);
type Props={children:ReactNode;disabled:boolean;conversationId:string;send:(file:AttachmentSelection,id?:string,progress?:(value:TransferProgress)=>void)=>Promise<boolean>;cancel:()=>void;uploading:boolean};

export default function FileDropZone({children,disabled,conversationId,send,cancel,uploading}:Props){
 const [pending,setPending]=useState<Pending[]>([]),[dragging,setDragging]=useState(false),[sending,setSending]=useState(false),[reading,setReading]=useState(false),[incoming,setIncoming]=useState<InboundTransfer[]>([]);
 const notify=useNotify(),depth=useRef(0),cancelBatch=useRef(false),mounted=useRef(true),busy=useRef(false);
 const readingController=useRef<AbortController|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;cancelBatch.current=true;readingController.current?.abort()}},[]);
 useEffect(()=>{if(!conversationId)return;let alive=true,busy=false,request:AbortController|undefined;const refresh=async()=>{if(busy)return;busy=true;request=new AbortController();try{const rows=await listInboundTransfers(conversationId,request.signal);if(alive)setIncoming(current=>current.length===rows.length&&rows.every((row,index)=>{const old=current[index];return old?.id===row.id&&old.receivedBytes===row.receivedBytes&&old.totalBytes===row.totalBytes&&old.senderName===row.senderName&&old.fileName===row.fileName})?current:rows)}catch{/* Keep the conversation usable if the local transfer endpoint is temporarily unavailable. */}finally{busy=false;request=undefined}};void refresh();const timer=setInterval(()=>void refresh(),1000);return()=>{alive=false;clearInterval(timer);request?.abort()}},[conversationId]);
 const stopIncoming=async(transfer:InboundTransfer)=>{try{await cancelInboundTransfer(transfer.id,conversationId);notify('Stopped this incoming transfer. The sender may retry its queued file.')}catch(error){notify(errorMessage(error,'This incoming transfer has already finished.'))}finally{if(mounted.current)setIncoming(rows=>rows.filter(row=>row.id!==transfer.id))}};
 const add=(selections:AttachmentSelection[])=>{
  if(disabled||busy.current){notify(disabled?'Choose a conversation to send files.':'Wait for the current files to finish.');return}
  let count=0,directoryCount=0;
  for(const selection of selections){count+=isFolder(selection)?selection.entries.length:1;directoryCount+=isFolder(selection)?selection.emptyDirectories?.length||0:0;if(count>FILE_LIMITS.folderFiles){notify(`Review at most ${FILE_LIMITS.folderFiles} files at a time. Split this selection before sending.`);return}if(directoryCount>FILE_LIMITS.folderFiles){notify(`Review at most ${FILE_LIMITS.folderFiles} empty folders at a time. Split this selection before sending.`);return}const problem=validateSelection(selection);if(problem){notify(problem);return}}
  const files=selections.flatMap(selection=>isFolder(selection)?selection.entries.map(entry=>entry.file):[selection]);
  const existing=pending.reduce((sum,item)=>sum+(isFolder(item.selection)?item.selection.entries.length:1),0);
  const problem=files.length?validateQueuedFiles(files,existing):null;
  if(problem){notify(problem);return}
  const existingDirectories=pending.reduce((sum,item)=>sum+(isFolder(item.selection)?item.selection.emptyDirectories?.length||0:0),0);
  if(existingDirectories+directoryCount>FILE_LIMITS.folderFiles){notify(`Review at most ${FILE_LIMITS.folderFiles} empty folders at a time. Split this selection before sending.`);return}
  setPending(old=>[...old,...selections.map(selection=>({id:crypto.randomUUID(),selection}))]);
 };
 const isFiles=(event:DragEvent)=>Array.from(event.dataTransfer.types).includes('Files');
 const drop=async(event:DragEvent)=>{
  if(!isFiles(event))return;event.preventDefault();event.stopPropagation();depth.current=0;setDragging(false);
  if(disabled||busy.current||readingController.current){notify(disabled?'Choose a conversation to send files.':'Wait for the current files to finish.');return}
  const items=Array.from(event.dataTransfer.items),fallback=Array.from(event.dataTransfer.files);
  const controller=new AbortController();readingController.current=controller;setReading(true);
  try{const selections=await readDroppedSelections(items,fallback,controller.signal);if(mounted.current&&!controller.signal.aborted)add(selections)}catch(error){if(mounted.current&&!controller.signal.aborted)notify(errorMessage(error,'Could not read the selected folder.'))}finally{if(readingController.current===controller){readingController.current=null;if(mounted.current)setReading(false)}}
 };
 const confirm=async()=>{
  if(busy.current||uploading||reading)return;busy.current=true;setSending(true);cancelBatch.current=false;
  try{for(const item of pending){
   if(cancelBatch.current)break;
   const progress=(value:TransferProgress)=>{if(mounted.current)setPending(old=>old.map(row=>row.id===item.id?{...row,progress:value}:row))};
   if(!await send(item.selection,item.id,progress))break;
   if(mounted.current)setPending(old=>old.filter(row=>row.id!==item.id));
  }}finally{busy.current=false;if(mounted.current){setSending(false);setPending(old=>old.map(item=>({...item,progress:undefined})))}}
 };
 return <AttachmentQueue.Provider value={{add,disabled,busy:sending||uploading||reading}}><div className="file-drop-zone" onDragEnter={event=>{if(isFiles(event)){event.preventDefault();depth.current++;setDragging(true)}}} onDragOver={event=>{if(isFiles(event)){event.preventDefault();event.dataTransfer.dropEffect=disabled?'none':'copy'}}} onDragLeave={event=>{if(isFiles(event)&&--depth.current<=0){depth.current=0;setDragging(false)}}} onDrop={event=>void drop(event)}>
  {children}
  {dragging&&<div className="file-drop-overlay" role="status"><FileUp size={36}/><strong>{disabled?'Choose a conversation to send files':'Drop files or folders to review'}</strong><span>Nothing is sent until you confirm.</span></div>}
  {(pending.length>0||reading||incoming.length>0)&&<section className="pending-files" aria-label="File transfers">
   {incoming.length>0&&<ul aria-label="Incoming transfers">{incoming.map(transfer=><li key={transfer.id}><FileUp size={19}/><span>Receiving {transfer.fileName||'a file'} from {transfer.senderName||'Nearby PC'}<small>{transfer.receivedBytes.toLocaleString()} of {transfer.totalBytes.toLocaleString()} bytes</small><span className="transfer-status"><progress max={Math.max(transfer.totalBytes,1)} value={transfer.receivedBytes} aria-label={'Receiving '+(transfer.fileName||'file')+' from '+(transfer.senderName||'nearby PC')}/></span></span><button type="button" className="ui-button" onClick={()=>void stopIncoming(transfer)}>Stop receiving</button></li>)}</ul>}
   {reading&&<button type="button" className="ui-button" onClick={()=>{readingController.current?.abort();readingController.current=null;setReading(false)}}>Stop reading</button>}
   {reading&&<p className="transfer-status" role="status"><Loader2 className="animate-spin" size={16}/>Reading folder…</p>}
   <ul>{pending.map(item=><li key={item.id}>{isFolder(item.selection)?<Folder size={19}/>:<FileUp size={19}/>}<span>{item.selection.name}<small>{fileSize(selectionSize(item.selection))}{isFolder(item.selection)?' · '+item.selection.entries.length+' files'+((item.selection.emptyDirectories?.length||0)>0?' · '+item.selection.emptyDirectories!.length+' empty folders':'')+' · sent as ZIP':''}</small>{item.progress&&<span className="transfer-status" role="status"><Loader2 size={14} className="animate-spin"/>{item.progress.phase==='uploading'?'Uploading to Lymora':item.progress.phase==='preparing'?'Preparing folder':'Sending · waiting for delivery'}{item.progress.phase==='uploading'&&item.progress.percent!==undefined?' '+item.progress.percent+'%':''}{item.progress.phase==='uploading'&&<progress max={100} value={item.progress.percent} aria-label={'Uploading '+item.selection.name}/>}</span>}</span><button type="button" className="ui-icon-button" disabled={sending} aria-label={'Remove '+item.selection.name} onClick={()=>setPending(old=>old.filter(row=>row.id!==item.id))}><X size={16}/></button></li>)}</ul>
   {pending.length>0&&<div className="pending-file-actions"><button type="button" className="ui-button" onClick={()=>{cancelBatch.current=true;cancel();if(!sending)setPending([])}}>{sending?'Stop sending':'Discard'}</button><button type="button" className="ui-button ui-primary" disabled={sending||uploading||reading} onClick={()=>void confirm()}>{sending?<><Loader2 size={15} className="animate-spin"/>Sending…</>:'Send '+pending.length+' '+(pending.length===1?'file':'files')}</button></div>}
  </section>}
 </div></AttachmentQueue.Provider>;
}
