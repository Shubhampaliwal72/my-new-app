import {useState} from 'react';
import {RasterPreview,previewable} from './MediaGallery';
import Dialog from '../../components/ui/Dialog';
import {Download,File,Loader2} from 'lucide-react';
import {downloadFile,fileSize} from '../../services/fileTransfer';
import {errorMessage} from '../../types/guards';
import type {FileAttachment} from '../../types/messenger';
export default function AttachmentCard({file}:{file:FileAttachment}){
 const [preview,setPreview]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const download=async()=>{setBusy(true);setError('');try{await downloadFile(file)}catch(failure){setError(errorMessage(failure))}finally{setBusy(false)}};
 return <div className="attachment-with-preview">{previewable(file)&&<RasterPreview file={file} onOpen={()=>setPreview(true)}/>}<div className="attachment-card"><File size={25}/><div><strong>{file.name}</strong><small>{fileSize(file.size)}</small>{error&&<p role="alert">{error}</p>}</div><button type="button" className="ui-icon-button" disabled={busy} aria-label={`Download ${file.name}`} onClick={()=>void download()}>{busy?<Loader2 size={18} className="animate-spin"/>:<Download size={18}/>}</button></div>{preview&&<Dialog className="media-gallery-dialog" title={file.name} onClose={()=>setPreview(false)} footer={<button className="ui-button" disabled={busy} onClick={()=>void download()}>Save original</button>}><RasterPreview file={file}/>{error&&<p className="ui-error" role="alert">{error}</p>}</Dialog>}</div>;
}
