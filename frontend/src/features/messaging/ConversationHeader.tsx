import { Star, Trash2 } from "lucide-react";
import Presence from '../../components/ui/Presence';
import { getInitials } from '../../components/IdentityCard';
import type { usePreferences } from '../settings/usePreferences';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import type { useMessagingEvents } from './useMessagingEvents';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'toggleFavorite' | 'favoritePeerIds'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeer'>
  & Pick<ReturnType<typeof useMessagingEvents>, 'typingPeers' | 'isLocallyTypingRef'>
  & Pick<ReturnType<typeof useMessageActions>, 'setIsClearChatModalOpen'>;

export default function ConversationHeader({ selectedPeer, typingPeers, isLocallyTypingRef, setIsClearChatModalOpen, toggleFavorite, favoritePeerIds, }: Props) {
  if (!selectedPeer) return null;
  return (<header
    className="conversation-header"
  >
    <div key={selectedPeer.id} className="conversation-identity flex items-center gap-3">
      <div>
        <div className="ui-avatar conversation-avatar" aria-hidden="true">
          {getInitials(selectedPeer.displayName)}
        </div>
      </div>
      <div>
        <div className={`text-sm font-bold font-sans tracking-tight flex items-center gap-1.5 ${'text-fg'}`}>
          <span>{selectedPeer.id === 'self-station' ? `${selectedPeer.displayName} (You)` : selectedPeer.displayName}</span>
        </div>
        {selectedPeer && (typingPeers.has(selectedPeer.id) || typingPeers.has(selectedPeer.displayName) || typingPeers.has(selectedPeer.ipAddress) || (selectedPeer.id === 'self-station' && isLocallyTypingRef.current)) ? (
          <div className="conversation-typing">
            <span className="typing-dots" aria-hidden="true">
              <i /><i /><i />
            </span>
            <span>typing...</span>
          </div>
        ) : (
          <Presence online={selectedPeer.status === 'ONLINE' || selectedPeer.id === 'self-station'} self={selectedPeer.id === 'self-station'} />
        )}
      </div>
    </div>

    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setIsClearChatModalOpen(true)}
        aria-label="Clear conversation"
        data-tooltip="Clear all messages in this conversation"
        className="ui-button conversation-clear"
      >
        <Trash2 className="w-3.5 h-3.5 text-error" />
        <span className="hidden sm:inline">Clear Chat</span>
      </button>

      <button
        type="button"
        onClick={() => toggleFavorite(selectedPeer.id)}
        aria-label={favoritePeerIds.includes(selectedPeer.id) ? 'Remove favorite' : 'Add favorite'}
        aria-pressed={favoritePeerIds.includes(selectedPeer.id)}
        className="ui-icon-button"
      >
        <Star
          className={`w-4 h-4 ${favoritePeerIds.includes(selectedPeer.id)
            ? 'fill-amber-400 text-warning'
            : 'text-muted'
            }`}
        />
      </button>


    </div>
  </header>);
}
