'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Peer, MessagePayload, ReceiptEvent } from '../types/messenger';
import { messengerApi } from '../services/api';
import { SimpleStompClient } from '../services/stomp';
import TopBar from '../components/TopBar';
import Sidebar from '../components/Sidebar';
import ChatArea from '../components/ChatArea';
import EmptyState from '../components/EmptyState';
import AddPeerModal from '../components/AddPeerModal';
import SettingsModal from '../components/SettingsModal';
import OnboardingModal from '../components/OnboardingModal';
import { AlertCircle, RefreshCw } from 'lucide-react';

export default function ChatAppPage() {
  const [peers, setPeers] = useState<Peer[]>([]);
  const [selectedPeer, setSelectedPeer] = useState<Peer | null>(null);
  const [myProfile, setMyProfile] = useState<Peer | null>(null);
  const [messagesByPeer, setMessagesByPeer] = useState<Record<string, MessagePayload[]>>({});
  const [lastMessagesByPeer, setLastMessagesByPeer] = useState<Record<string, MessagePayload>>({});
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [isAddPeerModalOpen, setIsAddPeerModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

  // Loading & status
  const [isRescanning, setIsRescanning] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);

  const stompClientRef = useRef<SimpleStompClient | null>(null);

  // Check first-run onboarding
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const onboarded = localStorage.getItem('messenger_onboarded');
      if (!onboarded) {
        setIsOnboardingOpen(true);
      }
    }
  }, []);

  // Fetch peers and self profile
  const refreshPeersAndProfile = useCallback(async () => {
    try {
      const [peersResult, profileResult] = await Promise.allSettled([
        messengerApi.getAllPeers(),
        messengerApi.getProfile(),
      ]);

      let hasSuccess = false;

      if (peersResult.status === 'fulfilled') {
        setPeers(peersResult.value);
        hasSuccess = true;
      }

      if (profileResult.status === 'fulfilled') {
        const prof = { ...profileResult.value };
        // If Electron bridge is active and IP is loopback/unresolved, query direct os.networkInterfaces() IP
        if (typeof window !== 'undefined' && (window as any).electronAPI?.getLocalIp) {
          try {
            const detectedElectronIp = await (window as any).electronAPI.getLocalIp();
            if (
              detectedElectronIp &&
              detectedElectronIp !== '127.0.0.1' &&
              (!prof.ipAddress || prof.ipAddress === '127.0.0.1' || !prof.manualIpOverride)
            ) {
              if (!prof.manualIpOverride) {
                prof.ipAddress = detectedElectronIp;
              }
              prof.autoDetectedIp = detectedElectronIp;
            }
          } catch (e) {
            console.debug('Failed to get Electron IP:', e);
          }
        }
        setMyProfile(prof);
        hasSuccess = true;
      }

      if (hasSuccess) {
        setBackendError(null);
      } else {
        const primaryError =
          peersResult.status === 'rejected'
            ? peersResult.reason
            : profileResult.status === 'rejected'
            ? profileResult.reason
            : null;

        const errorMsg =
          primaryError?.message ||
          'Cannot connect to Spring Boot backend at http://localhost:8080. Start the backend with `mvn spring-boot:run`.';
        setBackendError(errorMsg);
      }
    } catch (err: any) {
      setBackendError(
        err?.message || 'Cannot connect to Spring Boot backend at http://localhost:8080'
      );
    }
  }, []);

  // Fetch conversation history for a specific peer
  const loadConversation = useCallback(async (peerId: string) => {
    try {
      const history = await messengerApi.getConversation(peerId);
      setMessagesByPeer((prev) => ({
        ...prev,
        [peerId]: history,
      }));

      if (history.length > 0) {
        const latest = history[history.length - 1];
        setLastMessagesByPeer((prev) => ({
          ...prev,
          [peerId]: latest,
        }));
      }

      // Mark incoming messages as read
      messengerApi.markAsRead(peerId).catch(() => {});
    } catch (e) {
      console.error('Failed to load conversation for peer:', peerId, e);
    }
  }, []);

  // When selected peer changes, load history & send read receipt
  useEffect(() => {
    if (selectedPeer) {
      setSendError(null);
      loadConversation(selectedPeer.id);
    }
  }, [selectedPeer?.id, loadConversation]);

  // Initial load and periodic fallback polling
  useEffect(() => {
    refreshPeersAndProfile();

    const interval = setInterval(() => {
      refreshPeersAndProfile();
      if (selectedPeer) {
        loadConversation(selectedPeer.id);
      }
    }, 4000);

    return () => clearInterval(interval);
  }, [refreshPeersAndProfile, selectedPeer, loadConversation]);

  // STOMP WebSocket real-time subscription
  useEffect(() => {
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8080/ws-messenger';
    const client = new SimpleStompClient(wsUrl);
    stompClientRef.current = client;

    client.connect(() => {
      // Subscribe to peer discovery updates
      client.subscribe('/topic/peers', (updatedPeers: Peer[]) => {
        if (Array.isArray(updatedPeers)) {
          setPeers(updatedPeers);
        }
      });

      // Subscribe to profile updates
      client.subscribe('/topic/profile', (updatedProfile: Peer) => {
        if (updatedProfile) {
          setMyProfile(updatedProfile);
        }
      });

      // Subscribe to delivery and read receipts
      client.subscribe('/topic/receipts', (receipt: ReceiptEvent) => {
        if (!receipt || !receipt.messageId) return;

        setMessagesByPeer((prev) => {
          const next = { ...prev };
          for (const pid of Object.keys(next)) {
            next[pid] = next[pid].map((m) =>
              m.id === receipt.messageId ? { ...m, status: receipt.status } : m
            );
          }
          return next;
        });
      });

      // Subscribe to incoming/outgoing message broadcasts
      client.subscribe('/topic/messages', (msg: MessagePayload) => {
        if (!msg || !msg.id) return;

        const relevantPeerId = msg.outgoing
          ? msg.to
          : msg.from.includes(':')
          ? msg.from
          : selectedPeer?.id || msg.to;

        setMessagesByPeer((prev) => {
          const currentList = prev[relevantPeerId] || [];
          if (currentList.some((m) => m.id === msg.id)) {
            return {
              ...prev,
              [relevantPeerId]: currentList.map((m) => (m.id === msg.id ? msg : m)),
            };
          }
          return {
            ...prev,
            [relevantPeerId]: [...currentList, msg],
          };
        });

        setLastMessagesByPeer((prev) => ({
          ...prev,
          [relevantPeerId]: msg,
        }));

        // Trigger Electron desktop notification if incoming message and not currently viewing
        if (!msg.outgoing) {
          const electronAPI = (window as any).electronAPI;
          if (electronAPI?.showNotification) {
            electronAPI.showNotification({
              title: `${msg.from} via LAN`,
              body: msg.body,
              peerId: relevantPeerId,
            });
          }

          // If the message is from currently selected peer, automatically send read receipt
          if (selectedPeer && selectedPeer.id === relevantPeerId) {
            messengerApi.markAsRead(relevantPeerId, msg.id).catch(() => {});
          }
        }
      });
    });

    return () => {
      client.disconnect();
    };
  }, [selectedPeer]);

  // Trigger immediate UDP broadcast and subnet sweep
  const handleRescan = async () => {
    setIsRescanning(true);
    try {
      await messengerApi.rescanPeers();
      await refreshPeersAndProfile();
    } finally {
      setTimeout(() => setIsRescanning(false), 800);
    }
  };

  // Send message handler
  const handleSendMessage = async (text: string) => {
    if (!selectedPeer) return;

    setIsSending(true);
    setSendError(null);

    try {
      const sentMessage = await messengerApi.sendMessage({
        targetPeerId: selectedPeer.id,
        body: text,
        type: 'text',
      });

      setMessagesByPeer((prev) => {
        const current = prev[selectedPeer.id] || [];
        if (current.some((m) => m.id === sentMessage.id)) {
          return {
            ...prev,
            [selectedPeer.id]: current.map((m) => (m.id === sentMessage.id ? sentMessage : m)),
          };
        }
        return {
          ...prev,
          [selectedPeer.id]: [...current, sentMessage],
        };
      });

      setLastMessagesByPeer((prev) => ({
        ...prev,
        [selectedPeer.id]: sentMessage,
      }));
    } catch (err: any) {
      setSendError(err?.message || 'Could not connect to peer TCP socket.');
    } finally {
      setIsSending(false);
    }
  };

  // Handle manual peer added via modal
  const handlePeerAdded = (newPeer: Peer) => {
    setPeers((prev) => {
      const exists = prev.some((p) => p.id === newPeer.id);
      if (exists) {
        return prev.map((p) => (p.id === newPeer.id ? newPeer : p));
      }
      return [newPeer, ...prev];
    });
    setSelectedPeer(newPeer);
  };

  const currentMessages = selectedPeer ? messagesByPeer[selectedPeer.id] || [] : [];
  const onlinePeersCount = peers.filter((p) => p.status === 'ONLINE').length;

  return (
    <div className="flex flex-col h-screen w-screen bg-bg text-fg overflow-hidden select-none">
      {/* Backend Disconnection Banner */}
      {backendError && (
        <div className="bg-error/15 border-b border-error/30 px-4 py-2 flex items-center justify-between text-xs text-error shrink-0 z-30">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="font-medium">Backend Connectivity Alert:</span>
            <span className="truncate max-w-xl text-error/90">{backendError}</span>
          </div>
          <button
            onClick={() => refreshPeersAndProfile()}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-error/20 hover:bg-error/30 text-error font-semibold text-[11px] transition-colors cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Retry Connection</span>
          </button>
        </div>
      )}

      {/* 1. DISTINCT TOP BAR */}
      <TopBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onOpenSettings={() => setIsSettingsModalOpen(true)}
        onOpenAddPeerModal={() => setIsAddPeerModalOpen(true)}
        onRescan={handleRescan}
        isRescanning={isRescanning}
        onlineCount={onlinePeersCount}
        myProfile={myProfile}
      />

      {/* 2. MAIN SPLIT BODY */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar */}
        <Sidebar
          peers={peers}
          selectedPeer={selectedPeer}
          onSelectPeer={(p) => setSelectedPeer(p)}
          myProfile={myProfile}
          onOpenAddPeerModal={() => setIsAddPeerModalOpen(true)}
          lastMessagesByPeer={lastMessagesByPeer}
          searchQuery={searchQuery}
        />

        {/* Right Main Chat Area or Empty State */}
        {selectedPeer ? (
          <ChatArea
            peer={selectedPeer}
            messages={currentMessages}
            onSendMessage={handleSendMessage}
            isSending={isSending}
            sendError={sendError}
          />
        ) : (
          <EmptyState
            onOpenAddPeerModal={() => setIsAddPeerModalOpen(true)}
            onRescan={handleRescan}
            isRescanning={isRescanning}
          />
        )}
      </div>

      {/* 3. MODALS */}
      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        myProfile={myProfile}
        onProfileUpdated={(updated) => setMyProfile(updated)}
      />

      <AddPeerModal
        isOpen={isAddPeerModalOpen}
        onClose={() => setIsAddPeerModalOpen(false)}
        onPeerAdded={handlePeerAdded}
      />

      <OnboardingModal
        isOpen={isOnboardingOpen}
        onComplete={(_chosenName) => {
          setIsOnboardingOpen(false);
          refreshPeersAndProfile();
        }}
        defaultName={myProfile?.displayName || ''}
      />
    </div>
  );
}
