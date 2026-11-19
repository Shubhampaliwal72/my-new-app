import {useEffect,useState} from 'react';
import Dialog from '../../components/ui/Dialog';
import {errorMessage} from '../../types/guards';
import type {LocalEditableMessage} from './localMessages';
import {reviewSharedDelete,saveSharedDelete,type DeleteReview} from './sharedDeletes';

export default function SharedMessageDeleter({target,message,close}:{target:string;message:LocalEditableMessage;close:()=>void}) {
 const [review,setReview]=useState<DeleteReview>(),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{let current=true;void reviewSharedDelete(target,message.id,message.sharedDelete?.original||'').then(value=>{if(current)setReview(value)}).catch(failure=>{if(current)setError(errorMessage(failure,'This message is no longer eligible for shared deletion.'))}).finally(()=>{if(current)setLoading(false)});return()=>{current=false}},[target,message.id,message.sharedDelete?.original]);
 const confirm=async()=>{if(!review||busy)return;setBusy(true);setError('');try{await saveSharedDelete(review);close()}catch(failure){setError(errorMessage(failure,'The deletion was not confirmed. Your review is kept.'));setBusy(false)}};
 const retrying=review?.terminal===true;
 return <Dialog title={retrying?'Review deletion retry':'Delete for everyone'} description={retrying?'Your copy is already removed. Review a new request to reach the currently eligible original devices.':'This removes the message from supported devices after each device confirms.'} onClose={close} busy={busy} footer={<><button className="ui-button" type="button" disabled={busy} onClick={close}>Cancel</button><button className="ui-button ui-danger" type="button" disabled={!review||loading||busy} onClick={()=>void confirm()}>{busy?'Saving…':retrying?'Queue reviewed retry':'Delete for everyone'}</button></>}>
  {loading?<p className="ui-muted">Checking the original message and recipient list…</p>:review&&<div className="ui-form"><div className="shared-delete-preview">{review.preview||'Attachment message'}</div><p className="ui-muted">This request targets {review.intended} original recipient device{review.intended===1?'':'s'}{review.excluded?`; ${review.excluded} removed or rejoined device${review.excluded===1?' is':'s are'} excluded`:''}. {retrying?'Only currently eligible devices are included in this reviewed retry.':'Your copy is removed when you confirm. Other devices report their own result.'}</p><p className="ui-muted">Downloaded or copied files cannot be recalled.</p></div>}{error&&<p role="alert" className="ui-error">{error}</p>}
 </Dialog>;
}
