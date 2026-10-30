import {useState,type FormEvent} from 'react';
import {PencilLine,RotateCcw} from 'lucide-react';
import Dialog from '../../components/ui/Dialog';
import {errorMessage} from '../../types/guards';
import {messageText,saveLocalEdit,type LocalEditableMessage} from './localMessages';

export default function LocalMessageEditor({target,message,close}:{target:string;message:LocalEditableMessage;close:()=>void}) {
 const [baseline]=useState(()=>({target,message}));
 const [body,setBody]=useState(messageText(baseline.message)),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const submit=async(event:FormEvent)=>{
  event.preventDefault();if(!body.trim()||body.length>20000||busy)return;
  setBusy(true);setError('');
  try{await saveLocalEdit(baseline.target,baseline.message,body);close()}catch(failure){setError(errorMessage(failure,'The local copy could not be saved.'));setBusy(false)}
 };
 return <Dialog title="Edit for me" description="Changes only this device's copy. Other people keep the original message." onClose={close} busy={busy} footer={<><button type="button" className="ui-button" disabled={busy} onClick={close}>Cancel</button><button type="submit" form="local-message-editor" className="ui-button ui-primary" disabled={busy||!body.trim()||body.length>20000||body===messageText(baseline.message)}><PencilLine size={15}/>{busy?'Saving...':'Save local copy'}</button></>}>
  <form id="local-message-editor" className="ui-form" onSubmit={event=>void submit(event)}><label className="ui-field">Your local text<textarea autoFocus rows={5} maxLength={20000} value={body} onChange={event=>setBody(event.target.value)} aria-describedby="local-edit-note"/></label><p id="local-edit-note" className="ui-muted">The sent text and delivery status stay unchanged. You can restore the original at any time.</p>{baseline.message.localEdit&&baseline.message.localEdit.body!==baseline.message.body&&<button type="button" className="ui-button" disabled={busy} onClick={()=>setBody(baseline.message.body)}><RotateCcw size={15}/>Use original text</button>}{error&&<p role="alert" className="ui-error">{error}</p>}</form>
 </Dialog>;
}
