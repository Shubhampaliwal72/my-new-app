import { AlertCircle, Check, CheckCheck, Clock, X } from "lucide-react";
import type { Message } from "../../types/messenger";
import type { usePreferences } from '../settings/usePreferences';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight'>
  & Pick<ReturnType<typeof useMessageActions>, 'handleCancelMessage' | 'handleRetryMessage' | 'handleDeleteMessage'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeerId'> & { msg: Message };

export default function MessageBubble({ isLight, handleCancelMessage, selectedPeerId, handleRetryMessage, handleDeleteMessage, msg }: Props) {
  if (msg.type && ['CLEAR_CHAT','TYPING','PING','PONG','READ_RECEIPT'].includes(msg.type.toUpperCase())) return null;
  return (<div
    key={msg.id}
    className={`flex flex-col ${msg.outgoing ? 'items-end' : 'items-start'}`}
  >
    <div
      className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-xs shadow-md break-words transition-all duration-200 ${msg.outgoing
        ? 'glass-bubble-outgoing rounded-tr-xs'
        : isLight
          ? 'glass-bubble-incoming-light rounded-tl-xs text-slate-800'
          : 'glass-bubble-incoming-dark rounded-tl-xs text-slate-100'
        }`}
    >
      <p className="ui-message-body whitespace-pre-wrap font-sans">{msg.body}</p>

      {/* Timestamp & Delivery Status */}
      <div
        className={`ui-message-meta flex items-center justify-end gap-1.5 mt-1.5 text-[10px] font-mono select-none ${msg.outgoing
          ? ''
          : isLight
            ? 'text-slate-400'
            : 'text-slate-400'
          }`}
      >
        <span>
          {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </span>
        {msg.outgoing && (
          msg.status === 'SENDING' ? (
            <span title="Sending…" className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-amber-200 animate-pulse shrink-0" />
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
            <span title="Delivered" className="inline-flex items-center">
              <CheckCheck className="w-3.5 h-3.5 text-white/90 shrink-0" />
            </span>
          ) : msg.status === 'READ' ? (
            <span title="Read" className="inline-flex items-center">
              <CheckCheck className="w-3.5 h-3.5 shrink-0" />
            </span>
          ) : msg.status === 'FAILED' ? (
            <span title={msg.errorMessage || 'Failed to deliver'} className="inline-flex items-center">
              <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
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
        className={`flex items-center gap-1.5 mt-1 text-[11px] select-none font-sans ${isLight ? 'text-rose-600' : 'text-rose-400'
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
          className={`underline font-semibold cursor-pointer transition-colors ${isLight ? 'text-rose-700 hover:text-rose-900' : 'text-rose-300 hover:text-rose-100'
            }`}
        >
          Retry
        </button>
        <span className="opacity-40">·</span>
        <button
          type="button"
          onClick={() => handleDeleteMessage(selectedPeerId || msg.to || '', msg.id)}
          className={`underline font-semibold cursor-pointer transition-colors ${isLight ? 'text-rose-700 hover:text-rose-900' : 'text-rose-300 hover:text-rose-100'
            }`}
        >
          Delete
        </button>
      </div>
    )}
  </div>);
}
