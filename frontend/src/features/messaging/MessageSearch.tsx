import {useEffect,useRef,useState,type FormEvent} from 'react';
import {Search} from 'lucide-react';
import {messageText} from './localMessages';
import Dialog from '../../components/ui/Dialog';
import {searchHistory,type HistoryHit} from '../../services/historySearch';
import {errorMessage} from '../../types/guards';

export default function MessageSearch({close,navigate,currentConversation,conversationTitle}:{close:()=>void;navigate:(hit:HistoryHit)=>boolean;currentConversation?:string;conversationTitle?:string}){
 const [text,setText]=useState(''),[sender,setSender]=useState(''),[after,setAfter]=useState(''),[before,setBefore]=useState(''),[kind,setKind]=useState('any'),[conversation,setConversation]=useState(currentConversation||'');
 const [hits,setHits]=useState<HistoryHit[]>([]),[total,setTotal]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(''),[searched,setSearched]=useState(false);
 const active=useRef<AbortController|null>(null);useEffect(()=>()=>active.current?.abort(),[]);
 useEffect(()=>{active.current?.abort();setHits([]);setTotal(0);setSearched(false);setBusy(false)},[text,sender,after,before,kind,conversation]);
 const search=async(event?:FormEvent,offset=0)=>{
  event?.preventDefault();active.current?.abort();const controller=new AbortController();active.current=controller;setBusy(true);setError('');
  try{const data=await searchHistory({text,sender,kind,conversation,after,before},offset,controller.signal);const results=data.results;
   if(!controller.signal.aborted){setHits(old=>offset?[...old,...results]:results);setTotal(data.total);setSearched(true)}
  }catch(failure){if(!controller.signal.aborted)setError(errorMessage(failure));}finally{if(!controller.signal.aborted)setBusy(false)}
 };
 return <Dialog title="Search messages" description={conversationTitle?"Search in "+conversationTitle+". History stays on this device.":"Search history stored on this device."} onClose={close} footer={<button className="ui-button" onClick={close}>Close</button>}>
 <form className="ui-form" onSubmit={event=>void search(event)}><label className="ui-field">Keywords<input autoFocus maxLength={256} value={text} onChange={event=>setText(event.target.value)} placeholder="Words or attachment names"/></label>
 <div className="search-filter-grid"><label className="ui-field">Sender<input maxLength={120} value={sender} onChange={event=>setSender(event.target.value)}/></label><label className="ui-field">Type<select value={kind} onChange={event=>setKind(event.target.value)}><option value="any">All messages</option><option value="text">Text</option><option value="file">Attachments</option><option value="image">Images</option></select></label><label className="ui-field">From<input type="date" value={after} onChange={event=>setAfter(event.target.value)}/></label><label className="ui-field">To<input type="date" value={before} min={after||undefined} onChange={event=>setBefore(event.target.value)}/></label></div>
 {currentConversation&&<label className="ui-field">Conversation<select value={conversation} onChange={event=>setConversation(event.target.value)}><option value="">All conversations</option><option value={currentConversation}>{conversationTitle||'Current conversation'}</option></select></label>}
 <button className="ui-button ui-primary" disabled={busy} type="submit"><Search size={16}/>{busy?'Searching...':'Search'}</button></form>
 {error&&<p className="ui-error" role="alert">{error}</p>}{searched&&<p className="ui-muted" role="status">{total} {total===1?'result':'results'}</p>}
 <div className="search-results">{hits.map(hit=><button type="button" className="search-result" key={(hit.group?'group:':'')+hit.conversationId+hit.message.id} onClick={()=>{if(navigate(hit))close();else setError('This conversation is no longer in your device or group list.')}}><strong>{hit.title}</strong><small>{hit.message.from} - {new Date(hit.message.timestamp).toLocaleString()}</small><span>{messageText(hit.message).slice(0,240)}</span></button>)}</div>
 {hits.length<total&&<button className="ui-button" disabled={busy} onClick={()=>void search(undefined,hits.length)}>Load more results</button>}
 </Dialog>;
}
