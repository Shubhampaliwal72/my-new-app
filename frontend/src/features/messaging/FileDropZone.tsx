import {useEffect,useRef,useState,type DragEvent,type ReactNode} from 'react';
import {FileUp,X} from 'lucide-react';
import {fileSize} from '../../services/fileTransfer';
import {validateQueuedFiles} from './fileQueue';
type Pending={id:string;file:File};
type Props={children:ReactNode;disabled:boolean;send:(file:File,id?:string)=>Promise<boolean>;cancel:()=>void;uploading:boolean};
export default function FileDropZone({children,disabled,send,cancel,uploading}:Props){
 const [pending,setPending]=useState<Pending[]>([]),[dragging,setDragging]=useState(false),[error,setError]=useState(''),[sending,setSending]=useState(false);
 const depth=useRef(0),cancelBatch=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;cancelBatch.current=true}},[]);
 const isFiles=(event:DragEvent)=>Array.from(event.dataTransfer.types).includes('Files');
 const drop=(event:DragEvent)=>{
  if(!isFiles(event))return;event.preventDefault();event.stopPropagation();depth.current=0;setDragging(false);
  if(disabled||sending){setError(disabled?'Choose another device to send files.':'Wait for the current files to finish.');return;}
  if(Array.from(event.dataTransfer.items).some(item=>item.kind==='file'&&item.webkitGetAsEntry?.()?.isDirectory)){setError('Folders cannot be sent. Open the folder and choose individual files.');return;}
  const files=Array.from(event.dataTransfer.files),problem=validateQueuedFiles(files,pending.length);
  if(problem){setError(problem);return;}setError('');setPending(old=>[...old,...files.map(file=>({id:crypto.randomUUID(),file}))]);
 };
 const confirm=async()=>{
  if(sending||uploading)return;setSending(true);cancelBatch.current=false;
  try{for(const item of pending){if(cancelBatch.current||!await send(item.file,item.id))break;if(mounted.current)setPending(old=>old.filter(file=>file.id!==item.id));}}
  finally{if(mounted.current)setSending(false);}
 };
 return <div className="file-drop-zone" onDragEnter={event=>{if(isFiles(event)){event.preventDefault();depth.current++;setDragging(true)}}} onDragOver={event=>{if(isFiles(event)){event.preventDefault();event.dataTransfer.dropEffect=disabled?'none':'copy'}}} onDragLeave={event=>{if(isFiles(event)&&--depth.current<=0){depth.current=0;setDragging(false)}}} onDrop={drop}>
  {children}
  {dragging&&<div className="file-drop-overlay" role="status"><FileUp size={36}/><strong>{disabled?'Choose another device to send files':'Drop files to review before sending'}</strong><span>Up to 10 files, 25 MiB each</span></div>}
  {(pending.length>0||error)&&<section className="pending-files" aria-label="Pending attachments">
   {error&&<p className="ui-error" role="alert">{error}</p>}
   {pending.length>0&&<><ul>{pending.map(item=><li key={item.id}><span>{item.file.name}<small>{fileSize(item.file.size)}</small></span><button type="button" className="ui-icon-button" disabled={sending} aria-label={'Remove '+item.file.name} onClick={()=>setPending(old=>old.filter(file=>file.id!==item.id))}><X size={16}/></button></li>)}</ul>
   <div className="pending-file-actions"><button type="button" className="ui-button" onClick={()=>{cancelBatch.current=true;cancel();if(!sending)setPending([])}}>{sending?'Cancel upload':'Discard'}</button><button type="button" className="ui-button ui-primary" disabled={sending||uploading} onClick={()=>void confirm()}>Send {pending.length} {pending.length===1?'file':'files'}</button></div></>}
  </section>}
 </div>;
}
