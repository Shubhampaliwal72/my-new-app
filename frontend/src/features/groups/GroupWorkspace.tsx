import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, CalendarClock, CheckCheck, Clock, Reply, Send, UsersRound, X } from 'lucide-react';
import ScheduledMessages from '../messaging/ScheduledMessages';
import { composerKeyboard } from '../messaging/composerKeyboard';
import type { Group, GroupMessage } from './types';

export default function GroupWorkspace({ group, messages, send, members, focusedMessageId }: { focusedMessageId?:string; group: Group; messages: GroupMessage[]; send: (body: string, original?: GroupMessage, replyToMessageId?:string) => Promise<void>; members: () => void }) {
  const [dismissed,setDismissed]=useState(false);
  const focusIndex=!dismissed&&focusedMessageId?messages.findIndex(message=>message.id===focusedMessageId):-1;
  const [reply,setReply]=useState<GroupMessage|null>(null),[scheduleOpen,setScheduleOpen]=useState(false);
  const [draft, setDraft] = useState('');
  const [visible, setVisible] = useState(60);
  const displayed=focusIndex>=0?messages.slice(Math.max(0,focusIndex-25),focusIndex+26):messages.slice(-visible);
  const input = useRef<HTMLTextAreaElement>(null), stream = useRef<HTMLDivElement>(null);
  const lastCount = useRef(0);
  useLayoutEffect(() => { const field = input.current; if (field) { field.style.height = 'auto'; field.style.height = Math.min(field.scrollHeight, 128) + 'px'; } }, [draft]);
  useLayoutEffect(() => {
    const el = stream.current;
    if (el && (lastCount.current === 0 || el.scrollHeight - el.clientHeight - el.scrollTop < 180 || messages.at(-1)?.outgoing && messages.length > lastCount.current)) el.scrollTop = el.scrollHeight;
    lastCount.current = messages.length;
  }, [messages]);
  const submit = (event: FormEvent | { preventDefault: () => void }) => { event.preventDefault(); if (!draft.trim() || draft.length > 20000) return; const body = draft,replyId=reply?.id; setReply(null);setDraft(''); input.current?.focus(); void send(body,undefined,replyId); };
  useLayoutEffect(()=>{if(focusIndex<0||!focusedMessageId)return;const element=stream.current?.querySelector<HTMLElement>('[data-group-message="'+CSS.escape(focusedMessageId)+'"]');if(element){element.dataset.searchMatch='true';element.scrollIntoView({block:'center'});element.focus()}},[focusIndex,focusedMessageId,messages]);
  return <main className="conversation-workspace group-workspace">
    <header className="conversation-header"><div className="group-heading"><span className="ui-avatar conversation-avatar" aria-hidden="true"><UsersRound size={21} /></span><div><strong>{group.name}</strong><button className="group-members-link" onClick={members} aria-label="View group members" data-tooltip="View everyone in this group">{group.members.length} members</button></div></div><button className="ui-icon-button" onClick={members} aria-label="View member list"><UsersRound size={19} /></button></header>
    <div className="conversation-tools"><button className="ui-icon-button" aria-label="Schedule a group message" data-tooltip-side="bottom" onClick={()=>setScheduleOpen(true)}><CalendarClock size={17}/></button></div>
    <div ref={stream} className="message-list group-message-list">
      {focusIndex>=0&&<button className="ui-button" onClick={()=>setDismissed(true)}>Return to latest messages</button>}
      {focusIndex<0&&messages.length > visible && <button className="ui-button group-load-older" onClick={() => { const el = stream.current, height = el?.scrollHeight || 0; setVisible(previous => previous + 60); requestAnimationFrame(() => { if (el) el.scrollTop += el.scrollHeight - height; }); }}>Load earlier messages</button>}
      {!messages.length && <div className="ui-empty"><strong>Your group is ready</strong><p>Send the first message to everyone in {group.name}.</p></div>}
      {displayed.map(message => <GroupBubble key={message.id} message={message} reply={messages.find(original=>original.id===message.replyToMessageId)} onReply={()=>{setReply(message);input.current?.focus()}} retry={() => void send(message.body, message)} />)}
    </div>
    <footer className="conversation-composer group-composer"><div>{reply&&<aside className="reply-composer"><Reply size={16}/><div><strong>Reply to {reply.senderName}</strong><p>{reply.body.slice(0,180)}</p></div><button className="ui-icon-button" aria-label="Cancel group reply" onClick={()=>setReply(null)}><X size={16}/></button></aside>}</div><form className="message-composer-bar" onSubmit={submit}><textarea ref={input} rows={1} value={draft} onChange={event => setDraft(event.target.value)} className="composer-textarea" placeholder={`Message ${group.name}`} aria-label="Group message" aria-describedby="group-shortcuts" onKeyDown={event => composerKeyboard(event, draft, setDraft, submit)} /><button type="submit" className="composer-send" disabled={!draft.trim() || draft.length > 20000} aria-label="Send group message" data-tooltip="Send to everyone (Enter or Ctrl+Enter)"><Send size={20} /></button></form><p id="group-shortcuts" className="composer-shortcuts">Enter to send · Shift+Enter for a new line</p>{draft.length > 20000 && <p className="ui-error">Message exceeds 20,000 characters.</p>}</footer>
    {scheduleOpen&&<ScheduledMessages target={'group:'+group.id} initialBody={draft} onScheduled={body=>{if(draft===body)setDraft('')}} close={()=>setScheduleOpen(false)}/>}
  </main>;
}
function GroupBubble({ message, retry,reply,onReply }: { message: GroupMessage; retry: () => void;reply?:GroupMessage;onReply:()=>void }) {
  const statuses = Object.values(message.deliveries), delivered = statuses.filter(status => status === 'DELIVERED' || status === 'READ').length;
  return <div className={'group-bubble-row ' + (message.outgoing ? 'is-outgoing' : '')} tabIndex={-1} data-group-message={message.id}><div className={message.outgoing ? 'glass-bubble-outgoing group-bubble' : 'glass-bubble-incoming group-bubble'}>
<div className="message-top-actions"><button type="button" className="ui-icon-button" aria-label="Reply to group message" onClick={onReply}><Reply size={14}/></button></div>{message.replyToMessageId&&<div className="reply-quote"><strong>{reply?.senderName||'Original message unavailable'}</strong><span>{reply?.body.slice(0,180)||'It may have been removed.'}</span></div>}
    {!message.outgoing && <strong className="group-sender">{message.senderName}</strong>}<p className="ui-message-body whitespace-pre-wrap">{message.body}</p>
    <div className="ui-message-meta group-message-meta"><time>{new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>{message.outgoing && <span className={message.status === 'FAILED' ? 'text-error' : 'ui-delivery-delivered'} data-tooltip={message.status === 'DELIVERED' ? 'Delivered to every group member; this does not mean everyone has read it' : 'Each device acknowledges delivery independently'}>{message.status === 'DELIVERED' ? <CheckCheck size={15} /> : message.status === 'FAILED' ? <AlertCircle size={15} /> : <Clock size={15} />}{delivered}/{statuses.length} delivered</span>}</div>
    {message.outgoing && message.status === 'FAILED' && <div className="group-message-failure"><span>{message.errorMessage || `Not delivered to ${statuses.length - delivered} member${statuses.length - delivered === 1 ? '' : 's'}`}</span><button onClick={retry}>Retry</button></div>}
  </div></div>;
}
