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
                <small>{CONFIG.appName} · Directly on your network</small>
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
