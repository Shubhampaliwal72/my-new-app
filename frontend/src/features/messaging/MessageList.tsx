import type { usePreferences } from '../settings/usePreferences';
import { useLayoutEffect, useRef } from 'react';
import MessageBubble from './MessageBubble';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import type { useMessageWindow } from './useMessageWindow';

type Props = Pick<ReturnType<typeof useMessageWindow>, 'chatScrollRef' | 'hasOlderMessages' | 'setVisibleMessageCount' | 'totalMessagesCount' | 'visibleMessageCount' | 'dayGroups'>
  & { isWindowHidden: boolean }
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
  const previous = useRef<{ peer: string | null; ids: Set<string> } | null>(null);
  // Only new events in the currently open conversation animate. Opening a
  // conversation and paging through history never replay bubble entrances.
  const previousView = previous.current;
  const visibleIds = new Set(dayGroups.flatMap(group => group.msgs.map(msg => msg.id)));
  useLayoutEffect(() => {
    previous.current = { peer: selectedPeerId, ids: visibleIds };
  });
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
    className="message-list flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 bg-conversation"

  >
    {dayGroups.length === 0 && <div className="ui-empty"><strong>No messages yet</strong><p>Say hello to start this conversation.</p></div>}
    {/* Virtualization: Load earlier messages when chat history is large */}
    {hasOlderMessages && (
      <div className="flex items-center justify-center pt-1 pb-1">
        <button
          type="button"
          onClick={() => setVisibleMessageCount((prev) => Math.min(prev + 50, totalMessagesCount))}
          className="px-3 py-1 rounded-full text-[11px] font-sans font-medium bg-accent/10 hover:bg-slate-500/10 text-highlight border border-accent/30 transition-all cursor-pointer shadow-xs active:scale-95 flex items-center gap-1.5"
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
              : 'bg-slate-900/70 text-secondary border border-white/10 shadow-sm'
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
                handleCancelMessage={handleCancelMessage}
                selectedPeerId={selectedPeerId}
                handleRetryMessage={handleRetryMessage}
                handleDeleteMessage={handleDeleteMessage}
                msg={msg}
                animate={!isWindowHidden && previousView?.peer === selectedPeerId && !hasOlderMessages && !previousView.ids.has(msg.id) && msg.timestamp > Date.now() - 5000}
              />
            );
          })}
        </div>
      </div>
    ))}
  </div>);
}
