import {useState} from 'react';
import {Download,File,Loader2} from 'lucide-react';
import {downloadFile,fileSize} from '../../services/fileTransfer';
import {errorMessage} from '../../types/guards';
import type {FileAttachment} from '../../types/messenger';
export default function AttachmentCard({file}:{file:FileAttachment}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const download=async()=>{setBusy(true);setError('');try{await downloadFile(file)}catch(failure){setError(errorMessage(failure))}finally{setBusy(false)}};
 return <div className="attachment-card"><File size={25}/><div><strong>{file.name}</strong><small>{fileSize(file.size)}</small>{error&&<p role="alert">{error}</p>}</div><button type="button" className="ui-icon-button" disabled={busy} aria-label={`Download ${file.name}`} onClick={()=>void download()}>{busy?<Loader2 size={18} className="animate-spin"/>:<Download size={18}/>}</button></div>;
}
