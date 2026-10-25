import { AlertCircle, Check, CheckCheck, Clock, X } from "lucide-react";
import type { Message } from "../../types/messenger";
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import AttachmentCard from './AttachmentCard';

type Props = Pick<ReturnType<typeof useMessageActions>, 'handleCancelMessage' | 'handleRetryMessage' | 'handleDeleteMessage'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeerId'> & { msg: Message };

export default function MessageBubble({ handleCancelMessage, selectedPeerId, handleRetryMessage, handleDeleteMessage, msg }: Props) {
  if (msg.type && ['CLEAR_CHAT', 'TYPING', 'PING', 'PONG', 'READ_RECEIPT'].includes(msg.type.toUpperCase())) return null;
  return (<div
    key={msg.id}
    className={`flex flex-col ${msg.outgoing ? 'items-end' : 'items-start'}`}
  >
    <div
      className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-xs shadow-md break-words transition-all duration-[var(--duration-normal)] ${msg.outgoing
        ? 'glass-bubble-outgoing rounded-tr-xs'
        : 'glass-bubble-incoming rounded-tl-xs'
        }`}
    >
      {msg.fileAttachment?<AttachmentCard file={msg.fileAttachment}/>:<p className="ui-message-body whitespace-pre-wrap font-sans">{msg.body}</p>}

      {/* Timestamp & Delivery Status */}
      <div
        className="ui-message-meta flex items-center justify-end gap-1.5 mt-1.5 font-mono select-none"
      >
        <time>
          {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </time>
        {msg.outgoing && (
          msg.status === 'SENDING' ? (
            <span title="Sending…" className="ui-delivery-pending inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-warning animate-pulse shrink-0" />
              <button
                type="button"
                onClick={() => handleCancelMessage(selectedPeerId || msg.to || '', msg.id)}
                title="Cancel message"
                className="p-0.5 hover:bg-black/20 rounded text-white/80 hover:text-white transition-colors cursor-pointer ml-0.5"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ) : msg.status === 'SENT' ? (
            <span title="Sent" className="inline-flex items-center">
              <Check className="w-3.5 h-3.5 text-white/90 shrink-0" />
            </span>
          ) : msg.status === 'DELIVERED' ? (
            <span title="Delivered" aria-label="Delivered" className="ui-delivery-delivered inline-flex items-center">
              <CheckCheck className="w-3.5 h-3.5 text-white/90 shrink-0" />
            </span>
          ) : msg.status === 'READ' ? (
            <span title="Read" aria-label="Read" className="ui-delivery-read inline-flex items-center">
              <CheckCheck className="w-3.5 h-3.5 shrink-0" />
            </span>
          ) : msg.status === 'FAILED' ? (
            <span title={msg.errorMessage || 'Failed to deliver'} className="inline-flex items-center">
              <AlertCircle className="w-3.5 h-3.5 text-error shrink-0" />
            </span>
          ) : (
            <CheckCheck className="w-3.5 h-3.5 text-white/90 inline-block shrink-0" />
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
