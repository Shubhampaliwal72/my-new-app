import ConversationTools from './ConversationTools';
import { Star, Trash2, ShieldCheck } from "lucide-react";
import { openDeviceSecurity } from '../security/api';
import Presence from '../../components/ui/Presence';
import { getInitials } from '../../components/IdentityCard';
import type { usePreferences } from '../settings/usePreferences';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import type { useMessagingEvents } from './useMessagingEvents';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'toggleFavorite' | 'favoritePeerIds'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeer'>
  & Pick<ReturnType<typeof useMessagingEvents>, 'typingPeers' | 'isLocallyTypingRef'>
  & Pick<ReturnType<typeof useMessageActions>, 'setIsClearChatModalOpen'> & {onSearch:()=>void;onSchedule:()=>void;onGallery:()=>void};

export default function ConversationHeader({ selectedPeer, typingPeers, isLocallyTypingRef, setIsClearChatModalOpen, toggleFavorite, favoritePeerIds, onSearch,onSchedule,onGallery }: Props) {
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
        <div className="conversation-title">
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

    <ConversationTools search={onSearch} schedule={onSchedule} gallery={onGallery} disabled={selectedPeer.id==='self-station'}>
      {selectedPeer.id!=='self-station'&&<button type="button" className="ui-icon-button" aria-label="Device connection details" data-tooltip="Device connection details" data-tooltip-side="bottom" onClick={()=>openDeviceSecurity(selectedPeer.id)}><ShieldCheck size={18}/></button>}
      <button
        type="button"
        onClick={() => setIsClearChatModalOpen(true)}
        aria-label="Clear conversation"
        data-tooltip="Clear all messages in this conversation"
        className="ui-icon-button conversation-clear"
      >
        <Trash2 size={18} />
      </button>

      <button
        type="button"
        onClick={() => toggleFavorite(selectedPeer.id)}
        aria-label={favoritePeerIds.includes(selectedPeer.id) ? 'Remove favorite' : 'Add favorite'}
        data-tooltip={favoritePeerIds.includes(selectedPeer.id) ? 'Remove favorite' : 'Add favorite'}
        aria-pressed={favoritePeerIds.includes(selectedPeer.id)}
        className="ui-icon-button"
      >
        <Star
          className={`w-4 h-4 ${favoritePeerIds.includes(selectedPeer.id)
            ? 'fill-current text-warning'
            : 'text-muted'
            }`}
        />
      </button>


    </ConversationTools>
  </header>);
}
