import {useEffect,useState} from 'react';
import Dialog from '../../components/ui/Dialog';
import {errorMessage} from '../../types/guards';
import {deleteStatusLabel,sharedDeleteStatuses,type DeleteStatus} from './sharedDeletes';
import SharedMessageDeleter from './SharedMessageDeleter';

export default function SharedDeletionStatusDialog({peerId,close}:{peerId:string;close:()=>void}) {
 const [items,setItems]=useState<DeleteStatus[]>([]),[error,setError]=useState(''),[retry,setRetry]=useState<DeleteStatus>(),[generation,setGeneration]=useState(0);
 useEffect(()=>{let current=true;void sharedDeleteStatuses(peerId).then(value=>{if(current)setItems(value)}).catch(failure=>{if(current)setError(errorMessage(failure,'Deletion status is unavailable.'))});return()=>{current=false}},[peerId,generation]);
 if(retry)return <SharedMessageDeleter target={peerId} message={{id:retry.messageId,body:'',outgoing:true,sharedDelete:retry.view}} close={()=>{setRetry(undefined);setGeneration(n=>n+1)}}/>;
 return <Dialog title="Shared deletion status" description="A confirmation means that a supported recipient device saved this exact request. It does not confirm simultaneous erasure or remove downloaded copies." onClose={close}>
  {error&&<p role="alert" className="ui-error">{error}</p>}{!error&&!items.length&&<p className="ui-muted">No shared deletion requests in this conversation.</p>}
  <ul className="shared-delete-status-list">{items.map(item=><li key={item.original}><strong>{deleteStatusLabel(item.view.state)}</strong><span>{item.view.confirmed}/{item.view.intended} intended devices confirmed{item.view.excluded?` · ${item.view.excluded} excluded`:''}</span>{item.view.outcome==='unsupported'&&<span role="note">This device did not confirm the deletion protocol. Update both PCs; no older delete, edit, or clear path was used.</span>}<small>Message {item.messageId}</small>{(item.view.state==='paused'||item.view.state==='not-confirmed')&&<button type="button" className="ui-button" onClick={()=>setRetry(item)}>Review retry</button>}</li>)}</ul>
 </Dialog>;
}
