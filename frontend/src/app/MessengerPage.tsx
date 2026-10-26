import { MessageSquare } from 'lucide-react';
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
        {preferences.activeTab === 'groups' && <GroupsPanel model={groups} peers={contacts.peers} />}
        {preferences.activeTab === 'chats' && (
          <>
            <ConversationSidebar {...preferences} {...contacts} {...conversations} {...filters} {...events} />
            {conversations.selectedPeer ? (
              <ConversationWorkspace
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
                <div className="ui-welcome-icon"><MessageSquare size={32} /></div>
                <h1>Good conversations start here.</h1>
                <p>Choose a device to chat, or add someone on your local network.</p>
                <button className="ui-button ui-primary" onClick={() => preferences.setIsAddPeerOpen(true)}>
                  Add a device
                </button>
                <small>{CONFIG.appName} · Directly on your network</small>
              </main>
            )}
          </>
        )}
        {preferences.activeTab === 'diagnostics' && (
          <NetworkDiagnostics {...preferences} {...contacts} {...diagnostics} />
        )}
      </div>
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
