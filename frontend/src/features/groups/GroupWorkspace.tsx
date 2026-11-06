import ConversationTools from '../messaging/ConversationTools';
import { groupSecurityAction } from '../security/api';
import MessageActions from '../messaging/MessageActions';
import {deleteLocalGroupMessage,messageText} from '../messaging/localMessages';
import {useNotify} from '../../components/ui/Notifications';
import {errorMessage} from '../../types/guards';
import MediaGallery from '../messaging/MediaGallery';
import { useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCheck, Clock, UsersRound,Settings2 } from 'lucide-react';
import ScheduledMessages from '../messaging/ScheduledMessages';
import ComposerInput from '../messaging/ComposerInput';
import FileDropZone from '../messaging/FileDropZone';
import {useFileSharing} from '../messaging/useFileSharing';
import AttachmentCard from '../messaging/AttachmentCard';
import type { Group, GroupMessage } from './types';
import {groupState,groupStateLabel} from './types';

export default function GroupWorkspace({ group, messages:history, send, members, focusedMessageId, focusNonce, isLight, reload, onSearch }: { onSearch:()=>void;isLight:boolean;reload:()=>void;focusedMessageId?:string;focusNonce?:number; group: Group; messages: GroupMessage[]; send: (body: string, original?: GroupMessage, replyToMessageId?:string) => Promise<void>; members: () => void }) {
  const messages=useMemo(()=>history.filter(message=>!message.deletedAt),[history]),notify=useNotify();
  const files=useFileSharing({selectedPeerId:'group:'+group.id,onQueued:reload});
  const [dismissed,setDismissed]=useState(false);
  useLayoutEffect(()=>setDismissed(false),[focusedMessageId,focusNonce]);
  const focusIndex=!dismissed&&focusedMessageId?messages.findIndex(message=>message.id===focusedMessageId):-1;
  const [reply,setReply]=useState<GroupMessage|null>(null),[scheduleOpen,setScheduleOpen]=useState(false),[galleryOpen,setGalleryOpen]=useState(false);
  const [draft, setDraft] = useState('');
	const state=groupState(group),inactive=state==='closed'||state==='left'||state==='removed';
	const secured=group.securityVersion===1&&!group.pendingApproval&&!inactive;
	const secureAction=(action:'secure'|'accept')=>{void groupSecurityAction(group.id,action).then(reload).catch(failure=>notify(errorMessage(failure,'Group security could not be updated.')))};
  const [visible, setVisible] = useState(60);
  const displayed=focusIndex>=0?messages.slice(Math.max(0,focusIndex-25),focusIndex+26):messages.slice(-visible);
  const input = useRef<HTMLTextAreaElement>(null), stream = useRef<HTMLDivElement>(null);
  const lastCount = useRef(0);
  useLayoutEffect(() => {
    const el = stream.current;
    if (el && (lastCount.current === 0 || el.scrollHeight - el.clientHeight - el.scrollTop < 180 || messages.at(-1)?.outgoing && messages.length > lastCount.current)) el.scrollTop = el.scrollHeight;
    lastCount.current = messages.length;
  }, [messages]);
  const submit = (event: FormEvent | { preventDefault: () => void }) => { event.preventDefault(); if (!draft.trim() || draft.length > 20000) return; const body = draft,replyId=reply?.id; setReply(null);setDraft(''); input.current?.focus(); void send(body,undefined,replyId); };
  useLayoutEffect(()=>{if(focusIndex<0||!focusedMessageId)return;const element=stream.current?.querySelector<HTMLElement>('[data-group-message="'+CSS.escape(focusedMessageId)+'"]');if(element){element.dataset.searchMatch='true';element.scrollIntoView({block:'center'});element.focus()}},[focusIndex,focusedMessageId,messages]);
  return <main className="conversation-workspace group-workspace"><FileDropZone disabled={!secured} send={files.handleSendFile} cancel={files.cancelFileUpload} uploading={!!files.fileUploadName}>
    <header className="conversation-header"><div className="group-heading"><span className="ui-avatar conversation-avatar" aria-hidden="true"><UsersRound size={21} /></span><div><strong>{group.name}</strong><button className="group-members-link" onClick={members} aria-label="View group members" data-tooltip="Group members and settings">{groupStateLabel(group)||`${group.members.length} members`}</button></div></div><ConversationTools group disabled={!secured} search={onSearch} schedule={()=>setScheduleOpen(true)} gallery={()=>setGalleryOpen(true)}><button className="ui-icon-button" onClick={members} aria-label="Group settings" data-tooltip="Group settings" data-tooltip-side="bottom"><Settings2 size={19}/></button></ConversationTools></header>
    {!secured&&<div className="group-security-notice"><span>{inactive?`${groupStateLabel(group)}. Your existing history is kept; new messages are disabled.`:group.pendingApproval?'Review the members and accept this group invitation. Encrypted device connections are handled automatically.':'Your history is kept. The creator can enable encrypted messaging for this older group.'}</span><div className="ui-actions">{inactive?<button className="ui-button" onClick={members}>Group settings</button>:group.pendingApproval?<button className="ui-button ui-primary" onClick={()=>secureAction('accept')}>Accept group</button>:group.ownerId===group.selfId&&<button className="ui-button ui-primary" onClick={()=>secureAction('secure')}>Enable group messaging</button>}</div></div>}
    <div ref={stream} className="message-list group-message-list">
      {focusIndex>=0&&<button className="ui-button" onClick={()=>setDismissed(true)}>Return to latest messages</button>}
      {focusIndex<0&&messages.length > visible && <button className="ui-button group-load-older" onClick={() => { const el = stream.current, height = el?.scrollHeight || 0; setVisible(previous => previous + 60); requestAnimationFrame(() => { if (el) el.scrollTop += el.scrollHeight - height; }); }}>Load earlier messages</button>}
      {!messages.length && <div className="ui-empty"><strong>Your group is ready</strong><p>Send the first message to everyone in {group.name}.</p></div>}
      {displayed.map(message => <GroupBubble key={message.id} message={message} target={'group:'+group.id} remove={()=>{void deleteLocalGroupMessage('group:'+group.id,message.id).catch(failure=>notify(errorMessage(failure,'The local copy could not be removed.')))}} reply={messages.find(original=>original.id===message.replyToMessageId)} onReply={()=>{setReply(message);input.current?.focus()}} retry={() => void send(message.body, message)} />)}
    </div>
    <footer className="conversation-composer">{secured?<ComposerInput isLight={isLight} value={draft} change={setDraft} submit={submit} inputRef={input} label="Group message" sendLabel="Send group message" reply={reply?{name:reply.senderName,body:reply.fileAttachment?.name||messageText(reply)}:undefined} cancelReply={()=>setReply(null)}/>:<p className="ui-muted">{inactive?'This conversation is read-only. Open Group settings to delete your local copy.':'Accept the invitation to join this group, or ask its creator to enable messaging.'}</p>}</footer>
    {galleryOpen&&<MediaGallery messages={messages.map(message=>({...message,from:message.senderName,to:message.groupId,type:message.fileAttachment?'FILE':'text'}))} close={()=>setGalleryOpen(false)}/>}
    {scheduleOpen&&<ScheduledMessages target={'group:'+group.id} initialBody={draft} onScheduled={body=>{if(draft===body)setDraft('')}} close={()=>setScheduleOpen(false)}/>}
  </FileDropZone></main>;
}
function GroupBubble({ message, retry,reply,onReply,target,remove }: { message: GroupMessage; retry: () => void;reply?:GroupMessage;onReply:()=>void;target:string;remove:()=>void }) {
  const statuses = Object.values(message.deliveries), delivered = statuses.filter(status => status === 'DELIVERED' || status === 'READ').length;
  return <div className={'group-bubble-row ' + (message.outgoing ? 'is-outgoing' : '')} tabIndex={-1} data-group-message={message.id}><div className={message.outgoing ? 'glass-bubble-outgoing group-bubble' : 'glass-bubble-incoming group-bubble'}>
<div className="message-top-actions"><MessageActions body={messageText(message)} reply={onReply} remove={remove} local={{target,message}}/></div>
{message.replyToMessageId&&<div className="reply-quote"><strong>{reply?.senderName||'Original message unavailable'}</strong><span>{(reply?messageText(reply).slice(0,180):'')||'It may have been removed.'}</span></div>}
    {!message.outgoing && <strong className="group-sender">{message.senderName}</strong>}<>{message.fileAttachment?<AttachmentCard file={message.fileAttachment}/>:<p className="ui-message-body whitespace-pre-wrap">{messageText(message)}</p>}</>
    {message.localEdit&&message.localEdit.body!==message.body&&<span className="local-edit-label" data-tooltip="Only your local copy was edited. Other members see the original.">Edited for me</span>}
    <div className="ui-message-meta group-message-meta"><time>{new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>{message.outgoing && <span className={message.status === 'FAILED' ? 'text-error' : 'ui-delivery-delivered'} data-tooltip={message.status === 'DELIVERED' ? 'Delivered to every group member; this does not mean everyone has read it' : 'Each device acknowledges delivery independently'}>{message.status === 'DELIVERED' ? <CheckCheck size={15} /> : message.status === 'FAILED' ? <AlertCircle size={15} /> : <Clock size={15} />}{delivered}/{statuses.length} delivered</span>}</div>
    {message.outgoing && message.status === 'FAILED' && <div className="group-message-failure"><span>{message.errorMessage || `Not delivered to ${statuses.length - delivered} member${statuses.length - delivered === 1 ? '' : 's'}`}</span><button onClick={retry}>Retry</button></div>}
  </div></div>;
}
