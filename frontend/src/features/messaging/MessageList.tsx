import type {ReactNode} from 'react';
import type {Message} from '../../types/messenger';
import type { usePreferences } from '../settings/usePreferences';
import { useLayoutEffect, useRef } from 'react';
import MessageBubble from './MessageBubble';
import PinnedMessagesPanel from './PinnedMessagesPanel';
import {messageText} from './localMessages';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import type { useMessageWindow } from './useMessageWindow';

type Props = Pick<ReturnType<typeof useMessageWindow>, 'chatScrollRef' | 'hasOlderMessages' | 'setVisibleMessageCount' | 'totalMessagesCount' | 'visibleMessageCount' | 'dayGroups'>
  & { isWindowHidden: boolean;historyNavigation?:ReactNode;conversationMessages:Message[];onReply:(message:Message)=>void;onJump:(id:string)=>void }
  & Pick<ReturnType<typeof usePreferences>, 'isLight'>
  & Pick<ReturnType<typeof useMessageActions>, 'handleCancelMessage' | 'handleRetryMessage' | 'handleDeleteMessage'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeerId'>;

export default function MessageList({
  conversationMessages,onReply,onJump,historyNavigation,
  chatScrollRef,
  hasOlderMessages,
  setVisibleMessageCount,
  totalMessagesCount,
  isWindowHidden,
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
    className="message-list flex-1 overflow-y-auto space-y-6 bg-conversation"

  >
    {historyNavigation&&<div className="message-history-navigation">{historyNavigation}</div>}
    <PinnedMessagesPanel messages={conversationMessages.filter(message=>!message.deletedAt&&!message.sharedDelete?.terminal).map(message=>({id:message.id,text:message.fileAttachment?.name||messageText(message),sharedPin:message.sharedPin}))} onJump={onJump}/>
    {dayGroups.length === 0 && <div className="ui-empty"><strong>No messages yet</strong><p>Say hello to start this conversation.</p></div>}
    {/* Virtualization: Load earlier messages when chat history is large */}
    {hasOlderMessages && (
      <div className="flex items-center justify-center pt-1 pb-1">
        <button
          type="button"
          onClick={() => setVisibleMessageCount((prev) => Math.min(prev + 50, totalMessagesCount))}
          className="ui-button message-load-older"
        >
          <span>Load earlier messages ({totalMessagesCount - visibleMessageCount} older)</span>
        </button>
      </div>
    )}

    {dayGroups.map((group, gIdx) => (
      <div key={gIdx} className="space-y-4">
        {/* Day separator */}
        <div className="flex items-center justify-center my-3">
          <div
            className="message-day-label"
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
                onReply={()=>onReply(msg)} onJump={onJump} reply={conversationMessages.find(message=>message.id===msg.replyToMessageId&&!message.deletedAt)}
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
