import { AlertCircle, Check, CheckCheck, Clock, MoreHorizontal, Reply, Copy, Trash2, X } from "lucide-react";
import type { Message } from "../../types/messenger";
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import AttachmentCard from './AttachmentCard';

type Props = Pick<ReturnType<typeof useMessageActions>, 'handleCancelMessage' | 'handleRetryMessage' | 'handleDeleteMessage'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeerId'> & { msg: Message; animate?: boolean;reply?:Message;onReply?:()=>void;onJump?:(id:string)=>void };

export default function MessageBubble({ handleCancelMessage, selectedPeerId, handleRetryMessage, handleDeleteMessage, msg, animate = false,reply,onReply,onJump }: Props) {
  if(msg.deletedAt)return null;
  if (msg.type && ['CLEAR_CHAT', 'TYPING', 'PING', 'PONG', 'READ_RECEIPT'].includes(msg.type.toUpperCase())) return null;
  return (<div
    key={msg.id}
    data-message-id={msg.id}
    tabIndex={-1}
    onContextMenu={event=>{const menu=event.currentTarget.querySelector('details');if(menu){event.preventDefault();menu.open=true;menu.querySelector('button')?.focus()}}}
    data-arrival={animate || undefined}
    className={`ui-message flex flex-col ${msg.outgoing ? 'items-end' : 'items-start'}`}
  >
    <div
      className={`ui-message-bubble break-words ${msg.outgoing
        ? 'glass-bubble-outgoing'
        : 'glass-bubble-incoming'
        }`}
    >
<div className="message-top-actions">{onReply&&<details className="message-action-menu"><summary aria-label="Message actions" data-tooltip="Message actions" data-tooltip-side="top"><MoreHorizontal size={16}/></summary><div><button type="button" onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');onReply()}}><Reply size={14}/>Reply</button><button type="button" onClick={event=>{event.currentTarget.closest('details')?.removeAttribute('open');void navigator.clipboard.writeText(msg.body).catch(()=>{})}}><Copy size={14}/>Copy text</button><button type="button" onClick={()=>handleDeleteMessage(selectedPeerId||msg.to,msg.id)}><Trash2 size={14}/>Delete for me</button></div></details>}</div>
      {msg.replyToMessageId&&<button type="button" className="reply-quote" disabled={!reply||!onJump} aria-label="Open original message" onClick={()=>onJump?.(msg.replyToMessageId!)}><strong>{reply?(reply.outgoing?'You':reply.from):'Original message unavailable'}</strong><span>{reply?.fileAttachment?.name||reply?.body.slice(0,180)||'It may have been removed from this device.'}</span></button>}
      {msg.fileAttachment?<AttachmentCard file={msg.fileAttachment}/>:<p className="ui-message-body whitespace-pre-wrap font-sans">{msg.body}</p>}

      {/* Timestamp & Delivery Status */}
      <div
        className="ui-message-meta flex items-center justify-end gap-1.5 mt-1.5 select-none"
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
    </div>

    {/* Per-message failed row with Not delivered, Retry, and Delete */}
    {msg.outgoing && msg.status === 'FAILED' && (
      <div
        className={`flex items-center gap-1.5 mt-1 text-[11px] select-none font-sans ${'text-error'
          }`}
      >
        <span className="flex items-center gap-1 font-medium">
          <AlertCircle className="w-3 h-3 shrink-0" />
          Not delivered
        </span>
        <span className="opacity-40">·</span>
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
    )}
  </div>);
}
