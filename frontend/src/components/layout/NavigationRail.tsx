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
