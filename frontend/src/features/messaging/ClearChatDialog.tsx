import {useEffect,useMemo,useRef,useState} from 'react';
import {Loader2,Monitor,Trash2,Users} from 'lucide-react';
import Dialog from '../../components/ui/Dialog';
import {errorMessage} from '../../types/guards';
import type {useConversations} from './useConversations';
import type {useMessageActions} from './useMessageActions';
import {clearApi,clearStatusText,newClearID,type ClearScope,type ClearView} from './clearApi';

type Props=Pick<ReturnType<typeof useConversations>,'selectedPeer'>&Pick<ReturnType<typeof useMessageActions>,'setIsClearChatModalOpen'>;
export default function ClearChatDialog({selectedPeer,setIsClearChatModalOpen}:Props){
 const [scope,setScope]=useState<ClearScope>('me');
 const [view,setView]=useState<ClearView|null>(null);
 const [busy,setBusy]=useState(false),[reviewing,setReviewing]=useState(true),[error,setError]=useState('');
 const [review,setReview]=useState(0);
 const peer=selectedPeer?.id||'';
 const id=useMemo(()=>newClearID(),[peer,scope,review]);
 const live=useRef(true);
 useEffect(()=>{live.current=true;return()=>{live.current=false}},[]);
 useEffect(()=>{
  let cancelled=false;
  setView(null);setError('');setReviewing(true);
  if(!peer)return;
  void clearApi.status(peer,scope).then(async current=>{
   if(cancelled)return;
   if(review===0&&(current.state==='pending'||current.state==='not-confirmed'&&current.localCleared))return current;
   return clearApi.prepare(peer,scope,id,current.revision);
  }).then(result=>{if(!cancelled&&result)setView(result)}).catch(failure=>{if(!cancelled)setError(errorMessage(failure,'Could not prepare this scope. No messages were cleared.'))}).finally(()=>{if(!cancelled)setReviewing(false)});
  return()=>{cancelled=true};
 },[peer,scope,id,review]);
 useEffect(()=>{
  if(view?.state!=='prepared')return;
  const expire=()=>{setError('This prepared scope expired. Review a new scope before clearing.');setView(current=>current?.requestId===view.requestId?{...current,state:'not-confirmed'}:current)};
  const timeout=setTimeout(expire,Math.max(0,view.expiresAt-Date.now()));
  return()=>clearTimeout(timeout);
 },[view?.state,view?.requestId,view?.expiresAt]);
 useEffect(()=>{
  if(view?.state!=='pending')return;
  let cancelled=false,inFlight=false;
  const poll=async()=>{
   if(inFlight)return;inFlight=true;
   try{const result=await clearApi.status(peer,scope);if(!cancelled&&result.requestId===view.requestId)setView(result)}
   catch{if(!cancelled)setError('Unable to confirm the current outcome. Reopen this dialog to review it.')}
   finally{inFlight=false}
  };
  const timer=setInterval(()=>void poll(),750);void poll();
  return()=>{cancelled=true;clearInterval(timer)};
 },[peer,scope,view?.state,view?.requestId]);
 if(!selectedPeer)return null;
 const close=()=>setIsClearChatModalOpen(false);
 const confirm=async()=>{
  if(!view)return;setBusy(true);setError('');
  try{const result=await clearApi.commit(peer,scope,view.requestId);if(live.current){setView(result);window.dispatchEvent(new CustomEvent('lan_history_scope_changed',{detail:{peerId:peer}}))}}
  catch(failure){if(live.current)setError(errorMessage(failure,'Not Confirmed. Review the outcome before trying again.'))}
  finally{if(live.current)setBusy(false)}
 };
 const retry=view?.state==='not-confirmed'&&view.localCleared;
 const ready=!!view&&(view.state==='prepared'&&view.expiresAt>Date.now()||retry);
 return <Dialog title="Clear conversation?" description={selectedPeer.displayName} onClose={close} busy={busy} footer={<>
  <button className="ui-button" onClick={close} disabled={busy}>{view?.state==='confirmed'?'Done':'Close'}</button>
  {view?.state==='not-confirmed'&&<button className="ui-button" disabled={busy} onClick={()=>setReview(value=>value+1)}>Review a new clear</button>}
  {view?.state!=='confirmed'&&<button className="ui-button ui-primary" onClick={()=>void confirm()} disabled={busy||reviewing||!ready}>{busy||reviewing?<Loader2 size={16} className="animate-spin"/>:<Trash2 size={16}/>} {busy?'Submitting...':reviewing?'Preparing scope...':retry?'Retry confirmation':scope==='me'?'Clear for me':'Clear prepared copies'}</button>}
 </>}>
  <p className="ui-muted">Review the messages included before confirming. Clearing cannot be undone; newer messages are kept.</p>
  <div className="ui-choice-list">
   <label className="ui-choice"><input type="radio" name="clear-scope" value="me" checked={scope==='me'} onChange={()=>setScope('me')} disabled={busy||view?.state==='pending'}/><Monitor size={20}/><span><strong>Only on this device</strong><small>{selectedPeer.displayName} keeps their copy.</small></span></label>
   <label className="ui-choice"><input type="radio" name="clear-scope" value="everyone" checked={scope==='everyone'} onChange={()=>setScope('everyone')} disabled={busy||view?.state==='pending'}/><Users size={20}/><span><strong>On both devices</strong><small>Requires both updated apps to prepare a fixed scope while connected.</small></span></label>
  </div>
  {view&&<div role="status" aria-live="polite"><p>{clearStatusText(view)}</p><p className="ui-muted">Prepared: {view.localCount} messages here{scope==='everyone'?'; '+view.peerCount+' on the other device':''}.</p></div>}
  {reviewing&&<p role="status">Preparing a fixed scope. No messages are deleted during preparation.</p>}
  {error&&<p role="alert" className="ui-error">{error}</p>}
 </Dialog>;
}
