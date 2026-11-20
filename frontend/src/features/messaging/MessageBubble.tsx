import MessageActions from './MessageActions';
import {messageText} from './localMessages';
import { AlertCircle, Check, CheckCheck, Clock, X } from "lucide-react";
import type { Message } from "../../types/messenger";
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import AttachmentCard from './AttachmentCard';
import {connectionIssue} from '../security/connectionIssue';
import {openDeviceSecurity} from '../security/api';
import ReplyQuote from './ReplyQuote';
import SharedEditStatus from './SharedEditStatus';
import {sharedText} from './sharedEdits';
import ReactionStrip from './ReactionStrip';
import SharedPinControl from './SharedPinControl';

type Props = Pick<ReturnType<typeof useMessageActions>, 'handleCancelMessage' | 'handleRetryMessage' | 'handleDeleteMessage'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeerId'> & { msg: Message; animate?: boolean;reply?:Message;onReply?:()=>void;onJump?:(id:string)=>void };

export default function MessageBubble({ handleCancelMessage, selectedPeerId, handleRetryMessage, handleDeleteMessage, msg, animate = false,reply,onReply,onJump }: Props) {
  if(msg.deletedAt)return null;
  if (msg.type && ['CLEAR_CHAT', 'TYPING', 'PING', 'PONG', 'READ_RECEIPT'].includes(msg.type.toUpperCase())) return null;
  if(msg.sharedDelete?.terminal)return <div className={`ui-message flex flex-col ${msg.outgoing?'items-end':'items-start'}`} data-message-id={msg.id} data-withdrawn="true"><div className="shared-delete-placeholder">{msg.outgoing?'You deleted this message':'Message removed by its author'}<time>{new Date(msg.timestamp).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</time></div></div>;
  const issue=connectionIssue(msg);
  return (<div
    key={msg.id}
    data-message-id={msg.id}
    tabIndex={-1}
    data-arrival={animate || undefined}
    className={`ui-message flex flex-col ${msg.outgoing ? 'items-end' : 'items-start'}`}
  >
    <div
      className={`ui-message-bubble break-words ${msg.outgoing
        ? 'glass-bubble-outgoing'
        : 'glass-bubble-incoming'
        }`}
    >
<div className="message-top-actions">{onReply&&<MessageActions body={messageText(msg)} reply={onReply} remove={()=>handleDeleteMessage(selectedPeerId||msg.to,msg.id)} local={{target:selectedPeerId||msg.to,message:msg}}/>}</div>
      {msg.replyToMessageId&&<ReplyQuote original={reply?{name:reply.outgoing?'You':reply.from,preview:reply.sharedDelete?.terminal?'Message removed':reply.fileAttachment?.name||messageText(reply).slice(0,180)}:undefined} onJump={onJump&&!reply?.sharedDelete?.terminal?()=>onJump(msg.replyToMessageId!):undefined}/>}
      {msg.fileAttachment?<AttachmentCard file={msg.fileAttachment}/>:<p className="ui-message-body whitespace-pre-wrap font-sans">{messageText(msg)}</p>}
      <SharedEditStatus edit={msg.sharedEdit}/>
      {msg.localEdit&&msg.localEdit.body!==sharedText(msg)&&<span className="local-edit-label" data-tooltip="Only your local copy was edited. Other people see shared author text.">Edited for me</span>}

      {/* Timestamp & Delivery Status */}
      <div
        className="ui-message-meta select-none"
      >
        <time>
          {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </time>
        {msg.outgoing && (
          msg.status === 'SENDING' ? (
            <span data-tooltip={msg.fileAttachment ? 'Sending file — retrying for up to 2 minutes' : 'Sending — retrying for up to 30 seconds'} aria-label="Sending" className="ui-delivery-pending inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <button
                type="button"
                onClick={() => handleCancelMessage(selectedPeerId || msg.to || '', msg.id)}
                aria-label="Cancel message"
                className="message-cancel"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ) : msg.status === 'SENT' ? (
            <span data-tooltip="Sent — awaiting delivery confirmation" aria-label="Sent" className="ui-delivery-delivered inline-flex items-center">
              <Check className="w-3.5 h-3.5 shrink-0" />
            </span>
          ) : msg.status === 'DELIVERED' ? (
            <span data-tooltip="Delivered to the other device" aria-label="Delivered" className="ui-delivery-delivered inline-flex items-center">
              <CheckCheck className="w-3.5 h-3.5 shrink-0" />
            </span>
          ) : msg.status === 'READ' ? (
            <span data-tooltip="Read by the recipient" aria-label="Read" className="ui-delivery-read inline-flex items-center">
              <CheckCheck className="w-3.5 h-3.5 shrink-0" />
            </span>
          ) : msg.status === 'FAILED' ? (
            <span data-tooltip={msg.errorMessage || 'Failed to deliver'} aria-label="Not delivered" className="inline-flex items-center">
              <AlertCircle className="w-3.5 h-3.5 text-error shrink-0" />
            </span>
          ) : (
            <span aria-label="Delivery unconfirmed" data-tooltip="Delivery has not been confirmed" className="ui-delivery-pending"><Clock className="w-3.5 h-3.5 shrink-0" /></span>
          )
        )}
      </div>
      <ReactionStrip target={selectedPeerId||msg.to} messageId={msg.id} reactions={msg.reactions} eligible={msg.reactionEligible}/>
      <SharedPinControl target={selectedPeerId||msg.to} messageId={msg.id} pin={msg.sharedPin} eligible={msg.pinEligible}/>
    </div>

    {/* Per-message failed row with Not delivered, Retry, and Delete */}
    {msg.outgoing && msg.status === 'FAILED' && (
      <div className="message-failure">
      {(issue||msg.errorMessage)&&<p>{issue?(issue==='changed'?'This device’s saved connection changed. Reconnect it, then retry.':'This device is blocked. Review Device privacy to resume messaging.'):msg.errorMessage}</p>}
      <div
        className={`flex items-center gap-1.5 mt-1 text-[11px] select-none font-sans ${'text-error'
          }`}
      >
        <span className="flex items-center gap-1 font-medium">
          <AlertCircle className="w-3 h-3 shrink-0" />
          Not delivered
        </span>
        <span className="opacity-40">·</span>
        {issue&&<><button type="button" className="message-reconnect" onClick={()=>openDeviceSecurity(selectedPeerId||msg.to,issue==='changed')}>{issue==='changed'?'Reconnect device':'Device privacy'}</button><span className="opacity-40">·</span></>}
        <button
          type="button"
          onClick={() => handleRetryMessage(selectedPeerId || msg.to || '', msg)}
          className={`underline font-semibold cursor-pointer transition-colors ${'text-error hover:text-error'
            }`}
        >
          Retry
        </button>
        <span className="opacity-40">·</span>
        <button
          type="button"
          onClick={() => handleDeleteMessage(selectedPeerId || msg.to || '', msg.id)}
          className={`underline font-semibold cursor-pointer transition-colors ${'text-error hover:text-error'
            }`}
        >
          Delete
        </button>
      </div>
      </div>
    )}
  </div>);
}
