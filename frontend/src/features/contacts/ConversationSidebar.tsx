import { Plus, RefreshCw, Search } from 'lucide-react';
import IdentityCard from '../../components/IdentityCard';
import {messageText} from '../messaging/localMessages';
import type { useConversations } from '../messaging/useConversations';
import type { useMessagingEvents } from '../messaging/useMessagingEvents';
import type { usePreferences } from '../settings/usePreferences';
import type { useContactFilter } from './useContactFilter';
import type { usePeers } from './usePeers';
type Props = Pick<ReturnType<typeof usePreferences>, 'setIsAddPeerOpen' | 'searchQuery' | 'setSearchQuery' | 'setChatFilter' | 'chatFilter' | 'favoritePeerIds' | 'contactLabels' | 'toggleFavorite' | 'setActiveTab'> & Pick<ReturnType<typeof usePeers>, 'onlineRemotePeersCount' | 'myDisplayName' | 'myProfile' | 'reconnectPeer'> & Pick<ReturnType<typeof useConversations>, 'selectedPeerId' | 'messages' | 'peerUnreadCounts' | 'setSelectedPeerId' | 'markLocalConversationAsRead'> & Pick<ReturnType<typeof useContactFilter>, 'filteredPeers' | 'favoriteCount' | 'filterCounts'> & Pick<ReturnType<typeof useMessagingEvents>, 'typingPeers'>;
export default function ConversationSidebar(props: Props) {
  const { setIsAddPeerOpen, searchQuery, setSearchQuery, setChatFilter, chatFilter, filteredPeers, selectedPeerId, messages, favoritePeerIds, contactLabels, peerUnreadCounts, toggleFavorite, typingPeers, reconnectPeer, setSelectedPeerId, setActiveTab, markLocalConversationAsRead, onlineRemotePeersCount, filterCounts } = props;
  return <aside className="ui-sidebar" aria-label="Conversations">
    <div className="ui-sidebar-heading">
      <div>
        <h1>Messages</h1>
        <p>{onlineRemotePeersCount} {onlineRemotePeersCount === 1 ? 'device' : 'devices'} online</p>
      </div>
      <button className="ui-icon-button" aria-label="Add device" data-tooltip-side="top" onClick={() => setIsAddPeerOpen(true)}>
        <Plus size={20} />
      </button>
    </div>
    <label className="ui-search">
      <Search size={17} />
      <input value={searchQuery} onChange={event => setSearchQuery(event.target.value)} placeholder="Search conversations" aria-label="Search conversations" />
    </label>
    <div className="ui-filters" role="group" aria-label="Conversation filters">{(['all', 'online', 'unread', 'favorites'] as const).map(filter => <button key={filter} data-active={chatFilter === filter} onClick={() => setChatFilter(filter)} aria-label={filter[0].toUpperCase()+filter.slice(1)+', '+filterCounts[filter]+' conversations'} aria-pressed={chatFilter === filter}>{filter === 'favorites' ? 'Favorites' : filter[0].toUpperCase() + filter.slice(1)}{<span className="ui-count ui-filter-count" aria-hidden="true">{filterCounts[filter]}</span>}
    </button>)}
    </div>
    <div className="ui-peer-list">{!filteredPeers.length && <div className="ui-empty-list">
      <strong>{searchQuery ? 'No conversations found' : 'No devices here yet'}
      </strong>
      <p>{searchQuery ? 'Try a different name or message.' : 'Devices on the same network appear automatically.'}
      </p>
      <button className="ui-button" onClick={() => setIsAddPeerOpen(true)}>Add a device</button>
    </div>}{filteredPeers.map(peer => {
      const list = messages[peer.id] || [];
      const last = list.filter(message=>!message.deletedAt).at(-1);
      return <IdentityCard key={peer.id} displayName={peer.id === 'self-station' ? (props.myDisplayName || props.myProfile.hostname) : peer.displayName} hostname={peer.hostname} status={peer.status} isSelf={peer.id === 'self-station'} isSelected={selectedPeerId === peer.id} isFavorite={favoritePeerIds.includes(peer.id)} localLabel={contactLabels[peer.id]} unreadCount={peerUnreadCounts[peer.id] || 0} lastMessageAt={last?.timestamp} onToggleFavorite={event => toggleFavorite(peer.id, event)} subtitle={typingPeers.has(peer.id) ? 'typing…' : last ? (last.outgoing ? 'You: ' : '') + messageText(last) : undefined} rightAction={peer.status === 'OFFLINE' ? <button className="ui-icon-button" data-tooltip="Try reconnecting to this device" aria-label={'Reconnect ' + peer.displayName} onClick={event => { event.stopPropagation(); void reconnectPeer(peer); }}>
        <RefreshCw size={14} />
      </button> : undefined} onClick={() => { setSelectedPeerId(peer.id); setActiveTab('chats'); markLocalConversationAsRead(peer.id); }} />;
    })}
    </div>
    <footer className="ui-sidebar-footer">
      <span className="ui-status-dot is-online" />On your local network</footer>
  </aside>;
}
