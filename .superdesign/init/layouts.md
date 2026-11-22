# Desktop shell and message workspace layouts

## frontend/src/app/App.tsx

~~~tsx
import { electronBridge } from '../integrations/electron/bridge';
import ErrorBoundary from './ErrorBoundary';
import MessengerPage from './MessengerPage';
import FirstRunGate from '../features/onboarding/FirstRunGate';
import Notifications from '../components/ui/Notifications';
import SecurityCenter from '../features/security/SecurityCenter';
import DeviceSecurityProvider from '../features/security/DeviceSecurityProvider';
export default function App() { return <Notifications><div onDragOver={event=>{if(Array.from(event.dataTransfer.types).includes('Files'))event.preventDefault()}} onDrop={event=>{if(Array.from(event.dataTransfer.types).includes('Files'))event.preventDefault()}} className="desktop-shell" data-window-controls={electronBridge.platform === 'win32' ? 'overlay' : undefined}><ErrorBoundary><FirstRunGate><DeviceSecurityProvider><MessengerPage /><SecurityCenter /></DeviceSecurityProvider></FirstRunGate></ErrorBoundary></div></Notifications> }

~~~

## frontend/src/app/MessengerPage.tsx

~~~tsx
import {useState} from 'react';
import MessageSearch from '../features/messaging/MessageSearch';
import Brand from '../components/Brand';
import Tooltips from '../components/ui/Tooltips';
import GroupsPanel from '../features/groups/GroupsPanel';
import { useGroups } from '../features/groups/useGroups';
import AppHeader from '../components/layout/AppHeader';
import NavigationRail from '../components/layout/NavigationRail';
import { CONFIG } from '../config/env';
import AddPeerDialog from '../features/contacts/AddPeerDialog';
import ConversationSidebar from '../features/contacts/ConversationSidebar';
import { useContactFilter } from '../features/contacts/useContactFilter';
import { useManualPeer } from '../features/contacts/useManualPeer';
import { usePeers } from '../features/contacts/usePeers';
import NetworkDiagnostics from '../features/diagnostics/NetworkDiagnostics';
import PeerDiagnosticDialog from '../features/diagnostics/PeerDiagnosticDialog';
import { useBackendDiagnostics } from '../features/diagnostics/useBackendDiagnostics';
import { usePeerProbe } from '../features/diagnostics/usePeerProbe';
import ClearChatDialog from '../features/messaging/ClearChatDialog';
import ConversationWorkspace from '../features/messaging/ConversationWorkspace';
import { useConversations } from '../features/messaging/useConversations';
import { useMessageActions } from '../features/messaging/useMessageActions';
import {useFileSharing} from '../features/messaging/useFileSharing';
import { useMessageWindow } from '../features/messaging/useMessageWindow';
import { useMessagingEvents } from '../features/messaging/useMessagingEvents';
import ProfileDialog from '../features/settings/ProfileDialog';
import SettingsDialog from '../features/settings/SettingsDialog';
import { usePreferences } from '../features/settings/usePreferences';
import { useDesktopLifecycle } from '../integrations/electron/useDesktopLifecycle';
import { useDocumentHidden } from '../utils/useDocumentHidden';
export default function MessengerPage() {
  const [searchContext,setSearchContext]=useState<{id:string;title:string}|null>(null);
  const [groupSearch,setGroupSearch]=useState<{id:string;message:string;nonce:number}|null>(null);
  const preferences = usePreferences();
  const contacts = usePeers();
  const conversations = useConversations({...contacts,activeTab:preferences.activeTab});
  const events = useMessagingEvents({ ...contacts, ...conversations,activeTab:preferences.activeTab });
  const filters = useContactFilter({ ...preferences, ...contacts, ...conversations });
  const diagnostics = useBackendDiagnostics({ ...contacts, activeTab: preferences.activeTab });
  const probe = usePeerProbe(contacts);
  const actions = useMessageActions({ ...contacts, ...conversations, ...events });
  const files=useFileSharing(conversations);
  const manual = useManualPeer({ ...preferences, ...contacts, ...conversations });
  const windowState = useMessageWindow(conversations);
  const isWindowHidden = useDocumentHidden();
  const groups = useGroups(preferences.activeTab, preferences.setActiveTab);
  useDesktopLifecycle({ ...conversations, activeTab:preferences.activeTab, setActiveTab:preferences.setActiveTab, selectedGroupId:groups.selectedId, routeGroup:groups.routeGroup, trayMemoryReclaimDelay: preferences.trayMemoryReclaimDelay });

  return (
    <div className="ui-app">
      <Tooltips />
      <AppHeader {...preferences} {...contacts} />
      <div className="ui-workspace">
        <NavigationRail {...preferences} {...contacts} {...conversations} groupUnread={groups.unread} />
        {preferences.activeTab === 'groups' && <GroupsPanel onSearch={()=>{if(groups.selectedGroup)setSearchContext({id:groups.selectedGroup.id,title:groups.selectedGroup.name})}} isLight={preferences.isLight} mutedConversationIds={preferences.mutedConversationIds} toggleConversationMute={preferences.toggleConversationMute} model={groups} peers={contacts.peers} searchFocus={groupSearch} />}
        {preferences.activeTab === 'chats' && (
          <>
            <ConversationSidebar {...preferences} {...contacts} {...conversations} {...filters} {...events} />
            {conversations.selectedPeer ? (
              <ConversationWorkspace onSearch={()=>{if(conversations.selectedPeer)setSearchContext({id:conversations.selectedPeer.id,title:conversations.selectedPeer.displayName})}}
                {...preferences}
                {...contacts}
                {...conversations}
                {...events}
                {...windowState}
                {...actions}
                {...files}
                {...probe}
                isWindowHidden={isWindowHidden}
              />
            ) : (
              <main className="ui-welcome">
                <Brand variant="mark" />
                <h1>Your conversations live here.</h1>
                <p>Find devices on your local network to start messaging.</p>
                <button className="ui-button ui-primary" onClick={() => preferences.setIsAddPeerOpen(true)}>
                  Add a device
                </button>
                <small>{CONFIG.appName} Â· Directly on your network</small>
              </main>
            )}
          </>
        )}
        {preferences.activeTab === 'diagnostics' && (
          <NetworkDiagnostics {...preferences} {...contacts} {...diagnostics} />
        )}
      </div>
      {searchContext&&<MessageSearch key={searchContext.id} currentConversation={searchContext.id} conversationTitle={searchContext.title} close={()=>setSearchContext(null)} navigate={hit=>{if(hit.group){if(!groups.groups.some(group=>group.id===hit.conversationId))return false;setGroupSearch({id:hit.conversationId,message:hit.message.id,nonce:Date.now()});return groups.routeGroup('group:'+hit.conversationId)}if(!contacts.peers.some(peer=>peer.id===hit.conversationId))return false;conversations.setSelectedPeerId(hit.conversationId);preferences.setActiveTab('chats');windowState.focusMessage(hit.conversationId,hit.message.id);return true}}/>}
      {preferences.isSettingsOpen && <SettingsDialog {...preferences} {...contacts} {...diagnostics} />}
      {preferences.isAddPeerOpen && <AddPeerDialog {...preferences} {...manual} />}
      {preferences.isProfileOpen && <ProfileDialog {...preferences} {...contacts} />}
      {actions.isClearChatModalOpen && conversations.selectedPeer && (
        <ClearChatDialog {...conversations} {...actions} />
      )}
      {probe.diagnosePeerModal && <PeerDiagnosticDialog {...preferences} {...contacts} {...probe} />}
    </div>
  );
}

~~~

## frontend/src/components/layout/AppHeader.tsx

~~~tsx
import { MessageSquare, Moon, RefreshCw, Sun } from 'lucide-react';
import Brand from '../Brand';
import UpdateIndicator from '../../features/updates/UpdateIndicator';
import type { usePeers } from '../../features/contacts/usePeers';
import type { usePreferences } from '../../features/settings/usePreferences';
type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'setThemeMode'> & Pick<ReturnType<typeof usePeers>, 'handleRefreshDiscovery' | 'isRefreshing'>;
export default function AppHeader({ isLight, setThemeMode, handleRefreshDiscovery, isRefreshing }: Props) {
  return (
    <header className="ui-app-header">
      <div className="ui-brand">
        <Brand variant="mark" />
        <div className="ui-brand-copy">
          <strong className="ui-brand-name">Lymora</strong>
          <span className="ui-brand-tagline">LAN Messenger</span>
        </div>
      </div>
      <div className="ui-actions">
        <UpdateIndicator/>
        <button
          className="ui-button"
          onClick={handleRefreshDiscovery}
          disabled={isRefreshing}
          aria-label="Scan local network for devices"
        >
          {isRefreshing ? <RefreshCw size={16} className="animate-spin" /> : <MessageSquare size={16} />}
          {isRefreshing ? 'Finding devicesâ€¦' : 'Find devices'}
        </button>
        <button
          className="ui-icon-button"
          onClick={() => setThemeMode(isLight ? 'dark' : 'light')}
          data-tooltip={isLight ? 'Switch to dark mode' : 'Switch to light mode'}
          aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
        >
          {isLight ? <Moon size={18} /> : <Sun size={18} />}
        </button>
      </div>
    </header>
  );
}

~~~

## frontend/src/components/layout/NavigationRail.tsx

~~~tsx
import { MessageSquare, Settings, Wifi, UsersRound } from 'lucide-react';
import { getInitials } from '../IdentityCard';
import type { usePeers } from '../../features/contacts/usePeers';
import type { useConversations } from '../../features/messaging/useConversations';
import type { usePreferences } from '../../features/settings/usePreferences';
type Props = Pick<ReturnType<typeof usePreferences>, 'setActiveTab' | 'activeTab' | 'setIsSettingsOpen' | 'isSettingsOpen' | 'setIsProfileOpen' | 'isProfileOpen'> & Pick<ReturnType<typeof useConversations>, 'totalUnreadCount'> & Pick<ReturnType<typeof usePeers>, 'myDisplayName' | 'myProfile' | 'isActuallyConnected'> & { groupUnread?: number };
export default function NavigationRail({ setActiveTab, activeTab, totalUnreadCount, setIsSettingsOpen, isSettingsOpen, setIsProfileOpen, myDisplayName, myProfile, isProfileOpen, isActuallyConnected, groupUnread = 0 }: Props) {
  return (
    <nav className="ui-rail" aria-label="Main navigation">
      <div className="ui-rail-group">
        <button
          className="ui-nav-button"
          data-active={activeTab === 'chats'}
          onClick={() => setActiveTab('chats')}
          aria-label="Chats"
          aria-current={activeTab === 'chats' ? 'page' : undefined}
          data-tooltip="Chats"
        >
          <span className="ui-nav-icon"><MessageSquare size={20} /></span>
          <span className="ui-nav-label">Chats</span>
          {totalUnreadCount > 0 && <span className="ui-count">{totalUnreadCount}</span>}
        </button>
        <button className="ui-nav-button" data-active={activeTab === 'groups'} onClick={() => setActiveTab('groups')} aria-label="Groups" aria-current={activeTab === 'groups' ? 'page' : undefined} data-tooltip="Group conversations"><span className="ui-nav-icon"><UsersRound size={20} /></span><span className="ui-nav-label">Groups</span>{groupUnread > 0 && <span className="ui-count">{groupUnread}</span>}</button>
        <button
          className="ui-nav-button"
          data-active={activeTab === 'diagnostics'}
          onClick={() => setActiveTab('diagnostics')}
          aria-label="Network"
          aria-current={activeTab === 'diagnostics' ? 'page' : undefined}
          data-tooltip="Network and connection help"
        >
          <span className="ui-nav-icon"><Wifi size={20} /></span>
          <span className="ui-nav-label">Network</span>
        </button>
      </div>
      <div className="ui-rail-group">
        <button
          className="ui-nav-button"
          data-active={isSettingsOpen}
          onClick={() => setIsSettingsOpen(true)}
          aria-label="Settings"
          data-tooltip="Settings"
        >
          <span className="ui-nav-icon"><Settings size={20} /></span>
        </button>
        <button
          className="ui-nav-button ui-profile-button"
          data-active={isProfileOpen}
          onClick={() => setIsProfileOpen(true)}
          aria-label="Your profile"
          data-tooltip="Your profile"
          data-tooltip-side="top"
        >
          {getInitials(myDisplayName || myProfile.hostname || 'Me')}<span className={'ui-status-dot '+(isActuallyConnected?'is-online':'')} aria-hidden="true"/>
        </button>
      </div>
    </nav>
  );
}

~~~

## frontend/src/components/layout/layout.css

~~~css
.ui-workspace { display: flex; flex: 1; min-height: 0; min-width: 0; }
.ui-app-header { height: 54px; flex: none; padding: 0 20px 0 16px; display: flex; align-items: center; justify-content: space-between; gap: 16px; background: var(--header); border-bottom: 2px solid var(--header-border); }
.ui-brand, .ui-actions { display: flex; align-items: center; gap: 12px; }
.ui-brand { min-width: 0; }
.ui-brand .brand-mark { width: 32px; height: 32px; flex: none; }
.ui-brand-copy { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.ui-brand-name { font-size: 16px; line-height: 18px; font-weight: var(--font-weight-semibold); letter-spacing: -.4px; }
.ui-brand-tagline { color: var(--text-secondary); font-size: 10px; line-height: 12px; letter-spacing: .2px; white-space: nowrap; }
.ui-rail { width: 60px; flex: none; display: flex; flex-direction: column; justify-content: space-between; align-items: center; padding: 12px 4px; background: var(--rail); border-right: 1px solid var(--border); }
.ui-rail-group { display: flex; flex-direction: column; align-items: center; gap: 12px; }
.ui-nav-button { position: relative; width: 50px; min-height: 56px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; padding: 0; border: 0; border-radius: 12px; background: transparent; color: var(--text-secondary); }
.ui-nav-icon { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 12px; }
.ui-nav-label { font-size: 11px; line-height: 16px; }
.ui-nav-button:hover .ui-nav-icon { background: var(--surface-hover); color: var(--fg); }
.ui-nav-button[data-active='true'] { color: var(--fg); }
.ui-nav-button[data-active='true'] .ui-nav-icon { background: var(--selected); color: var(--accent-text); }
.ui-nav-button[data-active='true'] .ui-nav-label { font-weight: var(--font-weight-semibold); }
.ui-nav-button .ui-count { position: absolute; top: 0; right: 0; }
.ui-rail-group:last-child .ui-nav-button { min-height: 38px; }
.ui-profile-button { width: 38px; height: 38px; min-height: 38px; border: 1px solid var(--border); border-radius: 50%; background: var(--surface); color: var(--fg); font-size: 12px; font-weight: var(--font-weight-semibold); }
.ui-profile-button:hover, .ui-profile-button[data-active='true'] { background: var(--selected); color: var(--accent-text); }
.ui-welcome { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 16px; padding: 32px; background: var(--canvas); }
.ui-welcome h1 { max-width: 360px; }
.ui-welcome p { max-width: 310px; color: var(--text-secondary); line-height: 1.6; }
.ui-welcome small { margin-top: 12px; color: var(--text-muted); font-size: 12px; }
.ui-welcome > .ui-button { margin-top: 4px; }
@media (max-width: 960px) { .ui-app-header { padding-right: 16px; } .ui-welcome { padding: 24px; } }

.ui-welcome-icon { display: grid; place-items: center; width: 64px; height: 64px; border-radius: 16px; background: var(--selected); color: var(--accent-text); }

/* Caption controls are native: reserve their safe area at every window size/zoom. */
.desktop-shell { height: 100%; min-height: 0; }
.desktop-shell[data-window-controls='overlay'] .ui-app-header {
  -webkit-app-region: drag;
  padding-right: max(158px, calc(100% - env(titlebar-area-x, 0px) - env(titlebar-area-width, calc(100% - 138px)) + 16px));
  user-select: none;
}
.desktop-shell[data-window-controls='overlay'] .ui-app-header .ui-actions { -webkit-app-region: no-drag; }
.desktop-shell[data-window-controls='overlay'] .setup-screen { padding-top: 74px; }
.desktop-shell[data-window-controls='overlay'] .setup-screen::before {
  content: ''; position: fixed; top: 0; left: 0; z-index: 10;
  width: env(titlebar-area-width, calc(100% - 138px)); height: 54px;
  background: var(--header); -webkit-app-region: drag;
}

.ui-profile-button { position: relative; }
.ui-profile-button > .ui-status-dot { position: absolute; bottom: 0; right: 0; outline: 3px solid var(--sidebar-bg); }

~~~

## frontend/src/features/contacts/ConversationSidebar.tsx

~~~tsx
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
      return <IdentityCard key={peer.id} displayName={peer.id === 'self-station' ? (props.myDisplayName || props.myProfile.hostname) : peer.displayName} hostname={peer.hostname} status={peer.status} isSelf={peer.id === 'self-station'} isSelected={selectedPeerId === peer.id} isFavorite={favoritePeerIds.includes(peer.id)} localLabel={contactLabels[peer.id]} unreadCount={peerUnreadCounts[peer.id] || 0} lastMessageAt={last?.timestamp} onToggleFavorite={event => toggleFavorite(peer.id, event)} subtitle={typingPeers.has(peer.id) ? 'typingâ€¦' : last ? (last.outgoing ? 'You: ' : '') + messageText(last) : undefined} rightAction={peer.status === 'OFFLINE' ? <button className="ui-icon-button" data-tooltip="Try reconnecting to this device" aria-label={'Reconnect ' + peer.displayName} onClick={event => { event.stopPropagation(); void reconnectPeer(peer); }}>
        <RefreshCw size={14} />
      </button> : undefined} onClick={() => { setSelectedPeerId(peer.id); setActiveTab('chats'); markLocalConversationAsRead(peer.id); }} />;
    })}
    </div>
    <footer className="ui-sidebar-footer">
      <span className="ui-status-dot is-online" />On your local network</footer>
  </aside>;
}

~~~

## frontend/src/features/contacts/styles.css

~~~css
.ui-sidebar { width: 344px; flex: none; display: flex; flex-direction: column; min-height: 0; background: var(--sidebar-bg); border-right: 1px solid var(--border); }
.ui-sidebar-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 68px; padding: 14px 16px; }
.ui-sidebar-heading h1 { font-size: 20px; }
.ui-sidebar-heading p { font-size: 12px; color: var(--text-secondary); margin-top: 4px; }
.ui-search { height: 40px; flex: none; display: flex; align-items: center; gap: 8px; margin: 0 16px 12px; padding: 0 14px; border: 1px solid var(--border); border-radius: 999px; background: var(--inset); color: var(--text-secondary); }
.ui-search svg { flex: none; }
.ui-search:focus-within { outline: 2px solid var(--focus); outline-offset: 2px; }
.ui-search input { width: 100%; min-width: 0; border: 0; background: transparent; outline: none; color: var(--fg); font-size: 13px; }
.ui-search input::placeholder { color: var(--text-secondary); }
.ui-filters { display: flex; flex-wrap: nowrap; flex: none; min-width: 0; gap: 4px; margin: 0 12px 12px; padding: 3px; overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; scroll-padding-inline: 3px; scrollbar-width: none; }
.ui-filters::-webkit-scrollbar { display: none; }
.ui-filters button { flex: 1 0 auto; display: flex; align-items: center; justify-content: center; gap: 4px; padding: 7px 6px; border: 0; border-radius: 999px; background: transparent; color: var(--text-secondary); font-size: 12px; font-weight: var(--font-weight-medium); white-space: nowrap; }
.ui-filters button:hover { background: var(--surface-hover); }
.ui-filters button[data-active='true'] { color: var(--accent-text); background: var(--selected); }
.ui-peer-list { flex: 1; min-height: 0; overflow-y: auto; padding: 0 8px 12px; }
.ui-empty-list { padding: 24px 12px; text-align: center; }
.ui-empty-list strong { font-size: 14px; font-weight: var(--font-weight-semibold); }
.ui-empty-list p { color: var(--text-secondary); margin: 8px 0 16px; font-size: 13px; line-height: 1.6; }
.ui-sidebar-footer { flex: none; display: flex; align-items: center; gap: 8px; border-top: 1px solid var(--border); padding: 12px 16px; font-size: 12px; color: var(--text-secondary); }
@media (max-width: 1100px) { .ui-sidebar { width: 288px; } }
@media (max-width: 800px) { .ui-sidebar { width: 240px; } .ui-search { margin-inline: 12px; } .ui-sidebar-heading { padding-inline: 12px; } }

.ui-filters .ui-filter-count { flex: none; min-width: 16px; height: 16px; padding: 0 4px; font-size: 10px; font-variant-numeric: tabular-nums; }

~~~

## frontend/src/features/messaging/ConversationWorkspace.tsx

~~~tsx
import {useNotify} from '../../components/ui/Notifications';
import {useEffect,useState} from 'react';
import {useDeviceSecurity,ConversationPairingNotice} from '../security/DeviceSecurityProvider';
import {isPaired} from '../security/api';
import ScheduledMessages from './ScheduledMessages';
import MediaGallery from './MediaGallery';
import type { usePeers } from '../contacts/usePeers';
import type { usePeerProbe } from '../diagnostics/usePeerProbe';
import type { usePreferences } from '../settings/usePreferences';
import FileDropZone from './FileDropZone';
import ConversationHeader from './ConversationHeader';
import MessageComposer from './MessageComposer';
import MessageList from './MessageList';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import type { useMessageWindow } from './useMessageWindow';
import type { useMessagingEvents } from './useMessagingEvents';
import type {useFileSharing} from './useFileSharing';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'toggleFavorite' | 'favoritePeerIds' | 'mutedConversationIds' | 'toggleConversationMute' | 'contactLabels' | 'setContactLabel'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeer' | 'selectedPeerId' | 'messages'>
  & Pick<ReturnType<typeof useMessagingEvents>, 'typingPeers' | 'isLocallyTypingRef' | 'textareaRef' | 'inputText' | 'handleTextareaChange'|'changeInputText'>
  & Pick<ReturnType<typeof useFileSharing>,'handleSendFile'|'fileUploadName'|'cancelFileUpload'>
  & Pick<ReturnType<typeof useMessageActions>, 'messageActionError'|'replyTo'|'handleReply'|'cancelReply'|'setIsClearChatModalOpen' | 'handleCancelMessage' | 'handleRetryMessage' | 'handleDeleteMessage' | 'sendErrorNotice' | 'setSendErrorNotice' | 'handleSendMessage'>
  & Pick<ReturnType<typeof useMessageWindow>, 'chatScrollRef' | 'hasOlderMessages' | 'setVisibleMessageCount' | 'totalMessagesCount' | 'visibleMessageCount' | 'dayGroups'|'focusedMessageId'|'clearMessageFocus'|'focusMessage'>
  & { isWindowHidden: boolean;onSearch:()=>void }
  & Pick<ReturnType<typeof usePeers>, 'peers'>
  & Pick<ReturnType<typeof usePeerProbe>, 'handleRunPeerDiagnostic'>;

export default function ConversationWorkspace({
  isLight,onSearch, mutedConversationIds, toggleConversationMute, contactLabels, setContactLabel,
  selectedPeer,
  typingPeers,
  isLocallyTypingRef,
  setIsClearChatModalOpen,
  toggleFavorite,
  favoritePeerIds,
  chatScrollRef,
  hasOlderMessages,
  setVisibleMessageCount,
  totalMessagesCount,
  isWindowHidden,
  visibleMessageCount,
  dayGroups,focusedMessageId,clearMessageFocus,focusMessage,messageActionError,replyTo,handleReply,cancelReply,messages,
  handleCancelMessage,
  selectedPeerId,
  handleRetryMessage,
  handleDeleteMessage,
  sendErrorNotice,
  peers,
  handleRunPeerDiagnostic,
  setSendErrorNotice,
  handleSendMessage,
  textareaRef,
  inputText,
  changeInputText,handleSendFile,fileUploadName,cancelFileUpload
}: Props) {
  const notify=useNotify();
  const security=useDeviceSecurity();
  const paired=selectedPeerId==='self-station'||isPaired(security?.status?.contacts.find(c=>c.conversation===selectedPeerId||c.deviceId===selectedPeerId));
  useEffect(()=>{if(messageActionError)notify(messageActionError)},[messageActionError,notify]);
  const [galleryOpen,setGalleryOpen]=useState(false),[scheduleOpen,setScheduleOpen]=useState(false);
  return (<main className="conversation-workspace flex-1 h-full flex flex-col overflow-hidden relative">
<FileDropZone key={selectedPeerId} conversationId={selectedPeerId||''} disabled={!paired||!selectedPeerId||selectedPeerId==='self-station'} send={handleSendFile} cancel={cancelFileUpload} uploading={!!fileUploadName}>
    {/* Conversation header */}
    <ConversationHeader onSearch={onSearch} onSchedule={()=>setScheduleOpen(true)} onGallery={()=>setGalleryOpen(true)}
      isLight={isLight}
      selectedPeer={selectedPeer}
      typingPeers={typingPeers}
      isLocallyTypingRef={isLocallyTypingRef}
      setIsClearChatModalOpen={setIsClearChatModalOpen}
      toggleFavorite={toggleFavorite}
      favoritePeerIds={favoritePeerIds}
      mutedConversationIds={mutedConversationIds}
      toggleConversationMute={toggleConversationMute}
      contactLabels={contactLabels}
      setContactLabel={setContactLabel}
    />

    {selectedPeerId&&<ConversationPairingNotice target={selectedPeerId} empty={!(messages[selectedPeerId]||[]).some(message=>!message.deletedAt)}/>}
    {/* Conversation history */}
    <MessageList historyNavigation={focusedMessageId?<button className="ui-button" onClick={clearMessageFocus}>Return to latest messages</button>:undefined}
      conversationMessages={messages[selectedPeerId||'']||[]} onReply={handleReply} onJump={id=>focusMessage(selectedPeerId||'',id)}
      chatScrollRef={chatScrollRef}
      hasOlderMessages={hasOlderMessages}
      setVisibleMessageCount={setVisibleMessageCount}
      totalMessagesCount={totalMessagesCount}
      isWindowHidden={isWindowHidden}
      isLight={isLight}
      visibleMessageCount={visibleMessageCount}
      dayGroups={dayGroups}
      handleCancelMessage={handleCancelMessage}
      selectedPeerId={selectedPeerId}
      handleRetryMessage={handleRetryMessage}
      handleDeleteMessage={handleDeleteMessage}
    />


    {/* Chat Input Dock */}
    {paired&&<MessageComposer
      replyTo={replyTo} cancelReply={cancelReply}
      isLight={isLight}
      sendErrorNotice={sendErrorNotice}
      selectedPeer={selectedPeer}
      peers={peers}
      handleRunPeerDiagnostic={handleRunPeerDiagnostic}
      setSendErrorNotice={setSendErrorNotice}
      handleSendMessage={handleSendMessage}
      textareaRef={textareaRef}
      inputText={inputText}
      changeInputText={changeInputText}
    />}
  {scheduleOpen&&selectedPeerId&&<ScheduledMessages target={selectedPeerId} initialBody={inputText} onScheduled={body=>{if(inputText===body)changeInputText('')}} close={()=>setScheduleOpen(false)}/>}
  {galleryOpen&&<MediaGallery messages={(messages[selectedPeerId||'']||[]).filter(message=>!message.deletedAt)} close={()=>setGalleryOpen(false)}/>}
  </FileDropZone></main>);
}

~~~


