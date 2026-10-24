import type { useProcessMetrics } from '../diagnostics/useProcessMetrics';
import type { usePreferences } from '../settings/usePreferences';
import MessageBubble from './MessageBubble';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import type { useMessageWindow } from './useMessageWindow';

type Props = Pick<ReturnType<typeof useMessageWindow>, 'chatScrollRef' | 'hasOlderMessages' | 'setVisibleMessageCount' | 'totalMessagesCount' | 'visibleMessageCount' | 'dayGroups'>
  & Pick<ReturnType<typeof useProcessMetrics>, 'isWindowHidden'>
  & Pick<ReturnType<typeof usePreferences>, 'isLight'>
  & Pick<ReturnType<typeof useMessageActions>, 'handleCancelMessage' | 'handleRetryMessage' | 'handleDeleteMessage'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeerId'>;

export default function MessageList({
  chatScrollRef,
  hasOlderMessages,
  setVisibleMessageCount,
  totalMessagesCount,
  isWindowHidden,
  isLight,
  visibleMessageCount,
  dayGroups,
  handleCancelMessage,
  selectedPeerId,
  handleRetryMessage,
  handleDeleteMessage
}: Props) {
  return (<div
    ref={chatScrollRef}
    onScroll={(e) => {
      if (e.currentTarget.scrollTop < 80 && hasOlderMessages) {
        const el = e.currentTarget;
        const prevScrollHeight = el.scrollHeight;
        setVisibleMessageCount((prev) => Math.min(prev + 50, totalMessagesCount));
        requestAnimationFrame(() => {
          if (el) {
            el.scrollTop = el.scrollHeight - prevScrollHeight + el.scrollTop;
          }
        });
      }
    }}
    className={`flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 ${isWindowHidden ? 'backdrop-blur-none' : 'backdrop-blur-xs'
      } ${isLight ? 'bg-slate-50/40' : 'bg-slate-950/30'
      }`}
    style={{
      backgroundImage: !isLight
        ? 'radial-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px)'
        : 'radial-gradient(rgba(0, 0, 0, 0.04) 1px, transparent 1px)',
      backgroundSize: '24px 24px',
    }}
  >
    {/* Virtualization: Load earlier messages when chat history is large */}
    {hasOlderMessages && (
      <div className="flex items-center justify-center pt-1 pb-1">
        <button
          type="button"
          onClick={() => setVisibleMessageCount((prev) => Math.min(prev + 50, totalMessagesCount))}
          className="px-3 py-1 rounded-full text-[11px] font-sans font-medium bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 transition-all cursor-pointer shadow-xs active:scale-95 flex items-center gap-1.5"
        >
          <span>Load earlier messages ({totalMessagesCount - visibleMessageCount} older)</span>
        </button>
      </div>
    )}

    {dayGroups.map((group, gIdx) => (
      <div key={gIdx} className="space-y-4">
        {/* Glass Day Separator Badge */}
        <div className="flex items-center justify-center my-3">
          <div
            className={`px-3.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider backdrop-blur-md shadow-xs ${isLight
              ? 'bg-white/80 text-slate-600 border border-slate-200/90 shadow-sm'
              : 'bg-slate-900/70 text-slate-300 border border-white/10 shadow-sm'
              }`}
          >
            {group.label}
          </div>
        </div>

        {/* Messages in Group */}
        <div className="space-y-2.5">
          {group.msgs.map((msg) => {
            return (
              <MessageBubble
                key={msg.id}
                isLight={isLight}
                handleCancelMessage={handleCancelMessage}
                selectedPeerId={selectedPeerId}
                handleRetryMessage={handleRetryMessage}
                handleDeleteMessage={handleDeleteMessage}
                msg={msg}
              />
            );
          })}
        </div>
      </div>
    ))}
  </div>);
}
