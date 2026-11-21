import ConversationTools from './ConversationTools';
import ConversationSecurity from '../security/ConversationSecurity';
import { Bell, BellOff, Star, Tag, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from 'react';
import { useNotify } from '../../components/ui/Notifications';
import Presence from '../../components/ui/Presence';
import { getInitials } from '../../components/IdentityCard';
import type { usePreferences } from '../settings/usePreferences';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import type { useMessagingEvents } from './useMessagingEvents';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'toggleFavorite' | 'favoritePeerIds' | 'mutedConversationIds' | 'toggleConversationMute' | 'contactLabels' | 'setContactLabel'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeer'>
  & Pick<ReturnType<typeof useMessagingEvents>, 'typingPeers' | 'isLocallyTypingRef'>
  & Pick<ReturnType<typeof useMessageActions>, 'setIsClearChatModalOpen'> & {onSearch:()=>void;onSchedule:()=>void;onGallery:()=>void};

export default function ConversationHeader({ selectedPeer, typingPeers, isLocallyTypingRef, setIsClearChatModalOpen, toggleFavorite, favoritePeerIds, mutedConversationIds, toggleConversationMute, contactLabels, setContactLabel, onSearch,onSchedule,onGallery }: Props) {
  const notify = useNotify();
  if (!selectedPeer) return null;
  const localLabel = contactLabels[selectedPeer.id] || '';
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
          <ConversationSecurity target={selectedPeer.id}/>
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

    <ConversationTools search={onSearch} schedule={onSchedule} gallery={onGallery} disabled={selectedPeer.id==='self-station'} sharedDeleteTarget={selectedPeer.id==='self-station'?undefined:selectedPeer.id}>
      {selectedPeer.id !== 'self-station' && <ContactLabelEditor peerId={selectedPeer.id} label={localLabel} save={setContactLabel}/>}
      {selectedPeer.id !== 'self-station' && <button
        type="button"
        onClick={() => void toggleConversationMute(selectedPeer.id).catch(() => notify('Notification preference could not be saved.'))}
        aria-label={mutedConversationIds.includes(selectedPeer.id) ? 'Unmute notifications for this conversation' : 'Mute notifications for this conversation'}
        aria-pressed={mutedConversationIds.includes(selectedPeer.id)}
        data-tooltip={mutedConversationIds.includes(selectedPeer.id) ? 'Unmute notifications' : 'Mute notifications'}
        data-tooltip-side="bottom"
        className="ui-icon-button"
      >{mutedConversationIds.includes(selectedPeer.id) ? <BellOff size={18}/> : <Bell size={18}/>}</button>}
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

function ContactLabelEditor({ peerId, label, save }: { peerId: string; label: string; save: (peerId: string, label: string) => void }) {
  const [draft, setDraft] = useState(label);
  useEffect(() => setDraft(label), [peerId, label]);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    save(peerId, draft);
    const details = event.currentTarget.closest('details');
    if (details) details.open = false;
  };
  return <details className="contact-label-editor">
    <summary className="ui-icon-button" aria-label={label ? `Edit local label: ${label}` : 'Add a private contact label'} title="Private label on this device"><Tag size={17}/></summary>
    <form className="contact-label-popover" onSubmit={submit}>
      <label>Private contact label<input autoComplete="off" maxLength={32} value={draft} onChange={event => setDraft(event.target.value)} placeholder="e.g. Design team"/></label>
      <small>Only visible on this device.</small>
      <div><button className="ui-button ui-primary" type="submit">Save label</button>{label && <button className="ui-button" type="button" onClick={() => { setDraft(''); save(peerId, ''); }}>Clear</button>}</div>
    </form>
  </details>;
}
