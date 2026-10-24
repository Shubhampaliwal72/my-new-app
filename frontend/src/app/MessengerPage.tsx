import { MessageSquare, ShieldCheck } from "lucide-react";
import AppHeader from '../components/layout/AppHeader';
import NavigationRail from '../components/layout/NavigationRail';
import { CONFIG } from "../config/env";
import AddPeerDialog from '../features/contacts/AddPeerDialog';
import ConversationSidebar from '../features/contacts/ConversationSidebar';
import { useContactFilter } from '../features/contacts/useContactFilter';
import { useManualPeer } from '../features/contacts/useManualPeer';
import { usePeers } from '../features/contacts/usePeers';
import NetworkDiagnostics from '../features/diagnostics/NetworkDiagnostics';
import PeerDiagnosticDialog from '../features/diagnostics/PeerDiagnosticDialog';
import { useBackendDiagnostics } from '../features/diagnostics/useBackendDiagnostics';
import { usePeerProbe } from '../features/diagnostics/usePeerProbe';
import { useProcessMetrics } from '../features/diagnostics/useProcessMetrics';
import SharedFilesPanel from '../features/files/SharedFilesPanel';
import ClearChatDialog from '../features/messaging/ClearChatDialog';
import ConversationWorkspace from '../features/messaging/ConversationWorkspace';
import { useConversations } from '../features/messaging/useConversations';
import { useMessageActions } from '../features/messaging/useMessageActions';
import { useMessageWindow } from '../features/messaging/useMessageWindow';
import { useMessagingEvents } from '../features/messaging/useMessagingEvents';
import ProfileDialog from '../features/settings/ProfileDialog';
import SettingsDialog from '../features/settings/SettingsDialog';
import { usePreferences } from '../features/settings/usePreferences';
import { useDesktopLifecycle } from '../integrations/electron/useDesktopLifecycle';
import type { SharedFile } from "../types/messenger";

export default function MessengerPage() {
  const {
    activeTab,
    setActiveTab,
    chatFilter,
    setChatFilter,
    favoritePeerIds,
    themeMode,
    setThemeMode,
    isSettingsOpen,
    setIsSettingsOpen,
    isProfileOpen,
    setIsProfileOpen,
    settingsTab,
    setSettingsTab,
    isAddPeerOpen,
    setIsAddPeerOpen,
    searchQuery,
    setSearchQuery,
    customIpInput,
    setCustomIpInput,
    manualIp,
    setManualIp,
    manualPort,
    setManualPort,
    manualName,
    setManualName,
    toggleFavorite,
    trayMemoryReclaimDelay,
    updateTrayMemoryReclaim,
    isLight
  } = usePreferences();
  const {
    myDisplayName,
    setMyDisplayName,
    copiedIp,
    isRefreshing,
    peers,
    setPeers,
    myProfile,
    isRefreshingNetwork,
    detectedAdapters,
    handleRefreshNetwork,
    applyManualIp,
    updateDisplayName,
    offlinePeersCount,
    isReconnectingPeers,
    reconnectOfflinePeers,
    reconnectPeer,
    lastReconnectedPeer,
    reconnectionStats,
    selfPeer,
    isActuallyConnected,
    isPeerSelf,
    onlineRemotePeersCount,
    handleCopyIp,
    handleRefreshDiscovery
  } = usePeers();
  const {
    selectedPeerId,
    setSelectedPeerId,
    messages,
    setMessages,
    markLocalConversationAsRead,
    selectedPeer,
    peerUnreadCounts,
    totalUnreadCount
  } = useConversations({ selfPeer, peers });
  const { inputText, setInputText, typingPeers, isLocallyTypingRef, textareaRef, handleTextareaChange, stopTyping } = useMessagingEvents({ myDisplayName, myProfile, peers, selectedPeerId, setMessages, setPeers });
  const { filteredPeers } = useContactFilter({ searchQuery, peers, isPeerSelf, chatFilter, favoritePeerIds, peerUnreadCounts, messages });
  const { diagInfo, timingSnapshot, copiedCmd, setCopiedCmd, isAppearOffline, toggleAppearOffline } = useBackendDiagnostics({ myProfile, peers, activeTab });
  const { processMetrics, isLoadingMetrics, isWindowHidden, fetchProcessMetrics } = useProcessMetrics({ activeTab });
  const {
    diagnosePeerModal,
    setDiagnosePeerModal,
    isProbingPeer,
    probeResult,
    copiedDiagCommand,
    setCopiedDiagCommand,
    copiedTestNetCommand,
    setCopiedTestNetCommand,
    handleRunPeerDiagnostic
  } = usePeerProbe({ myProfile });
  const {
    isClearChatModalOpen,
    setIsClearChatModalOpen,
    sendErrorNotice,
    setSendErrorNotice,
    handleCancelMessage,
    handleDeleteMessage,
    handleRetryMessage,
    handleConfirmClearChat,
    handleSendMessage
  } = useMessageActions({ setMessages, setPeers, selectedPeerId, inputText, setInputText, textareaRef, stopTyping });
  const { handleAddManualPeer } = useManualPeer({ manualIp, manualPort, manualName, setPeers, setSelectedPeerId, setManualIp, setManualName, setIsAddPeerOpen, setActiveTab });
  const { visibleMessageCount, setVisibleMessageCount, totalMessagesCount, hasOlderMessages, dayGroups, chatScrollRef } = useMessageWindow({ selectedPeerId, selectedPeer, messages });
  useDesktopLifecycle({ setSelectedPeerId, trayMemoryReclaimDelay });
  const sharedFiles: SharedFile[] = [];
  return (
    <div
      className={`relative flex flex-col h-full w-full min-h-0 min-w-0 flex-1 font-sans antialiased overflow-hidden select-none transition-colors duration-300 ${isLight
        ? 'bg-slate-100/90 text-slate-900'
        : 'bg-[#0a0f1d] text-slate-100'
        }`}
    >
      {/* Ambient background glow orbs for authentic glassmorphism refraction */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div
          className={`absolute -top-32 -left-32 w-[550px] h-[550px] rounded-full blur-[130px] transition-all duration-700 ${isLight ? 'bg-teal-300/40' : 'bg-teal-500/15'
            }`}
        />
        <div
          className={`absolute -bottom-32 -right-32 w-[600px] h-[600px] rounded-full blur-[140px] transition-all duration-700 ${isLight ? 'bg-emerald-300/35' : 'bg-cyan-500/15'
            }`}
        />
        <div
          className={`absolute top-1/3 left-1/2 -translate-x-1/2 w-[450px] h-[450px] rounded-full blur-[160px] transition-all duration-700 ${isLight ? 'bg-sky-200/40' : 'bg-indigo-600/10'
            }`}
        />
      </div>

      {/* 1. GLASS TOP HEADER */}
      <AppHeader isLight={isLight} handleRefreshDiscovery={handleRefreshDiscovery} isRefreshing={isRefreshing} setThemeMode={setThemeMode} />

      {/* 2. MAIN APPLICATION WORKSPACE */}
      <div className="relative z-10 flex flex-1 overflow-hidden">
        {/* Glass Navigation Rail */}
        <NavigationRail
          isLight={isLight}
          setActiveTab={setActiveTab}
          activeTab={activeTab}
          totalUnreadCount={totalUnreadCount}
          setIsSettingsOpen={setIsSettingsOpen}
          isSettingsOpen={isSettingsOpen}
          setIsProfileOpen={setIsProfileOpen}
          myDisplayName={myDisplayName}
          myProfile={myProfile}
          isProfileOpen={isProfileOpen}
        />

        {/* Sidebar: Glassmorphic Chats List Column */}
        <ConversationSidebar
          isLight={isLight}
          peers={peers}
          isPeerSelf={isPeerSelf}
          setIsAddPeerOpen={setIsAddPeerOpen}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          setChatFilter={setChatFilter}
          chatFilter={chatFilter}
          onlineRemotePeersCount={onlineRemotePeersCount}
          totalUnreadCount={totalUnreadCount}
          filteredPeers={filteredPeers}
          selectedPeerId={selectedPeerId}
          messages={messages}
          favoritePeerIds={favoritePeerIds}
          myDisplayName={myDisplayName}
          myProfile={myProfile}
          peerUnreadCounts={peerUnreadCounts}
          toggleFavorite={toggleFavorite}
          typingPeers={typingPeers}
          reconnectPeer={reconnectPeer}
          setSelectedPeerId={setSelectedPeerId}
          setActiveTab={setActiveTab}
          markLocalConversationAsRead={markLocalConversationAsRead}
        />

        {/* 3. MAIN WORKSPACE AREA: Chats, Network Diagnostics, and Files */}
        {activeTab === 'chats' && (
          selectedPeer ? (
            <ConversationWorkspace
              isLight={isLight}
              selectedPeer={selectedPeer}
              typingPeers={typingPeers}
              isLocallyTypingRef={isLocallyTypingRef}
              setIsClearChatModalOpen={setIsClearChatModalOpen}
              toggleFavorite={toggleFavorite}
              favoritePeerIds={favoritePeerIds}
              setActiveTab={setActiveTab}
              chatScrollRef={chatScrollRef}
              hasOlderMessages={hasOlderMessages}
              setVisibleMessageCount={setVisibleMessageCount}
              totalMessagesCount={totalMessagesCount}
              isWindowHidden={isWindowHidden}
              visibleMessageCount={visibleMessageCount}
              dayGroups={dayGroups}
              handleCancelMessage={handleCancelMessage}
              selectedPeerId={selectedPeerId}
              handleRetryMessage={handleRetryMessage}
              handleDeleteMessage={handleDeleteMessage}
              sendErrorNotice={sendErrorNotice}
              peers={peers}
              handleRunPeerDiagnostic={handleRunPeerDiagnostic}
              setSendErrorNotice={setSendErrorNotice}
              handleSendMessage={handleSendMessage}
              textareaRef={textareaRef}
              inputText={inputText}
              handleTextareaChange={handleTextareaChange}
            />
          ) : (
            /* Glassmorphic Empty Splash Screen */
            <div className={`flex-1 flex flex-col items-center justify-center p-8 text-center select-none backdrop-blur-sm ${isLight ? 'bg-slate-50/50' : 'bg-slate-950/40'
              }`}>
              <div className="w-20 h-20 rounded-3xl bg-gradient-to-tr from-teal-500/20 to-emerald-400/20 text-emerald-400 flex items-center justify-center mb-5 ring-1 ring-emerald-500/30 shadow-xl shadow-emerald-500/10 backdrop-blur-xl">
                <MessageSquare className="w-10 h-10 fill-emerald-500/30 text-emerald-400" />
              </div>
              <h2 className={`text-xl font-bold font-sans tracking-tight ${isLight ? 'text-slate-800' : 'text-slate-100'}`}>
                {CONFIG.appName}
              </h2>
              <p className={`text-xs mt-2 max-w-md font-sans leading-relaxed ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                Fast, secure peer-to-peer communication directly across your local network. No external servers or cloud latency.
              </p>
              <div className="mt-8 flex items-center gap-2 text-xs font-sans px-4 py-2 rounded-2xl bg-white/50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-white/10 backdrop-blur-xl shadow-sm text-slate-600 dark:text-slate-300">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Zero cloud servers · 100% direct peer-to-peer on LAN</span>
              </div>
            </div>
          )
        )}

        {/* Tab 2: Network Diagnostics & Topology */}
        {activeTab === 'diagnostics' && (
          <NetworkDiagnostics
            isLight={isLight}
            handleRefreshNetwork={handleRefreshNetwork}
            isRefreshingNetwork={isRefreshingNetwork}
            timingSnapshot={timingSnapshot}
            diagInfo={diagInfo}
            isAppearOffline={isAppearOffline}
            peers={peers}
            isPeerSelf={isPeerSelf}
            setCopiedCmd={setCopiedCmd}
            copiedCmd={copiedCmd}
            fetchProcessMetrics={fetchProcessMetrics}
            isLoadingMetrics={isLoadingMetrics}
            processMetrics={processMetrics}
            visibleMessageCount={visibleMessageCount}
            onlineRemotePeersCount={onlineRemotePeersCount}
            myProfile={myProfile}
            reconnectOfflinePeers={reconnectOfflinePeers}
            isReconnectingPeers={isReconnectingPeers}
            offlinePeersCount={offlinePeersCount}
            reconnectionStats={reconnectionStats}
            lastReconnectedPeer={lastReconnectedPeer}
            detectedAdapters={detectedAdapters}
            applyManualIp={applyManualIp}
          />
        )}

        {/* Tab 3: Shared Files & Media */}
        {activeTab === 'files' && (
          <SharedFilesPanel isLight={isLight} sharedFiles={sharedFiles} />
        )}
      </div>

      {/* 4. SETTINGS MODAL */}
      {isSettingsOpen && (
        <SettingsDialog
          isLight={isLight}
          setIsSettingsOpen={setIsSettingsOpen}
          setSettingsTab={setSettingsTab}
          settingsTab={settingsTab}
          myDisplayName={myDisplayName}
          myProfile={myProfile}
          setMyDisplayName={setMyDisplayName}
          updateDisplayName={updateDisplayName}
          updateTrayMemoryReclaim={updateTrayMemoryReclaim}
          trayMemoryReclaimDelay={trayMemoryReclaimDelay}
          toggleAppearOffline={toggleAppearOffline}
          isAppearOffline={isAppearOffline}
          customIpInput={customIpInput}
          setCustomIpInput={setCustomIpInput}
          applyManualIp={applyManualIp}
          setThemeMode={setThemeMode}
          themeMode={themeMode}
        />
      )}

      {/* 5. ADD DEVICE BY IP MODAL */}
      {isAddPeerOpen && (
        <AddPeerDialog
          isLight={isLight}
          setIsAddPeerOpen={setIsAddPeerOpen}
          handleAddManualPeer={handleAddManualPeer}
          manualIp={manualIp}
          setManualIp={setManualIp}
          manualPort={manualPort}
          setManualPort={setManualPort}
          manualName={manualName}
          setManualName={setManualName}
        />
      )}

      {/* 6. USER PROFILE MODAL */}
      {isProfileOpen && (
        <ProfileDialog
          isLight={isLight}
          setIsProfileOpen={setIsProfileOpen}
          myDisplayName={myDisplayName}
          myProfile={myProfile}
          isActuallyConnected={isActuallyConnected}
          setMyDisplayName={setMyDisplayName}
          updateDisplayName={updateDisplayName}
          handleCopyIp={handleCopyIp}
          copiedIp={copiedIp}
        />
      )}

      {/* 6.5. CLEAR CHAT CONFIRMATION MODAL */}
      {isClearChatModalOpen && selectedPeer && (
        <ClearChatDialog isLight={isLight} selectedPeer={selectedPeer} setIsClearChatModalOpen={setIsClearChatModalOpen} handleConfirmClearChat={handleConfirmClearChat} />
      )}

      {/* 7. PEER CONNECTION DIAGNOSTIC MODAL */}
      {diagnosePeerModal && (
        <PeerDiagnosticDialog
          isLight={isLight}
          diagnosePeerModal={diagnosePeerModal}
          setDiagnosePeerModal={setDiagnosePeerModal}
          myProfile={myProfile}
          probeResult={probeResult}
          isProbingPeer={isProbingPeer}
          setCopiedDiagCommand={setCopiedDiagCommand}
          copiedDiagCommand={copiedDiagCommand}
          setCopiedTestNetCommand={setCopiedTestNetCommand}
          copiedTestNetCommand={copiedTestNetCommand}
          handleRunPeerDiagnostic={handleRunPeerDiagnostic}
        />
      )}
    </div>
  );
}
