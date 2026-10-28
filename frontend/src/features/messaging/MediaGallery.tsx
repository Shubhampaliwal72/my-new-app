import {useEffect,useState} from 'react';
import {ChevronLeft,ChevronRight,Download,ImageIcon} from 'lucide-react';
import Dialog from '../../components/ui/Dialog';
import {backendAddress} from '../../services/backendFetch';
import {downloadFile} from '../../services/fileTransfer';
import type {FileAttachment,Message} from '../../types/messenger';
export function previewable(file:FileAttachment){return ['image/png','image/jpeg','image/gif'].includes(file.type.toLowerCase())||/\.(png|jpe?g|gif)$/i.test(file.name)}
export function RasterPreview({file,onOpen}:{file:FileAttachment;onOpen?:()=>void}){
 const [url,setUrl]=useState(''),[failed,setFailed]=useState(false);
 useEffect(()=>{const control=new AbortController();let objectUrl='';setUrl('');setFailed(false);
 void fetch(backendAddress('/api/files/'+encodeURIComponent(file.id)+'/thumbnail'),{signal:control.signal}).then(async response=>{if(!response.ok||response.headers.get('content-type')?.split(';')[0]!=='image/png')throw new Error('unavailable');const blob=await response.blob();if(blob.size>2*1024*1024)throw new Error('too large');if(!control.signal.aborted){objectUrl=URL.createObjectURL(blob);setUrl(objectUrl)}}).catch(()=>{if(!control.signal.aborted)setFailed(true)});
 return()=>{control.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)};
 },[file.id]);
 return <button type="button" className="raster-preview" disabled={!url} onClick={onOpen} aria-label={'Preview '+file.name}>{url?<img src={url} alt={file.name} loading="lazy" onError={()=>{setFailed(true);setUrl('')}}/>:<span><ImageIcon size={24}/>{failed?'Preview unavailable':'Loading preview...'}</span>}</button>;
}
export default function MediaGallery({messages,close,initialId}:{messages:Message[];close:()=>void;initialId?:string}){
 const files=[...new Map(messages.flatMap(message=>message.fileAttachment&&previewable(message.fileAttachment)?[[message.fileAttachment.id,message.fileAttachment] as const]:[])).values()];
 const [selected,setSelected]=useState(()=>Math.max(0,files.findIndex(file=>file.id===initialId))),[error,setError]=useState('');const current=files[selected];
 useEffect(()=>{const key=(event:KeyboardEvent)=>{if(event.key==='ArrowLeft')setSelected(value=>Math.max(0,value-1));if(event.key==='ArrowRight')setSelected(value=>Math.min(files.length-1,value+1))};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key)},[files.length]);
 return <Dialog className="media-gallery-dialog" title="Shared images" description="Previews of images stored on this device." onClose={close} footer={<><button className="ui-button" disabled={!current} onClick={()=>{if(current)void downloadFile(current).catch(()=>setError('The original image is no longer available.'))}}><Download size={16}/>Save original</button><button className="ui-button" onClick={close}>Close</button></>}>
 {current?<><RasterPreview key={current.id} file={current}/><div className="gallery-navigation"><button className="ui-icon-button" aria-label="Previous image" disabled={selected===0} onClick={()=>setSelected(value=>value-1)}><ChevronLeft size={20}/></button><span>{selected+1} / {files.length}</span><button className="ui-icon-button" aria-label="Next image" disabled={selected>=files.length-1} onClick={()=>setSelected(value=>value+1)}><ChevronRight size={20}/></button></div><p className="ui-muted">{current.name}</p><div className="gallery-grid">{files.map((file,index)=><button type="button" className="ui-button" key={file.id} aria-pressed={selected===index} onClick={()=>{setSelected(index);setError('')}}>{file.name}</button>)}</div></>:<p className="ui-muted">No supported images in this conversation yet.</p>}{error&&<p className="ui-error" role="alert">{error}</p>}
 </Dialog>;
}
