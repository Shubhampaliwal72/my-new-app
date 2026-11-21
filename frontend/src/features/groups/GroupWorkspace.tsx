import ConversationTools from '../messaging/ConversationTools';
import { groupSecurityAction } from '../security/api';
import MessageActions from '../messaging/MessageActions';
import {deleteLocalGroupMessage,messageText} from '../messaging/localMessages';
import {useNotify} from '../../components/ui/Notifications';
import {errorMessage} from '../../types/guards';
import MediaGallery from '../messaging/MediaGallery';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, Bell, BellOff, CheckCheck, Clock, UsersRound,Settings2 } from 'lucide-react';
import ScheduledMessages from '../messaging/ScheduledMessages';
import ComposerInput from '../messaging/ComposerInput';
import FileDropZone from '../messaging/FileDropZone';
import {useFileSharing} from '../messaging/useFileSharing';
import AttachmentCard from '../messaging/AttachmentCard';
import ReplyQuote from '../messaging/ReplyQuote';
import SharedEditStatus from '../messaging/SharedEditStatus';
import {sharedText} from '../messaging/sharedEdits';
import {useGroupMessageWindow} from './useGroupMessageWindow';
import type { Group, GroupMessage } from './types';
import {groupState,groupStateLabel} from './types';
import ReactionStrip from '../messaging/ReactionStrip';
import SharedPinControl from '../messaging/SharedPinControl';
import PinnedMessagesPanel from '../messaging/PinnedMessagesPanel';

export default function GroupWorkspace({ group, messages:history, send, members, focusedMessageId, focusNonce, isLight, reload, onSearch, mutedConversationIds = [], toggleConversationMute = async () => {} }: { onSearch:()=>void;isLight:boolean;reload:()=>void;focusedMessageId?:string;focusNonce?:number; group: Group; messages: GroupMessage[]; send: (body: string, original?: GroupMessage, replyToMessageId?:string,kind?:'announcement') => Promise<void>; members: () => void; mutedConversationIds?:string[]; toggleConversationMute?:(id:string)=>Promise<void> }) {
  const messages=useMemo(()=>history.filter(message=>message.groupId===group.id&&!message.deletedAt),[history,group.id]),notify=useNotify();
  const originals=useMemo(()=>new Map(messages.map(message=>[message.id,message])),[messages]);
  const navigation=useGroupMessageWindow(messages,focusedMessageId,focusNonce);
  const files=useFileSharing({selectedPeerId:'group:'+group.id,onQueued:reload});
  const [reply,setReply]=useState<GroupMessage|null>(null),[scheduleOpen,setScheduleOpen]=useState(false),[galleryOpen,setGalleryOpen]=useState(false),[announcement,setAnnouncement]=useState(false);
  const [draft, setDraft] = useState('');
	const state=groupState(group),inactive=state==='closed'||state==='left'||state==='removed'||state==='expired';
	const secured=group.securityVersion===1&&!group.pendingApproval&&!inactive;
	const secureAction=(action:'secure'|'accept')=>{void groupSecurityAction(group.id,action).then(reload).catch(failure=>notify(errorMessage(failure,'Group security could not be updated.')))};
  const input = useRef<HTMLTextAreaElement>(null);
  const returnToLatest=()=>{navigation.latest();(input.current||navigation.stream.current)?.focus({preventScroll:true})};
  const submit = (event: FormEvent | { preventDefault: () => void }) => { event.preventDefault(); if (!draft.trim() || draft.length > (announcement?2000:20000)) return; const body = draft,replyId=reply?.id,isAnnouncement=announcement; setReply(null);setDraft(''); input.current?.focus(); void send(body,undefined,replyId,isAnnouncement?'announcement':undefined); };
  return <main className="conversation-workspace group-workspace"><FileDropZone conversationId={'group:'+group.id} disabled={!secured} send={files.handleSendFile} cancel={files.cancelFileUpload} uploading={!!files.fileUploadName}>
    <header className="conversation-header"><div className="group-heading"><span className="ui-avatar conversation-avatar" aria-hidden="true"><UsersRound size={21} /></span><div><strong>{group.name}</strong><button className="group-members-link" onClick={members} aria-label="View group members" data-tooltip="Group members and settings">{groupStateLabel(group)||`${group.members.length} members`}</button></div></div><ConversationTools group disabled={!secured} sharedDeleteTarget={'group:'+group.id} search={onSearch} schedule={()=>setScheduleOpen(true)} gallery={()=>setGalleryOpen(true)}><button type="button" className="ui-icon-button" aria-label={mutedConversationIds.includes('group:'+group.id)?'Unmute group notifications':'Mute group notifications'} aria-pressed={mutedConversationIds.includes('group:'+group.id)} data-tooltip={mutedConversationIds.includes('group:'+group.id)?'Unmute notifications':'Mute notifications'} data-tooltip-side="bottom" onClick={()=>void toggleConversationMute('group:'+group.id).catch(()=>notify('Notification preference could not be saved.'))}>{mutedConversationIds.includes('group:'+group.id)?<BellOff size={18}/>:<Bell size={18}/>}</button><button className="ui-icon-button" onClick={members} aria-label="Group settings" data-tooltip="Group settings" data-tooltip-side="bottom"><Settings2 size={19}/></button></ConversationTools></header>
    {!secured&&<div className="group-security-notice"><span>{state==='expired'?'This invitation expired. Ask the group owner to resend it; your history remains available.':inactive?`${groupStateLabel(group)}. Your existing history is kept; new messages are disabled.`:group.pendingApproval?'Review the members before accepting. Each remote member also needs an explicitly paired device connection.':'Your history is kept. The creator can enable encrypted messaging for this older group.'}</span><div className="ui-actions">{inactive?<button className="ui-button" onClick={members}>Group settings</button>:group.pendingApproval?<button className="ui-button ui-primary" onClick={()=>secureAction('accept')}>Accept group</button>:group.ownerId===group.selfId&&<button className="ui-button ui-primary" onClick={()=>secureAction('secure')}>Enable group messaging</button>}</div></div>}
    <div ref={navigation.stream} tabIndex={-1} className="message-list group-message-list">
      {navigation.focusedId&&<button type="button" className="ui-button" onClick={returnToLatest}>Return to latest messages</button>}
      {navigation.hasOlder&&<button type="button" className="ui-button group-load-older" onClick={navigation.earlier}>Load earlier messages</button>}
      <PinnedMessagesPanel messages={messages.filter(message=>!message.deletedAt&&!message.sharedDelete?.terminal).map(message=>({id:message.id,text:message.fileAttachment?.name||messageText(message),sharedPin:message.sharedPin}))} onJump={navigation.jump}/>
      {!messages.length && <div className="ui-empty"><strong>Your group is ready</strong><p>Send the first message to everyone in {group.name}.</p></div>}
      {navigation.displayed.map(message => <GroupBubble key={message.id} message={message} highlighted={navigation.focusedId===message.id} target={'group:'+group.id} remove={()=>{void deleteLocalGroupMessage('group:'+group.id,message.id).catch(failure=>notify(errorMessage(failure,'The local copy could not be removed.')))}} reply={originals.get(message.replyToMessageId||'')} onJump={navigation.jump} onReply={()=>{setReply(message);input.current?.focus()}} retry={() => void send(message.body, message)} />)}
    </div>
    <footer className="conversation-composer">{secured?<>{group.ownerId===group.selfId&&<div className="group-compose-mode"><button type="button" className={announcement?'is-selected':''} aria-pressed={announcement} onClick={()=>{setAnnouncement(value=>!value);setReply(null)}}>Announcement</button><span>{announcement?'Owner-only · sent to accepted group members · 2,000 characters max':'Send a normal group message'}</span></div>}<ComposerInput isLight={isLight} value={draft} change={setDraft} submit={submit} inputRef={input} label={announcement?'Group announcement':'Group message'} sendLabel={announcement?'Send announcement':'Send group message'} maxLength={announcement?2000:20000} reply={reply?{name:reply.senderName,body:reply.fileAttachment?.name||messageText(reply)}:undefined} cancelReply={()=>setReply(null)}/>{announcement&&<p className="ui-muted group-announcement-note">Announcements are delivered over the group’s authenticated connection and show delivery separately for each member.</p>}</>:<p className="ui-muted">{inactive?'This conversation is read-only. Open Group settings to delete your local copy.':'Accept the invitation to join this group, or ask its owner to enable messaging.'}</p>}</footer>
    {galleryOpen&&<MediaGallery messages={messages.map(message=>({...message,from:message.senderName,to:message.groupId,type:message.fileAttachment?'FILE':'text'}))} close={()=>setGalleryOpen(false)}/>}
    {scheduleOpen&&<ScheduledMessages target={'group:'+group.id} initialBody={draft} onScheduled={body=>{if(draft===body)setDraft('')}} close={()=>setScheduleOpen(false)}/>}
  </FileDropZone></main>;
}
function GroupBubble({ message, retry,reply,onReply,onJump,highlighted,target,remove }: { message: GroupMessage; retry: () => void;reply?:GroupMessage;onReply:()=>void;onJump:(id:string)=>void;highlighted:boolean;target:string;remove:()=>void }) {
  if(message.sharedDelete?.terminal)return <div className={'group-bubble-row '+(message.outgoing?'is-outgoing':'')} data-search-match={highlighted||undefined} data-group-message={message.id}><div className="shared-delete-placeholder">{message.outgoing?'You deleted this message':'Message removed by its author'}<time>{new Date(message.timestamp).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</time></div></div>;
  const statuses = Object.values(message.deliveries), delivered = statuses.filter(status => status === 'DELIVERED' || status === 'READ').length;
  return <div className={'group-bubble-row ' + (message.outgoing ? 'is-outgoing' : '')} tabIndex={-1} data-search-match={highlighted||undefined} data-group-message={message.id}><div className={(message.outgoing ? 'glass-bubble-outgoing group-bubble' : 'glass-bubble-incoming group-bubble')+(message.kind==='announcement'?' group-announcement-bubble':'')}>
<div className="message-top-actions"><MessageActions body={messageText(message)} reply={onReply} remove={remove} local={{target,message}}/></div>
{message.kind==='announcement'&&<strong className="group-announcement-label">GROUP ANNOUNCEMENT</strong>}{message.replyToMessageId&&<ReplyQuote original={reply?{name:reply.senderName,preview:reply.sharedDelete?.terminal?'Message removed':reply.fileAttachment?.name||messageText(reply).slice(0,180)}:undefined} onJump={!reply?.sharedDelete?.terminal?()=>onJump(message.replyToMessageId!):undefined}/>}
    {!message.outgoing && <strong className="group-sender">{message.senderName}</strong>}<>{message.fileAttachment?<AttachmentCard file={message.fileAttachment}/>:<p className="ui-message-body whitespace-pre-wrap">{messageText(message)}</p>}</>
    <SharedEditStatus edit={message.sharedEdit}/>
    {message.localEdit&&message.localEdit.body!==sharedText(message)&&<span className="local-edit-label" data-tooltip="Only your local copy was edited. Other members see shared author text.">Edited for me</span>}
    <div className="ui-message-meta group-message-meta"><time>{new Date(message.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>{message.outgoing && <span className={message.status === 'FAILED' ? 'text-error' : 'ui-delivery-delivered'} data-tooltip={message.status === 'DELIVERED' ? 'Delivered to every group member; this does not mean everyone has read it' : 'Each device acknowledges delivery independently'}>{message.status === 'DELIVERED' ? <CheckCheck size={15} /> : message.status === 'FAILED' ? <AlertCircle size={15} /> : <Clock size={15} />}{delivered}/{statuses.length} delivered</span>}</div>
    <ReactionStrip target={target} messageId={message.id} reactions={message.reactions} eligible={message.reactionEligible}/>
    <SharedPinControl target={target} messageId={message.id} pin={message.sharedPin} eligible={message.pinEligible}/>
    {message.outgoing && message.status === 'FAILED' && <div className="group-message-failure"><span>{message.errorMessage || `Not delivered to ${statuses.length - delivered} member${statuses.length - delivered === 1 ? '' : 's'}`}</span><button onClick={retry}>Retry</button></div>}
  </div></div>;
}
