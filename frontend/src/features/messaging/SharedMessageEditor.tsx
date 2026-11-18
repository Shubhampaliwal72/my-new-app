import {useState,type FormEvent} from 'react';
import Dialog from '../../components/ui/Dialog';
import {errorMessage} from '../../types/guards';
import type {LocalEditableMessage} from './localMessages';
import {saveSharedEdit,sharedText} from './sharedEdits';

export default function SharedMessageEditor({target,message,close}:{target:string;message:LocalEditableMessage;close:()=>void}) {
 const [baseline]=useState(()=>({target,message}));
 const [body,setBody]=useState(()=>sharedText(baseline.message)),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const reviewing=baseline.message.sharedEdit?.state==='paused';
 const submit=async(event:FormEvent)=>{
  event.preventDefault();if(!body.trim()||Array.from(body).length>20000||busy)return;
  setBusy(true);setError('');
  try{await saveSharedEdit(baseline.target,baseline.message.id,body,baseline.message.sharedEdit?.revision||'0');close()}
  catch(failure){setError(errorMessage(failure,'The shared edit could not be saved. Your draft is kept.'));setBusy(false)}
 };
 return <Dialog title="Edit for everyone" description="Send updated text to the original eligible devices. Each device confirms independently." onClose={close} busy={busy} footer={<><button type="button" className="ui-button" disabled={busy} onClick={close}>Cancel</button><button type="submit" form="shared-message-editor" className="ui-button ui-primary" disabled={busy||!body.trim()||Array.from(body).length>20000||!reviewing&&body===sharedText(baseline.message)}>{busy?'Saving…':reviewing?'Review and retry edit':'Queue shared edit'}</button></>}>
  <form id="shared-message-editor" className="ui-form" onSubmit={event=>void submit(event)}><label className="ui-field">Shared message text<textarea autoFocus rows={5} value={body} onChange={event=>setBody(event.target.value)} aria-describedby="shared-edit-note"/></label><p id="shared-edit-note" className="ui-muted">Offline devices may keep earlier text until they confirm. Private corrections on this device stay private.</p>{reviewing&&<p className="ui-muted">Retry creates a new author revision for the currently paired, eligible original devices. Removed and rejoined devices stay excluded.</p>}{!!baseline.message.sharedEdit?.excluded&&<p className="ui-muted">{baseline.message.sharedEdit.excluded} removed or rejoined device(s) are excluded from this edit.</p>}{error&&<p role="alert" className="ui-error">{error}</p>}</form>
 </Dialog>;
}
