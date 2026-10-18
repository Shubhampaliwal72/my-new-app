'use client';

/**
 * LAN Messenger - WhatsApp-Inspired Serverless Peer-to-Peer Desktop LAN Messenger
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import IdentityCard, { getInitials } from './components/IdentityCard';
import { useNetworkInterface } from './utils/hooks';
import { CONFIG } from './config/env';
import { messengerApi } from './services/api';
import { messengerSocket } from './services/socket';
import { canTransitionStatus } from './types/messenger';
import {
  MessageSquare,
  Search,
  UserPlus,
  RefreshCw,
  Send,
  Paperclip,
  Check,
  CheckCheck,
  Wifi,
  X,
  Settings,
  Sun,
  Moon,
  Copy,
  Radio,
  FolderUp,
  Download,
  Activity,
  AlertCircle,
  AlertTriangle,
  Clock,
  Loader2,
  Plus,
  ArrowLeft,
  Star,
  ShieldCheck,
  HardDrive,
  Laptop,
  Layers,
  Terminal,
  Trash2,
  Users,
} from 'lucide-react';

interface Peer {
  id: string;
  displayName: string;
  hostname?: string;
  ipAddress: string;
  tcpPort: number;
  status: 'ONLINE' | 'AWAY' | 'OFFLINE';
  lastSeenEpochMs: number;
  deviceType?: 'laptop' | 'desktop' | 'mobile';
}

interface Message {
  id: string;
  seq?: number;
  localReceiveTimestamp?: number;
  from: string;
  to: string;
  body: string;
  timestamp: number;
  outgoing: boolean;
  status?: 'SENDING' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED';
  errorMessage?: string;
  fileAttachment?: {
    name: string;
    size: string;
    type: string;
  };
}

interface SharedFile {
  id: string;
  name: string;
  size: string;
  sender: string;
  senderIp: string;
  timestamp: number;
  status: 'completed' | 'transferring' | 'available';
  progress?: number;
}

export default function ChatAppPage() {
  const [activeTab, setActiveTab] = useState<'chats' | 'diagnostics' | 'files'>('chats');
  const [chatFilter, setChatFilter] = useState<'all' | 'unread' | 'favorites' | 'online'>('all');
  const [favoritePeerIds, setFavoritePeerIds] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('lan_fav_peers');
        return stored ? JSON.parse(stored) : [];
      } catch {
        return [];
      }
    }
    return [];
  });

  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(CONFIG.defaultTheme);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'all' | 'general' | 'network' | 'appearance'>('all');
  const [settingsSubView, setSettingsSubView] = useState<'main' | 'adapters'>('main');
  const [isAddPeerOpen, setIsAddPeerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [myDisplayName, setMyDisplayName] = useState('');
  const [copiedIp, setCopiedIp] = useState(false);

  const [customIpInput, setCustomIpInput] = useState('');
  const [inputText, setInputText] = useState('');
  const [manualIp, setManualIp] = useState('');
  const [manualPort, setManualPort] = useState(CONFIG.tcpMessagePort.toString());
  const [manualName, setManualName] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Real-time peer typing indicators and timers
  const [typingPeers, setTypingPeers] = useState<Map<string, number>>(new Map());
  const peerTypingTimersRef = useRef<Map<string, any>>(new Map());
  const myTypingDebounceTimerRef = useRef<any>(null);
  const isLocallyTypingRef = useRef<boolean>(false);

  // Global Escape key handler to consistently close modals
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSettingsOpen(false);
        setIsProfileOpen(false);
        setSettingsSubView('main');
        setIsAddPeerOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Handle clicking desktop notification from Electron main process to open chat
  useEffect(() => {
    if (typeof window !== 'undefined' && (window as any).electronAPI?.onOpenChat) {
      const cleanup = (window as any).electronAPI.onOpenChat((data: { peerId: string }) => {
        if (data?.peerId) {
          setSelectedPeerId(data.peerId);
        }
      });
      return cleanup;
    }
  }, []);

  // Save favorites to localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('lan_fav_peers', JSON.stringify(favoritePeerIds));
      } catch {}
    }
  }, [favoritePeerIds]);

  const toggleFavorite = (peerId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setFavoritePeerIds((prev) =>
      prev.includes(peerId) ? prev.filter((id) => id !== peerId) : [...prev, peerId]
    );
  };

  // Peers state - dynamically populated by real LAN broadcasts & auto-reconnection
  const [peers, setPeers] = useState<Peer[]>([]);

  // Real-time network interface detection & automated peer reconnection utility
  const {
    myProfile,
    networkStatus,
    isRefreshingNetwork,
    networkRefreshToast,
    detectedAdapters,
    isManualOverride,
    refreshNetwork: handleRefreshNetwork,
    applyManualIp,
    updateDisplayName,
    offlinePeers,
    offlinePeersCount,
    isReconnectingPeers,
    reconnectOfflinePeers,
    reconnectPeer,
    lastReconnectedPeer,
    reconnectionStats,
  } = useNetworkInterface({
    peers,
    autoReconnectOfflinePeers: true,
    reconnectIntervalMs: 8000,
    initialDisplayName: '',
    onIpChange: (newIp) => {
      console.log(`[LAN Messenger] Active network IP changed to: ${newIp}`);
    },
    onPeerReconnected: (reconnectedPeer) => {
      setPeers((prev) =>
        prev.map((p) =>
          p.id === reconnectedPeer.id || p.ipAddress === reconnectedPeer.ipAddress
            ? { ...p, status: 'ONLINE', lastSeenEpochMs: Date.now() }
            : p
        )
      );
    },
  });

  // Automatically mirror the machine host identification into myDisplayName
  useEffect(() => {
    const target = myProfile.displayName || myProfile.hostname;
    if (target && target !== myDisplayName) {
      if (!myDisplayName || myDisplayName === 'My Station' || myDisplayName.startsWith('User-')) {
        setMyDisplayName(target);
      }
    }
  }, [myProfile.displayName, myProfile.hostname, myDisplayName]);

  // Periodic backend sync for real peers if Spring Boot is active
  useEffect(() => {
    let isSubscribed = true;
    let inFlight = false;

    const syncPeers = async () => {
      if (inFlight) return; // Prevent stacked requests from exhausting Chromium socket pool
      inFlight = true;
      try {
        const remotePeers = await messengerApi.getAllPeers();
        if (isSubscribed && Array.isArray(remotePeers)) {
          setPeers((prev) => {
            const map = new Map<string, Peer>();
            prev.forEach((p) => map.set(p.id, p));
            remotePeers.forEach((p) => map.set(p.id, p));
            return Array.from(map.values());
          });
        }
      } catch {} finally {
        inFlight = false;
      }
    };

    syncPeers();
    // Gentle 15-second background sync since WebSocket pushes real-time peer updates
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        syncPeers();
      }
    }, 15000);
    return () => {
      isSubscribed = false;
      clearInterval(interval);
    };
  }, []);

  // Diagnostics and Appear-Offline state
  const [diagInfo, setDiagInfo] = useState<{
    backendReachable: boolean;
    udpBound: boolean;
    tcpBound: boolean;
    bindFailed: boolean;
    interfaceName: string;
    ipAddress: string;
    broadcastIP: string;
    broadcastInterface: string;
    packetsSent: number;
    packetsRecv: number;
    lastRecvTime: string;
    lastRecvIP: string;
    lastRecvType: string;
    lastSentTime: string;
    lastSentTarget: string;
    distinctSourceIPsCount: number;
    uptimeSeconds: number;
    lastDiscoveryPacketSent: string;
    lastDiscoveryPacketRecv: string;
    peersFound: number;
    appearOffline: boolean;
    wsConnected: boolean;
    wsConnectedClients: number;
    lastEventReceivedTime: string;
    lastMessageRoundTripMs: number;
    lastHopTiming: any | null;
    recentHopTimings: any[];
  }>({
    backendReachable: true,
    udpBound: true,
    tcpBound: true,
    bindFailed: false,
    interfaceName: '',
    ipAddress: '',
    broadcastIP: '',
    broadcastInterface: '',
    packetsSent: 0,
    packetsRecv: 0,
    lastRecvTime: 'Never',
    lastRecvIP: 'None',
    lastRecvType: 'None',
    lastSentTime: 'Never',
    lastSentTarget: '255.255.255.255:8888',
    distinctSourceIPsCount: 0,
    uptimeSeconds: 0,
    lastDiscoveryPacketSent: 'Active',
    lastDiscoveryPacketRecv: 'Listening',
    peersFound: 0,
    appearOffline: false,
    wsConnected: true,
    wsConnectedClients: 1,
    lastEventReceivedTime: 'Waiting...',
    lastMessageRoundTripMs: 0,
    lastHopTiming: null,
    recentHopTimings: [],
  });

  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [isAppearOffline, setIsAppearOffline] = useState(false);

  useEffect(() => {
    let mounted = true;
    const fetchDiag = async () => {
      try {
        let data: any = null;
        try {
          data = await messengerApi.getDiagnostics();
        } catch {
          // Direct fetch fallback across candidates
          const candidates = [
            CONFIG.backendUrl ? `${CONFIG.backendUrl}/api/diagnostics` : '',
            '/api/diagnostics',
            'http://127.0.0.1:8085/api/diagnostics',
          ].filter(Boolean);

          for (const candUrl of candidates) {
            const res = await fetch(candUrl).catch(() => null);
            if (res && res.ok) {
              data = await res.json().catch(() => null);
              if (data) break;
            }
          }
        }

        if (data && mounted) {
          setDiagInfo({
            backendReachable: true,
            udpBound: data.udpBound ?? true,
            tcpBound: data.tcpBound ?? true,
            bindFailed: data.bindFailed ?? false,
            interfaceName: data.interfaceName || data.hostname || myProfile.hostname || 'LAN Adapter',
            ipAddress: data.ipAddress || data.activeIp || data.autoDetectedIp || myProfile.ipAddress || '127.0.0.1',
            broadcastIP: data.broadcastIP || data.ipAddress || myProfile.ipAddress || '127.0.0.1',
            broadcastInterface: data.broadcastInterface || data.interfaceName || myProfile.hostname || 'Ethernet/Wi-Fi',
            packetsSent: data.packetsSent ?? 0,
            packetsRecv: data.packetsRecv ?? 0,
            lastRecvTime: data.lastRecvTime || data.lastDiscoveryPacketRecv || 'Never',
            lastRecvIP: data.lastRecvIP || 'None',
            lastRecvType: data.lastRecvType || 'None',
            lastSentTime: data.lastSentTime || data.lastDiscoveryPacketSent || 'Never',
            lastSentTarget: data.lastSentTarget || '255.255.255.255:8888',
            distinctSourceIPsCount: data.distinctSourceIPsCount ?? 0,
            uptimeSeconds: data.uptimeSeconds ?? 0,
            lastDiscoveryPacketSent: data.lastDiscoveryPacketSent || data.lastSentTime || 'Active',
            lastDiscoveryPacketRecv: data.lastDiscoveryPacketRecv || data.lastRecvTime || 'Listening',
            peersFound: data.peersFound ?? data.allPeersCount ?? peers.length,
            appearOffline: data.appearOffline ?? false,
            wsConnected: data.wsConnected ?? messengerSocket.getConnected(),
            wsConnectedClients: data.wsConnectedClients ?? (messengerSocket.getConnected() ? 1 : 0),
            lastEventReceivedTime: data.lastEventReceivedTime || (messengerSocket.getLastEventTime() > 0 ? new Date(messengerSocket.getLastEventTime()).toLocaleTimeString() : data.lastRecvTime || 'Waiting...'),
            lastMessageRoundTripMs: data.lastMessageRoundTripMs ?? 0,
            lastHopTiming: data.lastHopTiming || null,
            recentHopTimings: data.recentHopTimings || [],
          });
          if (data.appearOffline !== undefined) {
            setIsAppearOffline(data.appearOffline);
          }
          return;
        }

        // Check if Electron IPC reports backend process running or ping healthy
        if (typeof window !== 'undefined') {
          if ((window as any).electronAPI?.pingBackend) {
            const ping = await (window as any).electronAPI.pingBackend().catch(() => null);
            if (ping?.ok && mounted) {
              setDiagInfo((prev) => ({ ...prev, backendReachable: true }));
              return;
            }
          }
          if ((window as any).electronAPI?.getBackendStatus) {
            const status = await (window as any).electronAPI.getBackendStatus().catch(() => null);
            if (status?.isProcessRunning && mounted) {
              setDiagInfo((prev) => ({ ...prev, backendReachable: true }));
              return;
            }
          }
        }
        if (mounted) {
          setDiagInfo((prev) => ({ ...prev, backendReachable: false }));
        }
      } catch {
        if (typeof window !== 'undefined') {
          if ((window as any).electronAPI?.pingBackend) {
            const ping = await (window as any).electronAPI.pingBackend().catch(() => null);
            if (ping?.ok && mounted) {
              setDiagInfo((prev) => ({ ...prev, backendReachable: true }));
              return;
            }
          }
          if ((window as any).electronAPI?.getBackendStatus) {
            const status = await (window as any).electronAPI.getBackendStatus().catch(() => null);
            if (status?.isProcessRunning && mounted) {
              setDiagInfo((prev) => ({ ...prev, backendReachable: true }));
              return;
            }
          }
        }
        if (mounted) {
          setDiagInfo((prev) => ({ ...prev, backendReachable: false }));
        }
      }
    };
    fetchDiag();

    // Only periodically poll diagnostics if the user is actively viewing the diagnostics tab
    let interval: any = null;
    if (activeTab === 'diagnostics') {
      interval = setInterval(() => {
        if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
          fetchDiag();
        }
      }, 5000);
    }

    return () => {
      mounted = false;
      if (interval) clearInterval(interval);
    };
  }, [activeTab]);

  const toggleAppearOffline = async () => {
    const nextVal = !isAppearOffline;
    setIsAppearOffline(nextVal);
    setDiagInfo((prev) => ({ ...prev, appearOffline: nextVal }));
    try {
      await fetch(`${CONFIG.backendUrl}/api/settings/appear-offline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appearOffline: nextVal }),
      });
    } catch {}
  };

  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);

  // Connect socket and listen for real-time peer messages and typing status events
  useEffect(() => {
    messengerSocket.connect();

    const unsubscribeTyping = messengerSocket.on('typing', (data: any) => {
      if (!data) return;
      const senderId = data.peerId || data.from;
      if (!senderId) return;

      // Filter out self-events unless self-station testing
      const isFromMe =
        senderId === (myDisplayName || myProfile.hostname || myProfile.displayName) ||
        senderId === myProfile.ipAddress;

      if (isFromMe && data.targetPeerId !== 'self-station') {
        return;
      }

      // Keys to register for instant matching (id, displayName, and IP address)
      const keys = [data.peerId, data.from, data.senderIp].filter(Boolean);

      if (data.isTyping) {
        setTypingPeers((prev) => {
          const next = new Map(prev);
          keys.forEach((k) => next.set(k, Date.now()));
          return next;
        });

        keys.forEach((k) => {
          if (peerTypingTimersRef.current.has(k)) {
            clearTimeout(peerTypingTimersRef.current.get(k));
          }
        });

        // 2.5-second debounce for clearing the indicator
        const timer = setTimeout(() => {
          setTypingPeers((prev) => {
            const next = new Map(prev);
            keys.forEach((k) => next.delete(k));
            return next;
          });
          keys.forEach((k) => peerTypingTimersRef.current.delete(k));
        }, 2500);

        keys.forEach((k) => peerTypingTimersRef.current.set(k, timer));
      } else {
        // Explicit typing: false event received
        keys.forEach((k) => {
          if (peerTypingTimersRef.current.has(k)) {
            clearTimeout(peerTypingTimersRef.current.get(k));
            peerTypingTimersRef.current.delete(k);
          }
        });
        setTypingPeers((prev) => {
          const next = new Map(prev);
          keys.forEach((k) => next.delete(k));
          return next;
        });
      }
    });

    // Real-time incoming message reception over WebSocket (/topic/messages)
    const handleIncomingMessage = (data: any) => {
      if (!data || !data.body || data.type === 'TYPING' || data.type === 'PING') return;

      // Determine which conversation this message belongs to
      let targetConvKey = '';
      if (data.outgoing) {
        targetConvKey = data.to;
      } else {
        // Inbound message: sender is data.senderPeerId, data.from, or IP
        targetConvKey = data.senderPeerId || data.from || '';
        if (data.senderPeerId) {
          const matchedPeer = peers.find(
            (p) => p.id === data.senderPeerId || p.ipAddress === data.senderPeerId.split(':')[0]
          );
          if (matchedPeer) {
            targetConvKey = matchedPeer.id;
          }
        } else if (data.from) {
          const matchedPeer = peers.find((p) => p.displayName === data.from || p.id === data.from);
          if (matchedPeer) {
            targetConvKey = matchedPeer.id;
          }
        }
      }

      if (!targetConvKey) targetConvKey = selectedPeerId || 'default';

      // Find if this peer conversation key exists under another format
      let resolvedKey = targetConvKey;
      setMessages((prev) => {
        for (const k of Object.keys(prev)) {
          if (k === targetConvKey || (targetConvKey.includes(':') && k.startsWith(targetConvKey.split(':')[0]))) {
            resolvedKey = k;
            break;
          }
        }

        // Check if message is incoming and currently viewed in active conversation
        const isCurrentlyViewed = !data.outgoing && (resolvedKey === selectedPeerId || targetConvKey === selectedPeerId);
        const incomingStatus = isCurrentlyViewed ? 'READ' : (data.status || 'DELIVERED');

        if (isCurrentlyViewed && selectedPeerId) {
          messengerApi.markAsRead(selectedPeerId).catch(() => {});
        }

        const incomingFormatted: Message = {
          id: data.id || `msg-${Date.now()}-${Math.random().toString(36).substring(7)}`,
          from: data.from,
          to: data.to,
          body: data.body,
          timestamp: data.timestamp || Date.now(),
          outgoing: !!data.outgoing,
          status: incomingStatus,
          errorMessage: data.errorMessage,
        };

        const list = prev[resolvedKey] || [];
        // Robust deduplication: check matching ID or matching (outgoing, body, close timestamp)
        const existingIdx = list.findIndex(
          (m) =>
            m.id === incomingFormatted.id ||
            (m.outgoing === incomingFormatted.outgoing &&
              m.body === incomingFormatted.body &&
              Math.abs(m.timestamp - incomingFormatted.timestamp) < 15000)
        );

        if (existingIdx !== -1) {
          const updated = [...list];
          const curr = updated[existingIdx];
          const proposedStatus = isCurrentlyViewed
            ? 'READ'
            : (incomingFormatted.status || curr.status || 'DELIVERED');
          const finalStatus = canTransitionStatus(curr.status, proposedStatus)
            ? proposedStatus
            : curr.status;

          updated[existingIdx] = {
            ...curr,
            ...incomingFormatted,
            id: incomingFormatted.id || curr.id,
            status: finalStatus,
            errorMessage: finalStatus === 'FAILED' ? (incomingFormatted.errorMessage || curr.errorMessage) : undefined,
          };
          return {
            ...prev,
            [resolvedKey]: updated,
          };
        }

        return {
          ...prev,
          [resolvedKey]: [...list, incomingFormatted],
        };
      });

      // Clear any typing indicator for this sender immediately upon receiving message
      if (!data.outgoing) {
        const senderKeys = [data.senderPeerId, data.from, targetConvKey, resolvedKey].filter(Boolean);
        setTypingPeers((prev) => {
          const next = new Map(prev);
          senderKeys.forEach((k) => next.delete(k));
          return next;
        });
      }
    };

    const unsubMsg = messengerSocket.on('message', handleIncomingMessage);
    const unsubCleared = messengerSocket.on('messages_cleared', (data: any) => {
      const peerKey = data?.peerId;
      if (peerKey) {
        setMessages((prev) => {
          const next = { ...prev };
          delete next[peerKey];
          const prefix = peerKey.split(':')[0];
          for (const k of Object.keys(next)) {
            if (k === peerKey || (prefix && (k.startsWith(prefix) || prefix.startsWith(k)))) {
              delete next[k];
            }
          }
          return next;
        });
        try {
          const saved = localStorage.getItem('lan_messenger_persisted_messages');
          if (saved) {
            const parsed = JSON.parse(saved);
            delete parsed[peerKey];
            const prefix = peerKey.split(':')[0];
            for (const k of Object.keys(parsed)) {
              if (k === peerKey || (prefix && (k.startsWith(prefix) || prefix.startsWith(k)))) {
                delete parsed[k];
              }
            }
            localStorage.setItem('lan_messenger_persisted_messages', JSON.stringify(parsed));
          }
        } catch {}
      }
    });

    return () => {
      unsubscribeTyping();
      unsubMsg();
      unsubCleared();
      // Clean up all pending debounce timers
      peerTypingTimersRef.current.forEach((t) => clearTimeout(t));
      peerTypingTimersRef.current.clear();
      if (myTypingDebounceTimerRef.current) {
        clearTimeout(myTypingDebounceTimerRef.current);
      }
    };
  }, [myDisplayName, myProfile.displayName, myProfile.hostname, myProfile.ipAddress, peers, selectedPeerId]);

  // Self peer representation (always ONLINE as requested)
  const selfPeer: Peer = useMemo(() => ({
    id: 'self-station',
    displayName: myDisplayName || myProfile.hostname || 'My Device',
    hostname: myProfile.hostname || 'DESKTOP-LAN',
    ipAddress: myProfile.ipAddress || '127.0.0.1',
    tcpPort: myProfile.tcpPort || CONFIG.tcpMessagePort,
    status: 'ONLINE',
    lastSeenEpochMs: Date.now(),
    deviceType: 'desktop',
  }), [myDisplayName, myProfile.hostname, myProfile.ipAddress, myProfile.tcpPort]);

  // Keep selectedPeerId valid when peers list updates (matching by ID or IP address)
  useEffect(() => {
    if (selectedPeerId && selectedPeerId !== 'self-station') {
      const exists = peers.some(
        (p) => p.id === selectedPeerId || p.ipAddress === selectedPeerId.split(':')[0]
      );
      if (!exists && peers.length > 0) {
        // If peer is temporarily absent during refresh, don't drop selection immediately
      }
    }
  }, [peers, selectedPeerId]);

  const [messages, setMessages] = useState<Record<string, Message[]>>(() => {
    try {
      const saved = localStorage.getItem('lan_messenger_persisted_messages');
      if (saved) {
        return JSON.parse(saved);
      }
    } catch {}
    return {};
  });

  // Persist messages so failed and sending states survive app restarts
  useEffect(() => {
    try {
      localStorage.setItem('lan_messenger_persisted_messages', JSON.stringify(messages));
    } catch {}
  }, [messages]);

  // Marks a conversation as read locally and communicates with the backend
  const markLocalConversationAsRead = useCallback((peerId: string) => {
    if (!peerId) return;
    setMessages((prev) => {
      let targetKey = peerId;
      for (const k of Object.keys(prev)) {
        if (k === peerId || (peerId.includes(':') && k.startsWith(peerId.split(':')[0]))) {
          targetKey = k;
          break;
        }
      }
      const list = prev[targetKey];
      if (!list) return prev;
      const hasUnread = list.some((m) => !m.outgoing && m.status !== 'READ');
      if (!hasUnread) return prev;
      return {
        ...prev,
        [targetKey]: list.map((m) => (!m.outgoing && m.status !== 'READ' ? { ...m, status: 'READ' } : m)),
      };
    });
    messengerApi.markAsRead(peerId).catch(() => {});
  }, []);

  useEffect(() => {
    if (selectedPeerId && selectedPeerId !== 'self-station') {
      markLocalConversationAsRead(selectedPeerId);
    }
  }, [selectedPeerId, markLocalConversationAsRead]);

  // Sync conversation history when selecting a peer and run periodic sync for the active chat
  useEffect(() => {
    if (!selectedPeerId || selectedPeerId === 'self-station') return;
    let isCancelled = false;

    // Requirement 4: Pre-warm TCP connection in background when chat is opened
    messengerApi.prewarmPeer(selectedPeerId);

    const syncActiveConversation = async () => {
      try {
        const history = await messengerApi.getConversation(selectedPeerId);
        if (!isCancelled && Array.isArray(history) && history.length > 0) {
          setMessages((prev) => {
            const currentList = prev[selectedPeerId] || [];
            const resultList = [...currentList];

            history.forEach((h: any) => {
              const formatted: Message = {
                id: h.id,
                seq: h.seq,
                localReceiveTimestamp: h.localReceiveTimestamp,
                from: h.from,
                to: h.to,
                body: h.body,
                timestamp: h.timestamp,
                outgoing: !!h.outgoing,
                status: !h.outgoing ? 'READ' : (h.status || 'DELIVERED'),
                errorMessage: h.errorMessage,
              };

              const existingIdx = resultList.findIndex(
                (m) =>
                  m.id === formatted.id ||
                  (m.outgoing === formatted.outgoing &&
                    m.body === formatted.body &&
                    Math.abs(m.timestamp - formatted.timestamp) < 15000)
              );

              if (existingIdx !== -1) {
                const curr = resultList[existingIdx];
                const proposedStatus = formatted.status || curr.status || 'DELIVERED';
                const finalStatus = canTransitionStatus(curr.status, proposedStatus)
                  ? proposedStatus
                  : curr.status;

                resultList[existingIdx] = {
                  ...curr,
                  ...formatted,
                  id: formatted.id,
                  status: finalStatus,
                  errorMessage: finalStatus === 'FAILED' ? (formatted.errorMessage || curr.errorMessage) : undefined,
                };
              } else {
                resultList.push(formatted);
              }
            });

            // Requirement 9 & 10: Sort conversation deterministically by sender sequence and local arrival time
            resultList.sort((a, b) => {
              if (a.from === b.from && a.seq && b.seq) {
                return a.seq - b.seq;
              }
              const timeA = (!a.outgoing && a.localReceiveTimestamp) ? a.localReceiveTimestamp : a.timestamp;
              const timeB = (!b.outgoing && b.localReceiveTimestamp) ? b.localReceiveTimestamp : b.timestamp;
              if (timeA !== timeB) return timeA - timeB;
              return (a.seq || 0) - (b.seq || 0);
            });
            return {
              ...prev,
              [selectedPeerId]: resultList,
            };
          });
        }
      } catch {}
    };

    syncActiveConversation();

    const onReconnect = () => syncActiveConversation();
    const onFocus = () => syncActiveConversation();

    if (typeof window !== 'undefined') {
      window.addEventListener('lan_socket_reconnected', onReconnect);
      window.addEventListener('focus', onFocus);
    }

    // Secondary safety-net polling capped at 2 seconds
    const interval = setInterval(() => {
      syncActiveConversation();
    }, 2000);

    return () => {
      isCancelled = true;
      clearInterval(interval);
      if (typeof window !== 'undefined') {
        window.removeEventListener('lan_socket_reconnected', onReconnect);
        window.removeEventListener('focus', onFocus);
      }
    };
  }, [selectedPeerId]);
  const [sharedFiles, setSharedFiles] = useState<SharedFile[]>([]);

  const isActuallyConnected =
    (myProfile.ipAddress && myProfile.ipAddress !== '127.0.0.1') || networkStatus === 'ACTIVE';

  const selectedPeer =
    selectedPeerId === 'self-station'
      ? selfPeer
      : peers.find((p) => p.id === selectedPeerId) || null;

  // Helper to determine if a peer represents the local machine
  const isPeerSelf = useCallback(
    (p: Peer) => {
      if (p.id === 'self-station') return true;
      if (myProfile.ipAddress && p.ipAddress === myProfile.ipAddress) return true;
      if (myProfile.hostname && p.hostname === myProfile.hostname && p.ipAddress === myProfile.ipAddress) return true;
      if (p.ipAddress === '127.0.0.1' || p.ipAddress === 'localhost') return true;
      return false;
    },
    [myProfile.ipAddress, myProfile.hostname]
  );

  // Online count of remote devices only (never counting self station)
  const onlineRemotePeersCount = useMemo(() => {
    return peers.filter((p) => p.status === 'ONLINE' && !isPeerSelf(p)).length;
  }, [peers, isPeerSelf]);

  // Compute unread counts (only incoming messages where status !== 'READ')
  const peerUnreadCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    Object.keys(messages).forEach((peerId) => {
      const pMsgs = messages[peerId] || [];
      counts[peerId] = pMsgs.filter((m) => !m.outgoing && m.status !== 'READ').length;
    });
    return counts;
  }, [messages]);

  const totalUnreadCount = useMemo(() => {
    return Object.values(peerUnreadCounts).reduce((acc, count) => acc + count, 0);
  }, [peerUnreadCounts]);

  // Filter peers based on search query and active WhatsApp-style chip filter
  const filteredPeers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    const remotePeers = peers.filter((p) => {
      // Exclude own machine from remote chat list
      if (isPeerSelf(p)) return false;

      const matchesSearch =
        !q ||
        p.displayName.toLowerCase().includes(q) ||
        (p.hostname && p.hostname.toLowerCase().includes(q)) ||
        p.ipAddress.includes(q);

      if (!matchesSearch) return false;

      if (chatFilter === 'favorites') {
        return favoritePeerIds.includes(p.id);
      }
      if (chatFilter === 'online') {
        return p.status === 'ONLINE';
      }
      if (chatFilter === 'unread') {
        const count = peerUnreadCounts[p.id] || 0;
        return count > 0;
      }
      return true;
    });

    // Requirement: Never list own machine in peers list
    return remotePeers;
  }, [peers, searchQuery, chatFilter, favoritePeerIds, messages, isPeerSelf, peerUnreadCounts]);

  // Per-message in-flight cancellation map (keyed by messageId)
  const activeSendAbortsRef = useRef<Record<string, AbortController>>({});
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isClearChatModalOpen, setIsClearChatModalOpen] = useState(false);
  const [sendingMsgId, setSendingMsgId] = useState<string | null>(null);

  // Requirement 10: Process Working Set and Memory Breakdown State
  interface ProcessMetricItem {
    pid: number;
    type: string;
    workingSetMB: number;
    peakWorkingSetMB: number;
    cpuPercent: number;
  }

  interface ProcessMetricsData {
    totalRAMMB: number;
    electronTotalMB: number;
    backendRAMMB: number;
    backendGoroutines?: number;
    processes: ProcessMetricItem[];
    backgroundThrottling: boolean;
    windowDestroyedInTray: boolean;
  }

  const [processMetrics, setProcessMetrics] = useState<ProcessMetricsData | null>(null);
  const [isLoadingMetrics, setIsLoadingMetrics] = useState<boolean>(false);
  const [isWindowHidden, setIsWindowHidden] = useState<boolean>(false);

  useEffect(() => {
    const handleVisibility = () => {
      setIsWindowHidden(document.hidden || document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', () => {
      if (document.hidden) setIsWindowHidden(true);
    });
    window.addEventListener('focus', () => setIsWindowHidden(false));
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  const fetchProcessMetrics = useCallback(async () => {
    setIsLoadingMetrics(true);
    try {
      if (typeof window !== 'undefined' && (window as any).electronAPI?.getProcessMetrics) {
        const data = await (window as any).electronAPI.getProcessMetrics();
        if (data) {
          setProcessMetrics(data);
          setIsLoadingMetrics(false);
          return;
        }
      }

      // In-browser preview fallback with realistic numbers
      const perfMem = (performance as any)?.memory;
      const browserHeapMB = perfMem ? +(perfMem.usedJSHeapSize / (1024 * 1024)).toFixed(1) : 48.2;
      setProcessMetrics({
        totalRAMMB: +(browserHeapMB + 38.4 + 45.2 + 18.1 + 18.2).toFixed(1),
        electronTotalMB: +(browserHeapMB + 38.4 + 45.2 + 18.1).toFixed(1),
        backendRAMMB: 18.2,
        backendGoroutines: 12,
        processes: [
          { pid: 1420, type: 'Main Process (Electron/Node)', workingSetMB: 38.4, peakWorkingSetMB: 44.1, cpuPercent: 0.1 },
          { pid: 1421, type: 'Renderer Process (UI Window)', workingSetMB: browserHeapMB, peakWorkingSetMB: +(browserHeapMB * 1.3).toFixed(1), cpuPercent: 0.6 },
          { pid: 1422, type: 'GPU Process (Compositor)', workingSetMB: 45.2, peakWorkingSetMB: 62.0, cpuPercent: 0.2 },
          { pid: 1423, type: 'Utility Process (Network/Audio)', workingSetMB: 18.1, peakWorkingSetMB: 22.4, cpuPercent: 0.0 },
          { pid: 1424, type: 'Go Backend (messenger-backend.exe)', workingSetMB: 18.2, peakWorkingSetMB: 21.4, cpuPercent: 0.1 },
        ],
        backgroundThrottling: false,
        windowDestroyedInTray: false,
      });
    } catch {
    } finally {
      setIsLoadingMetrics(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'diagnostics') {
      fetchProcessMetrics();
      const interval = setInterval(fetchProcessMetrics, 4000);
      return () => clearInterval(interval);
    }
  }, [activeTab, fetchProcessMetrics]);

  // Requirement 2f: Tray memory reclaim delay setting (30s / 60s / 5min / never)
  const [trayMemoryReclaimDelay, setTrayMemoryReclaimDelay] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('lan_tray_memory_reclaim_delay');
      if (saved !== null) return parseInt(saved, 10);
    } catch {}
    return 60000; // default 60 seconds
  });

  const updateTrayMemoryReclaim = (delayMs: number) => {
    setTrayMemoryReclaimDelay(delayMs);
    try {
      localStorage.setItem('lan_tray_memory_reclaim_delay', delayMs.toString());
    } catch {}
    if (typeof window !== 'undefined' && (window as any).electronAPI?.setTrayMemoryReclaim) {
      (window as any).electronAPI.setTrayMemoryReclaim(delayMs);
    }
  };

  // Requirement 2d: Zero-race check for pending chat on window creation/recreation
  useEffect(() => {
    if (typeof window !== 'undefined' && (window as any).electronAPI?.getPendingChat) {
      (window as any).electronAPI.getPendingChat().then((peerId: string | null) => {
        if (peerId) {
          setSelectedPeerId(peerId);
        }
      });
    }
    // Also sync initial reclaim delay with main process
    if (typeof window !== 'undefined' && (window as any).electronAPI?.setTrayMemoryReclaim) {
      (window as any).electronAPI.setTrayMemoryReclaim(trayMemoryReclaimDelay);
    }
  }, [trayMemoryReclaimDelay]);

  const [sendErrorNotice, setSendErrorNotice] = useState<{
    peerId: string;
    message: string;
    targetPeer?: Peer;
    rawError?: string;
  } | null>(null);

  // Peer Connection Diagnostic Modal State
  const [diagnosePeerModal, setDiagnosePeerModal] = useState<Peer | null>(null);
  const [isProbingPeer, setIsProbingPeer] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    success: boolean;
    host: string;
    port: number;
    latencyMs?: number;
    error?: string | null;
    code?: string;
    message?: string;
    localIp?: string;
    subnetMatch?: boolean;
  } | null>(null);
  const [copiedDiagCommand, setCopiedDiagCommand] = useState(false);
  const [copiedTestNetCommand, setCopiedTestNetCommand] = useState(false);

  const handleRunPeerDiagnostic = async (targetPeer: Peer) => {
    setDiagnosePeerModal(targetPeer);
    setIsProbingPeer(true);
    setProbeResult(null);
    setCopiedDiagCommand(false);
    setCopiedTestNetCommand(false);

    try {
      const targetPort = targetPeer.tcpPort || CONFIG.tcpMessagePort;
      const res = await messengerApi.probePeer(targetPeer.ipAddress, targetPort);

      const localIp = myProfile.ipAddress || '127.0.0.1';
      const targetIp = targetPeer.ipAddress;
      const localSubnet = localIp.split('.').slice(0, 3).join('.');
      const targetSubnet = targetIp.split('.').slice(0, 3).join('.');
      const subnetMatch =
        localIp !== '127.0.0.1' && targetIp !== '127.0.0.1' && localSubnet === targetSubnet;

      setProbeResult({
        ...res,
        localIp,
        subnetMatch,
      });
    } catch (err: any) {
      setProbeResult({
        success: false,
        host: targetPeer.ipAddress,
        port: targetPeer.tcpPort || CONFIG.tcpMessagePort,
        error: err?.message || 'Probe execution failed',
        localIp: myProfile.ipAddress,
        subnetMatch: false,
      });
    } finally {
      setIsProbingPeer(false);
    }
  };

  const handleCancelMessage = useCallback((peerId: string, messageId: string) => {
    if (activeSendAbortsRef.current[messageId]) {
      activeSendAbortsRef.current[messageId].abort('Cancelled by user');
      delete activeSendAbortsRef.current[messageId];
    }
    setSendingMsgId((curr) => (curr === messageId ? null : curr));
    setMessages((prev) => {
      const list = prev[peerId] || [];
      return {
        ...prev,
        [peerId]: list.filter((m) => m.id !== messageId),
      };
    });
  }, []);

  const handleDeleteMessage = useCallback((peerId: string, messageId: string) => {
    if (activeSendAbortsRef.current[messageId]) {
      activeSendAbortsRef.current[messageId].abort('Deleted by user');
      delete activeSendAbortsRef.current[messageId];
    }
    setSendingMsgId((curr) => (curr === messageId ? null : curr));
    setMessages((prev) => {
      const list = prev[peerId] || [];
      return {
        ...prev,
        [peerId]: list.filter((m) => m.id !== messageId),
      };
    });
  }, []);

  const updateMessageStatus = useCallback((
    peerId: string,
    messageId: string,
    nextStatus: Message['status'],
    errorMessage?: string
  ) => {
    setMessages((prev) => {
      const list = prev[peerId] || [];
      const idx = list.findIndex((m) => m.id === messageId);
      if (idx === -1) return prev;

      const currentMsg = list[idx];
      if (!canTransitionStatus(currentMsg.status, nextStatus)) {
        return prev;
      }

      const updated = [...list];
      updated[idx] = {
        ...currentMsg,
        status: nextStatus,
        errorMessage: nextStatus === 'FAILED' ? (errorMessage || currentMsg.errorMessage || 'Failed to deliver') : undefined,
      };

      return {
        ...prev,
        [peerId]: updated,
      };
    });
  }, []);

  const dispatchSendMessage = useCallback(async (
    targetId: string,
    messageId: string,
    text: string,
    timestamp: number
  ) => {
    const abortController = new AbortController();
    activeSendAbortsRef.current[messageId] = abortController;
    setSendingMsgId(messageId);

    try {
      const response = await messengerApi.sendMessage(
        {
          id: messageId,
          targetPeerId: targetId,
          body: text,
          type: 'text',
        },
        abortController.signal,
        4500
      );

      const isDelivered = response && response.status !== 'FAILED';
      const failReason = response?.errorMessage || `Delivery failed: Target peer at ${targetId} is unreachable.`;

      if (!isDelivered) {
        // When sending to an unreachable machine, immediately mark peer as OFFLINE
        setPeers((prev) =>
          prev.map((p) =>
            p.id === targetId || p.ipAddress === targetId.split(':')[0]
              ? { ...p, status: 'OFFLINE' }
              : p
          )
        );
      }

      updateMessageStatus(
        targetId,
        messageId,
        isDelivered ? 'DELIVERED' : 'FAILED',
        isDelivered ? undefined : failReason
      );
    } catch (err: any) {
      if (abortController.signal.aborted) {
        // Message was cancelled by user
        return;
      }
      // When message delivery fails, immediately mark peer as OFFLINE
      setPeers((prev) =>
        prev.map((p) =>
          p.id === targetId || p.ipAddress === targetId.split(':')[0]
            ? { ...p, status: 'OFFLINE' }
            : p
        )
      );
      const detailedError = err?.message || 'Network delivery timed out';
      updateMessageStatus(targetId, messageId, 'FAILED', `Delivery Failed: ${detailedError}`);
    } finally {
      delete activeSendAbortsRef.current[messageId];
      setSendingMsgId((curr) => (curr === messageId ? null : curr));
    }
  }, [updateMessageStatus]);

  const handleRetryMessage = useCallback((peerId: string, msg: Message) => {
    // Transition back to SENDING with the SAME ID on manual user click only (NO auto-retry)
    setMessages((prev) => {
      const list = prev[peerId] || [];
      return {
        ...prev,
        [peerId]: list.map((m) =>
          m.id === msg.id ? { ...m, status: 'SENDING', errorMessage: undefined } : m
        ),
      };
    });

    // Dispatch sending again with same message ID
    dispatchSendMessage(peerId, msg.id, msg.body, msg.timestamp);
  }, [dispatchSendMessage]);

  const handleConfirmClearChat = useCallback(async (scope: 'me' | 'everyone') => {
    if (!selectedPeerId) return;
    const targetId = selectedPeerId;

    // 1. Immediately delete locally from React state
    setMessages((prev) => {
      const next = { ...prev };
      delete next[targetId];
      const prefix = targetId.split(':')[0];
      for (const k of Object.keys(next)) {
        if (k === targetId || (prefix && (k.startsWith(prefix) || prefix.startsWith(k)))) {
          delete next[k];
        }
      }
      return next;
    });

    // 2. Clear persisted localStorage
    try {
      const saved = localStorage.getItem('lan_messenger_persisted_messages');
      if (saved) {
        const parsed = JSON.parse(saved);
        delete parsed[targetId];
        const prefix = targetId.split(':')[0];
        for (const k of Object.keys(parsed)) {
          if (k === targetId || (prefix && (k.startsWith(prefix) || prefix.startsWith(k)))) {
            delete parsed[k];
          }
        }
        localStorage.setItem('lan_messenger_persisted_messages', JSON.stringify(parsed));
      }
    } catch {}

    // 3. Close modal
    setIsClearChatModalOpen(false);

    // 4. Call backend
    try {
      await messengerApi.clearConversation(targetId, scope);
    } catch (e) {
      console.warn('[ClearChat] Backend clear notice:', e);
    }
  }, [selectedPeerId]);

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInputText(val);

    if (!selectedPeerId) return;

    const myId = myDisplayName || myProfile.displayName || myProfile.ipAddress || 'self-station';

    if (val.trim().length > 0) {
      // Emit 'typing' event through socket whenever textarea has content
      if (!isLocallyTypingRef.current) {
        isLocallyTypingRef.current = true;
        messengerSocket.emit('typing', {
          peerId: myId,
          from: myDisplayName || myProfile.displayName,
          targetPeerId: selectedPeerId,
          isTyping: true,
        });
        messengerApi.sendTypingStatus(selectedPeerId, true);
      }

      // 2-second debounce for clearing the indicator
      if (myTypingDebounceTimerRef.current) {
        clearTimeout(myTypingDebounceTimerRef.current);
      }
      myTypingDebounceTimerRef.current = setTimeout(() => {
        isLocallyTypingRef.current = false;
        messengerSocket.emit('typing', {
          peerId: myId,
          from: myDisplayName || myProfile.displayName,
          targetPeerId: selectedPeerId,
          isTyping: false,
        });
        messengerApi.sendTypingStatus(selectedPeerId, false);
      }, 2000);
    } else {
      // When textarea is cleared, immediately clear indicator
      if (isLocallyTypingRef.current) {
        isLocallyTypingRef.current = false;
        if (myTypingDebounceTimerRef.current) {
          clearTimeout(myTypingDebounceTimerRef.current);
          myTypingDebounceTimerRef.current = null;
        }
        messengerSocket.emit('typing', {
          peerId: myId,
          from: myDisplayName || myProfile.displayName,
          targetPeerId: selectedPeerId,
          isTyping: false,
        });
        messengerApi.sendTypingStatus(selectedPeerId, false);
      }
    }
  };

  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || !selectedPeerId) return;
    if (inputText.length > 20000) return;

    const currentText = inputText.trim();
    const targetId = selectedPeerId;

    // Reset input immediately and keep focus in input within < 50ms
    setInputText('');
    if (textareaRef.current) {
      textareaRef.current.focus();
    }

    // Immediately clear local typing debounce and broadcast stopped typing
    if (myTypingDebounceTimerRef.current) {
      clearTimeout(myTypingDebounceTimerRef.current);
      myTypingDebounceTimerRef.current = null;
    }
    if (isLocallyTypingRef.current) {
      isLocallyTypingRef.current = false;
      const myId = myDisplayName || myProfile.displayName || myProfile.ipAddress || 'self-station';
      messengerSocket.emit('typing', {
        peerId: myId,
        from: myDisplayName || myProfile.displayName,
        targetPeerId: targetId,
        isTyping: false,
      });
      messengerApi.sendTypingStatus(targetId, false);
    }

    const stableId = 'msg-' + Date.now() + '-' + Math.random().toString(36).substring(2, 9);
    const newMsg: Message = {
      id: stableId,
      from: 'me',
      to: targetId,
      body: currentText,
      timestamp: Date.now(),
      outgoing: true,
      status: targetId === 'self-station' ? 'DELIVERED' : 'SENDING',
    };

    setMessages((prev) => ({
      ...prev,
      [targetId]: [...(prev[targetId] || []), newMsg],
    }));

    if (targetId === 'self-station') {
      return;
    }

    // Fire network dispatch in background without awaiting or blocking the composer
    dispatchSendMessage(targetId, stableId, currentText, newMsg.timestamp);
  };

  const handleAddManualPeer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanIp = manualIp.trim();
    if (!cleanIp) return;

    const port = parseInt(manualPort, 10) || CONFIG.tcpMessagePort;
    const peerId = `${cleanIp}:${port}`;
    const newPeer: Peer = {
      id: peerId,
      displayName: manualName.trim() || `Device-${cleanIp}`,
      ipAddress: cleanIp,
      tcpPort: port,
      status: 'ONLINE',
      lastSeenEpochMs: Date.now(),
      deviceType: 'laptop',
    };

    setPeers((prev) => [newPeer, ...prev.filter((p) => p.id !== peerId)]);
    setSelectedPeerId(peerId);
    setManualIp('');
    setManualName('');
    setIsAddPeerOpen(false);
    setActiveTab('chats');

    // Register on backend with fail-safe timeout
    try {
      await messengerApi.addManualPeer(cleanIp, newPeer.displayName, port);
    } catch (err) {
      console.warn('[AddManualPeer] Backend manual registration notice:', err);
    }
  };

  const handleCopyIp = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const cleanIp = myProfile.ipAddress || '127.0.0.1';
    const port = myProfile.tcpPort || CONFIG.tcpMessagePort;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(`${cleanIp}:${port}`);
    }
    setCopiedIp(true);
    setTimeout(() => setCopiedIp(false), 2000);
  };

  const handleRefreshDiscovery = async () => {
    setIsRefreshing(true);
    try {
      await messengerApi.rescanPeers();
    } catch (err) {
      console.warn('[RefreshDiscovery] Rescan notice:', err);
    }
    handleRefreshNetwork();
    setTimeout(() => {
      setIsRefreshing(false);
    }, 800);
  };

  const isLight = themeMode === 'light';

  // Group messages by day
  const getDayLabel = (epoch: number) => {
    const d = new Date(epoch);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return 'Today';
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  };

  // Requirement 11: Message list windowing / virtualization (latest N messages per chat)
  const [visibleMessageCount, setVisibleMessageCount] = useState<number>(60);
  useEffect(() => {
    setVisibleMessageCount(60);
  }, [selectedPeerId]);

  const rawMessages = selectedPeer ? messages[selectedPeer.id] || [] : [];
  const totalMessagesCount = rawMessages.length;
  const hasOlderMessages = totalMessagesCount > visibleMessageCount;
  const displayedMessages = useMemo(() => {
    return hasOlderMessages ? rawMessages.slice(totalMessagesCount - visibleMessageCount) : rawMessages;
  }, [rawMessages, hasOlderMessages, totalMessagesCount, visibleMessageCount]);

  const dayGroups: { label: string; msgs: Message[] }[] = [];
  displayedMessages.forEach((m) => {
    const label = getDayLabel(m.timestamp);
    const last = dayGroups[dayGroups.length - 1];
    if (last && last.label === label) {
      last.msgs.push(m);
    } else {
      dayGroups.push({ label, msgs: [m] });
    }
  });

  const chatScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [rawMessages.length, selectedPeerId]);

  return (
    <div
      className={`relative flex flex-col h-full w-full min-h-0 min-w-0 flex-1 font-sans antialiased overflow-hidden select-none transition-colors duration-300 ${
        isLight
          ? 'bg-slate-100/90 text-slate-900'
          : 'bg-[#0a0f1d] text-slate-100'
      }`}
    >
      {/* Ambient background glow orbs for authentic glassmorphism refraction */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div
          className={`absolute -top-32 -left-32 w-[550px] h-[550px] rounded-full blur-[130px] transition-all duration-700 ${
            isLight ? 'bg-teal-300/40' : 'bg-teal-500/15'
          }`}
        />
        <div
          className={`absolute -bottom-32 -right-32 w-[600px] h-[600px] rounded-full blur-[140px] transition-all duration-700 ${
            isLight ? 'bg-emerald-300/35' : 'bg-cyan-500/15'
          }`}
        />
        <div
          className={`absolute top-1/3 left-1/2 -translate-x-1/2 w-[450px] h-[450px] rounded-full blur-[160px] transition-all duration-700 ${
            isLight ? 'bg-sky-200/40' : 'bg-indigo-600/10'
          }`}
        />
      </div>

      {/* 1. GLASS TOP HEADER */}
      <header
        className={`relative z-10 h-13 px-4 flex items-center justify-between shrink-0 select-none transition-colors duration-200 border-b backdrop-blur-2xl ${
          isLight
            ? 'bg-white/70 border-slate-200/80 shadow-xs'
            : 'bg-slate-950/60 border-white/10 shadow-lg shadow-black/20'
        }`}
      >
        {/* Left: Branding */}
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-teal-500 to-emerald-400 flex items-center justify-center text-slate-950 font-extrabold text-sm shadow-md shadow-emerald-500/20 font-sans">
            <MessageSquare className="w-4 h-4 fill-slate-950 text-slate-950" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className={`font-bold text-sm tracking-tight font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
              {CONFIG.appName}
            </span>
            <span className="text-[10px] font-mono text-emerald-500/90 dark:text-emerald-400 font-semibold tracking-wider">
              LAN P2P
            </span>
          </div>
        </div>

        {/* Right: Quick Global Actions */}
        <div className="flex items-center gap-2">
          {/* Enhanced Scan / Refresh network button with interactive tooltip */}
          <div className="relative group">
            <button
              onClick={handleRefreshDiscovery}
              disabled={isRefreshing}
              aria-label="Scan local network for devices"
              className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 cursor-pointer backdrop-blur-md active:scale-95 ${
                isRefreshing
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 ring-2 ring-emerald-500/20'
                  : isLight
                  ? 'bg-white/80 hover:bg-white text-slate-700 hover:text-slate-950 border border-slate-200/90 shadow-xs'
                  : 'bg-slate-800/60 hover:bg-slate-800/90 text-slate-200 hover:text-white border border-white/10 hover:border-white/20'
              }`}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 transition-transform duration-300 ${
                  isRefreshing
                    ? 'animate-spin text-emerald-400'
                    : 'text-slate-400 group-hover:text-emerald-400 group-hover:rotate-90'
                }`}
              />
              <span className="hidden sm:inline font-sans text-[11px] font-semibold tracking-tight">
                {isRefreshing ? 'Scanning...' : 'Scan LAN'}
              </span>
            </button>

            {/* Custom Enhanced Tooltip */}
            <div className="pointer-events-none absolute -bottom-10 right-0 z-50 flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-950/90 text-white text-[11px] font-sans font-medium whitespace-nowrap shadow-xl border border-white/10 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 backdrop-blur-md">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>{isRefreshing ? 'Scanning LAN for devices...' : 'Rescan local network for devices'}</span>
              <span className="text-[10px] text-slate-400 font-mono pl-1 border-l border-white/10">UDP {CONFIG.udpDiscoveryPort}</span>
              <div className="absolute -top-1 right-3.5 w-2 h-2 bg-slate-950/90 rotate-45 border-l border-t border-white/10" />
            </div>
          </div>

          {/* Theme Toggle Button */}
          <div className="relative group">
            <button
              onClick={() => setThemeMode(isLight ? 'dark' : 'light')}
              aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              className={`p-2 rounded-xl text-xs transition-all duration-200 cursor-pointer backdrop-blur-md active:scale-95 ${
                isLight
                  ? 'bg-white/80 hover:bg-white text-slate-700 border border-slate-200/90 shadow-xs'
                  : 'bg-slate-800/60 hover:bg-slate-800/90 text-slate-300 border border-white/10'
              }`}
            >
              {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-amber-300" />}
            </button>

            {/* Tooltip for Theme */}
            <div className="pointer-events-none absolute -bottom-9 right-0 z-50 px-2 py-0.5 rounded-lg bg-slate-950/90 text-white text-[10px] font-sans whitespace-nowrap shadow-xl border border-white/10 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 backdrop-blur-md">
              {isLight ? 'Dark Mode' : 'Light Mode'}
            </div>
          </div>
        </div>
      </header>

      {/* 2. MAIN APPLICATION WORKSPACE */}
      <div className="relative z-10 flex flex-1 overflow-hidden">
        {/* Glass Navigation Rail */}
        <nav
          className={`w-16 border-r flex flex-col items-center py-3.5 justify-between shrink-0 select-none z-10 transition-colors duration-200 backdrop-blur-2xl ${
            isLight
              ? 'bg-white/60 border-slate-200/70'
              : 'bg-slate-950/50 border-white/10'
          }`}
        >
          {/* Top Icons: Chats & Network */}
          <div className="flex flex-col items-center gap-3 w-full">
            {/* Chats Tab */}
            <button
              onClick={() => setActiveTab('chats')}
              title="Chats"
              className={`w-10 h-10 flex items-center justify-center transition-all duration-200 cursor-pointer relative group ${
                activeTab === 'chats'
                  ? 'rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 text-slate-950 shadow-md shadow-emerald-500/25 ring-2 ring-emerald-400/40 scale-105 font-bold'
                  : `rounded-xl ${
                      isLight
                        ? 'text-slate-600 hover:bg-white/80 hover:text-slate-900 border border-transparent hover:border-slate-200/60 hover:shadow-xs'
                        : 'text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent hover:border-white/10'
                    }`
              }`}
            >
              <MessageSquare className="w-4.5 h-4.5" />
              {totalUnreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-[9px] font-bold text-white flex items-center justify-center shadow-sm shadow-emerald-500/40">
                  {totalUnreadCount}
                </span>
              )}
            </button>

            {/* Network Diagnostics Tab */}
            <button
              onClick={() => setActiveTab('diagnostics')}
              title="Network Diagnostics & Topology"
              className={`w-10 h-10 flex items-center justify-center transition-all duration-200 cursor-pointer relative group ${
                activeTab === 'diagnostics'
                  ? 'rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 text-slate-950 shadow-md shadow-emerald-500/25 ring-2 ring-emerald-400/40 scale-105 font-bold'
                  : `rounded-xl ${
                      isLight
                        ? 'text-slate-600 hover:bg-white/80 hover:text-slate-900 border border-transparent hover:border-slate-200/60 hover:shadow-xs'
                        : 'text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent hover:border-white/10'
                    }`
              }`}
            >
              <Activity className="w-4.5 h-4.5" />
            </button>
          </div>

          {/* Bottom Icons: Media & Files above Settings & Profile */}
          <div className="flex flex-col items-center gap-3 w-full">
            {/* Media Part / Files */}
            <button
              onClick={() => setActiveTab('files')}
              title="Shared Media & Files"
              className={`w-10 h-10 flex items-center justify-center transition-all duration-200 cursor-pointer relative group ${
                activeTab === 'files'
                  ? 'rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 text-slate-950 shadow-md shadow-emerald-500/25 ring-2 ring-emerald-400/40 scale-105 font-bold'
                  : `rounded-xl ${
                      isLight
                        ? 'text-slate-600 hover:bg-white/80 hover:text-slate-900 border border-transparent hover:border-slate-200/60 hover:shadow-xs'
                        : 'text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent hover:border-white/10'
                    }`
              }`}
            >
              <FolderUp className="w-4.5 h-4.5" />
            </button>

            {/* Settings Tab */}
            <button
              onClick={() => {
                setIsSettingsOpen(true);
                setSettingsSubView('main');
              }}
              title="Settings"
              className={`w-10 h-10 flex items-center justify-center transition-all duration-200 cursor-pointer ${
                isSettingsOpen
                  ? 'rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 text-slate-950 shadow-md shadow-emerald-500/25 ring-2 ring-emerald-400/40 scale-105 font-bold'
                  : `rounded-xl ${
                      isLight
                        ? 'text-slate-600 hover:bg-white/80 hover:text-slate-900 border border-transparent hover:border-slate-200/60 hover:shadow-xs'
                        : 'text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent hover:border-white/10'
                    }`
              }`}
            >
              <Settings className="w-4.5 h-4.5" />
            </button>

            {/* Profile Avatar Icon */}
            <button
              onClick={() => setIsProfileOpen(true)}
              title={`Station: ${myDisplayName || myProfile.hostname || 'My Device'} - Click to view profile`}
              className={`relative w-10 h-10 rounded-2xl flex items-center justify-center transition-all duration-200 hover:scale-105 cursor-pointer mt-1 ${
                isProfileOpen ? 'ring-2 ring-emerald-400' : ''
              }`}
            >
              <div className="w-8.5 h-8.5 rounded-xl bg-gradient-to-tr from-teal-600 to-emerald-500 text-white font-bold text-xs flex items-center justify-center shadow-md shadow-emerald-500/20 border border-white/20">
                {getInitials(myDisplayName || myProfile.hostname || 'User')}
              </div>
              <span
                className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ${
                  isLight ? 'ring-white' : 'ring-slate-950'
                } bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]`}
              />
            </button>
          </div>
        </nav>

        {/* Sidebar: Glassmorphic Chats List Column */}
        <aside
          className={`w-80 sm:w-88 border-r flex flex-col shrink-0 select-none transition-colors duration-200 backdrop-blur-2xl ${
            isLight
              ? 'bg-white/70 border-slate-200/80'
              : 'bg-slate-950/60 border-white/10'
          }`}
        >
          {/* Top Title with Single Canonical "Add Device" button */}
          <div className="p-4 pb-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h1 className={`text-xl font-bold tracking-tight font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                Peers
              </h1>
              <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full ${
                isLight ? 'bg-slate-200/70 text-slate-700' : 'bg-slate-800/80 text-emerald-400 border border-emerald-500/20'
              }`}>
                {peers.filter((p) => !isPeerSelf(p)).length}
              </span>
            </div>

            {/* Canonical Add Device Button */}
            <button
              onClick={() => setIsAddPeerOpen(true)}
              title="Add Device manually by IP"
              className={`px-3 py-1.5 rounded-xl transition-all duration-200 cursor-pointer flex items-center gap-1.5 backdrop-blur-md active:scale-95 ${
                isLight
                  ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 border border-emerald-500/30'
                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span className="text-xs font-semibold font-sans">Add IP</span>
            </button>
          </div>

          {/* 1. SEARCH BOX ON TOP */}
          <div className="px-3.5 pt-1 pb-2.5">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
              <input
                type="text"
                placeholder="Search peers or messages..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`w-full pl-9.5 pr-8 py-2 border rounded-xl text-xs font-sans transition-all duration-200 backdrop-blur-md focus:outline-none ${
                  isLight
                    ? 'bg-white/80 border-slate-200 text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/50 placeholder:text-slate-400'
                    : 'bg-slate-900/60 border-white/10 text-slate-100 focus:bg-slate-900 focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500/40 placeholder:text-slate-400'
                }`}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* 2. FILTER SEGMENTED CONTROLS */}
          <div className="px-3.5 pb-2.5">
            <div className={`p-1 rounded-xl flex items-center gap-1 border backdrop-blur-md ${
              isLight ? 'bg-slate-200/50 border-slate-200/80' : 'bg-slate-900/50 border-white/5'
            }`}>
              <button
                onClick={() => setChatFilter('all')}
                className={`flex-1 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all duration-200 text-center ${
                  chatFilter === 'all'
                    ? isLight
                      ? 'bg-white text-emerald-700 font-bold shadow-xs'
                      : 'bg-slate-800/90 text-emerald-300 font-bold shadow-sm border border-emerald-500/20'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-900'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                All
              </button>

              <button
                onClick={() => setChatFilter('online')}
                className={`flex-1 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all duration-200 flex items-center justify-center gap-1.5 ${
                  chatFilter === 'online'
                    ? isLight
                      ? 'bg-white text-emerald-700 font-bold shadow-xs'
                      : 'bg-slate-800/90 text-emerald-300 font-bold shadow-sm border border-emerald-500/20'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-900'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>Online</span>
                <span className="text-[10px] font-mono px-1 rounded-md bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 font-semibold">
                  {onlineRemotePeersCount}
                </span>
              </button>

              <button
                onClick={() => setChatFilter('unread')}
                className={`flex-1 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all duration-200 flex items-center justify-center gap-1 ${
                  chatFilter === 'unread'
                    ? isLight
                      ? 'bg-white text-emerald-700 font-bold shadow-xs'
                      : 'bg-slate-800/90 text-emerald-300 font-bold shadow-sm border border-emerald-500/20'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-900'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <span>Unread</span>
                {totalUnreadCount > 0 && (
                  <span className="w-3.5 h-3.5 rounded-full bg-emerald-500 text-[9px] font-extrabold text-white flex items-center justify-center">
                    {totalUnreadCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => setChatFilter('favorites')}
                className={`py-1 px-2 rounded-lg text-xs font-medium cursor-pointer transition-all duration-200 flex items-center justify-center ${
                  chatFilter === 'favorites'
                    ? isLight
                      ? 'bg-white text-amber-600 font-bold shadow-xs'
                      : 'bg-slate-800/90 text-amber-300 font-bold shadow-sm border border-amber-500/20'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-900'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Favourites"
              >
                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
              </button>
            </div>
          </div>

          {/* 3. DEVICES / CHATS LIST */}
          <div className="flex-1 overflow-y-auto px-2.5 py-1 space-y-1.5 flex flex-col">
            {filteredPeers.length === 0 ? (
              <div className="p-6 text-center space-y-3.5 my-auto flex flex-col items-center justify-center">
                <div className="w-14 h-14 rounded-3xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center border border-emerald-500/20 shadow-inner">
                  <Radio className="w-6 h-6 animate-pulse" />
                </div>
                <div>
                  <p className={`text-xs font-semibold font-sans ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                    {searchQuery
                      ? 'No matching peers found'
                      : chatFilter !== 'all'
                      ? `No ${chatFilter} peers`
                      : 'Scanning local network...'}
                  </p>
                  <p className={`text-[11px] mt-1 leading-relaxed font-sans max-w-[210px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {peers.length === 0
                      ? `Listening on UDP ${CONFIG.udpDiscoveryPort}. Other PCs running ${CONFIG.appName} on the same Wi-Fi will appear automatically.`
                      : 'Adjust your search query or filter tabs.'}
                  </p>
                </div>
                {peers.length === 0 && (
                  <button
                    onClick={() => setIsAddPeerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white text-xs font-semibold font-sans transition-all cursor-pointer shadow-md shadow-emerald-500/20"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Device Manually</span>
                  </button>
                )}
              </div>
            ) : (
              filteredPeers.map((peer) => {
                const isSelf = peer.id === 'self-station';
                const isSelected = selectedPeerId === peer.id;
                const pMsgs = messages[peer.id] || [];
                const lastMsg = pMsgs[pMsgs.length - 1];
                const isFav = favoritePeerIds.includes(peer.id);

                return (
                  <IdentityCard
                    key={peer.id}
                    isSelf={isSelf}
                    displayName={isSelf ? (myDisplayName || myProfile.hostname || 'My Device') : peer.displayName}
                    hostname={isSelf ? (myProfile.hostname || 'DESKTOP-LAN') : (peer.hostname && !/^[0-9.:]+$/.test(peer.hostname) && !peer.hostname.includes(peer.ipAddress) ? peer.hostname : (peer.displayName || 'Peer'))}
                    ipAddress={peer.ipAddress}
                    tcpPort={peer.tcpPort}
                    status={isSelf ? 'ONLINE' : peer.status}
                    isSelected={isSelected}
                    isLight={isLight}
                    isFavorite={isFav}
                    unreadCount={peerUnreadCounts[peer.id] || 0}
                    onToggleFavorite={(e) => toggleFavorite(peer.id, e)}
                    subtitle={
                      typingPeers.has(peer.id) || typingPeers.has(peer.displayName) || typingPeers.has(peer.ipAddress)
                        ? 'typing...'
                        : lastMsg
                        ? (lastMsg.outgoing ? `✓ ${lastMsg.body}` : lastMsg.body)
                        : isSelf
                        ? 'Message yourself · Active Link'
                        : undefined
                    }
                    rightAction={
                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        <span
                          className={`text-[9px] font-mono px-2 py-0.5 rounded-md ${
                            peer.status === 'ONLINE' || isSelf
                              ? 'text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 font-bold'
                              : 'text-amber-400 bg-amber-400/10 border border-amber-400/20'
                          }`}
                        >
                          {peer.status === 'ONLINE' || isSelf ? 'ONLINE' : 'OFFLINE'}
                        </span>
                        {peer.status === 'OFFLINE' && !isSelf && (
                          <button
                            type="button"
                            title="Re-ping offline peer now"
                            onClick={() => reconnectPeer(peer)}
                            className="p-1 text-slate-400 hover:text-emerald-400 transition-colors"
                          >
                            <RefreshCw className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    }
                    onClick={() => {
                      setSelectedPeerId(peer.id);
                      setActiveTab('chats');
                      markLocalConversationAsRead(peer.id);
                    }}
                  />
                );
              })
            )}
          </div>

          {/* Sidebar Footer Info */}
          <div
            className={`p-3 border-t flex items-center justify-between text-[11px] backdrop-blur-md ${
              isLight ? 'bg-white/50 border-slate-200/80 text-slate-600' : 'bg-slate-950/60 border-white/10 text-slate-400'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
              <span className="font-medium text-xs font-mono">Port {myProfile.tcpPort || CONFIG.tcpMessagePort} TCP</span>
            </div>
            <span className="text-[10px] text-slate-500 font-mono">LAN Broadcast {CONFIG.udpDiscoveryPort}</span>
          </div>
        </aside>

        {/* 3. MAIN WORKSPACE AREA: Chats, Network Diagnostics, and Files */}
        {activeTab === 'chats' && (
          selectedPeer ? (
            <main className="flex-1 h-full flex flex-col overflow-hidden relative">
              {/* Glass Chat Peer Header */}
              <header
                className={`h-15 border-b px-5 flex items-center justify-between shrink-0 transition-colors duration-200 backdrop-blur-2xl ${
                  isLight
                    ? 'bg-white/70 border-slate-200/80 shadow-xs'
                    : 'bg-slate-950/60 border-white/10 shadow-lg shadow-black/20'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-teal-600 to-emerald-500 text-white flex items-center justify-center font-bold text-xs shadow-md shadow-emerald-500/20 border border-white/20">
                      {selectedPeer.displayName.substring(0, 2).toUpperCase()}
                    </div>
                    <span
                      className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ${
                        isLight ? 'ring-white' : 'ring-slate-950'
                      } ${selectedPeer.status === 'ONLINE' || selectedPeer.id === 'self-station' ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-slate-400'}`}
                    />
                  </div>
                  <div>
                    <div className={`text-sm font-bold font-sans tracking-tight flex items-center gap-1.5 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                      <span>{selectedPeer.id === 'self-station' ? `${selectedPeer.displayName} (You)` : selectedPeer.displayName}</span>
                    </div>
                    {selectedPeer && (typingPeers.has(selectedPeer.id) || typingPeers.has(selectedPeer.displayName) || typingPeers.has(selectedPeer.ipAddress) || (selectedPeer.id === 'self-station' && isLocallyTypingRef.current)) ? (
                      <div className="text-[11px] font-sans font-medium text-emerald-400 flex items-center gap-1.5 animate-pulse">
                        <span className="flex items-center gap-0.5">
                          <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
                          <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
                          <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce" />
                        </span>
                        <span>typing...</span>
                      </div>
                    ) : (
                      <div className="text-xs flex items-center gap-1.5">
                        {selectedPeer.status === 'ONLINE' || selectedPeer.id === 'self-station' ? (
                          <span className="text-emerald-500 dark:text-emerald-400 font-sans font-medium flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                            Online
                          </span>
                        ) : (
                          <span className="text-slate-400 font-sans font-medium flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                            Offline
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsClearChatModalOpen(true)}
                    title="Clear all messages in this conversation"
                    className={`px-3 py-1.5 rounded-xl transition-all duration-200 cursor-pointer flex items-center gap-1.5 text-xs font-semibold backdrop-blur-md active:scale-95 border ${
                      isLight
                        ? 'bg-rose-50/80 hover:bg-rose-100 text-rose-700 border-rose-200/80 shadow-xs'
                        : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                    <span className="hidden sm:inline">Clear Chat</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleFavorite(selectedPeer.id)}
                    title={favoritePeerIds.includes(selectedPeer.id) ? 'Remove Favorite' : 'Add to Favorites'}
                    className={`p-2 rounded-xl transition-all duration-200 cursor-pointer backdrop-blur-md active:scale-95 ${
                      isLight
                        ? 'hover:bg-slate-200/60 text-slate-600'
                        : 'hover:bg-white/10 text-slate-300'
                    }`}
                  >
                    <Star
                      className={`w-4 h-4 ${
                        favoritePeerIds.includes(selectedPeer.id)
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-slate-400'
                      }`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('files')}
                    title="Send File"
                    className={`p-2 rounded-xl transition-all duration-200 cursor-pointer backdrop-blur-md active:scale-95 ${
                      isLight ? 'hover:bg-slate-200/60 text-slate-600' : 'hover:bg-white/10 text-slate-300'
                    }`}
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                </div>
              </header>

              {/* Chat Stream with Frosted Glass Canvas */}
              <div
                ref={chatScrollRef}
                onScroll={(e) => {
                  if (e.currentTarget.scrollTop < 80 && hasOlderMessages) {
                    const el = e.currentTarget;
                    const prevScrollHeight = el.scrollHeight;
                    setVisibleMessageCount((prev) => Math.min(prev + 50, totalMessagesCount));
                    requestAnimationFrame(() => {
                      if (el) {
                        el.scrollTop = el.scrollHeight - prevScrollHeight + el.scrollTop;
                      }
                    });
                  }
                }}
                className={`flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 ${
                  isWindowHidden ? 'backdrop-blur-none' : 'backdrop-blur-xs'
                } ${
                  isLight ? 'bg-slate-50/40' : 'bg-slate-950/30'
                }`}
                style={{
                  backgroundImage: !isLight
                    ? 'radial-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px)'
                    : 'radial-gradient(rgba(0, 0, 0, 0.04) 1px, transparent 1px)',
                  backgroundSize: '24px 24px',
                }}
              >
                {/* Virtualization: Load earlier messages when chat history is large */}
                {hasOlderMessages && (
                  <div className="flex items-center justify-center pt-1 pb-1">
                    <button
                      type="button"
                      onClick={() => setVisibleMessageCount((prev) => Math.min(prev + 50, totalMessagesCount))}
                      className="px-3 py-1 rounded-full text-[11px] font-sans font-medium bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 transition-all cursor-pointer shadow-xs active:scale-95 flex items-center gap-1.5"
                    >
                      <span>Load earlier messages ({totalMessagesCount - visibleMessageCount} older)</span>
                    </button>
                  </div>
                )}

                {dayGroups.map((group, gIdx) => (
                  <div key={gIdx} className="space-y-4">
                    {/* Glass Day Separator Badge */}
                    <div className="flex items-center justify-center my-3">
                      <div
                        className={`px-3.5 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider backdrop-blur-md shadow-xs ${
                          isLight
                            ? 'bg-white/80 text-slate-600 border border-slate-200/90 shadow-sm'
                            : 'bg-slate-900/70 text-slate-300 border border-white/10 shadow-sm'
                        }`}
                      >
                        {group.label}
                      </div>
                    </div>

                    {/* Messages in Group */}
                    <div className="space-y-2.5">
                      {group.msgs.map((msg) => {
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${msg.outgoing ? 'items-end' : 'items-start'}`}
                          >
                            <div
                              className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-xs shadow-md break-words transition-all duration-200 ${
                                msg.outgoing
                                  ? 'glass-bubble-outgoing rounded-tr-xs text-white'
                                  : isLight
                                  ? 'glass-bubble-incoming-light rounded-tl-xs text-slate-800'
                                  : 'glass-bubble-incoming-dark rounded-tl-xs text-slate-100'
                              }`}
                            >
                              <p className="whitespace-pre-wrap leading-relaxed font-sans">{msg.body}</p>

                              {/* Timestamp & Delivery Status */}
                              <div
                                className={`flex items-center justify-end gap-1.5 mt-1.5 text-[10px] font-mono select-none ${
                                  msg.outgoing
                                    ? 'text-emerald-100/80'
                                    : isLight
                                    ? 'text-slate-400'
                                    : 'text-slate-400'
                                }`}
                              >
                                <span>
                                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                                {msg.outgoing && (
                                  msg.status === 'SENDING' ? (
                                    <span title="Sending over TCP..." className="inline-flex items-center gap-1">
                                      <Clock className="w-3.5 h-3.5 text-amber-200 animate-pulse shrink-0" />
                                      <button
                                        type="button"
                                        onClick={() => handleCancelMessage(selectedPeerId || msg.to || '', msg.id)}
                                        title="Cancel message"
                                        className="p-0.5 hover:bg-black/20 rounded text-white/80 hover:text-white transition-colors cursor-pointer ml-0.5"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </span>
                                  ) : msg.status === 'SENT' ? (
                                    <span title="Sent" className="inline-flex items-center">
                                      <Check className="w-3.5 h-3.5 text-white/90 shrink-0" />
                                    </span>
                                  ) : msg.status === 'DELIVERED' ? (
                                    <span title="Delivered" className="inline-flex items-center">
                                      <CheckCheck className="w-3.5 h-3.5 text-white/90 shrink-0" />
                                    </span>
                                  ) : msg.status === 'READ' ? (
                                    <span title="Read" className="inline-flex items-center">
                                      <CheckCheck className="w-3.5 h-3.5 text-cyan-200 shrink-0" />
                                    </span>
                                  ) : msg.status === 'FAILED' ? (
                                    <span title={msg.errorMessage || 'Failed to deliver'} className="inline-flex items-center">
                                      <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                                    </span>
                                  ) : (
                                    <CheckCheck className="w-3.5 h-3.5 text-white/90 inline-block shrink-0" />
                                  )
                                )}
                              </div>
                            </div>

                            {/* Per-message failed row with Not delivered, Retry, and Delete */}
                            {msg.outgoing && msg.status === 'FAILED' && (
                              <div
                                className={`flex items-center gap-1.5 mt-1 text-[11px] select-none font-sans ${
                                  isLight ? 'text-rose-600' : 'text-rose-400'
                                }`}
                              >
                                <span className="flex items-center gap-1 font-medium">
                                  <AlertCircle className="w-3 h-3 shrink-0" />
                                  Not delivered
                                </span>
                                <span className="opacity-40">·</span>
                                <button
                                  type="button"
                                  onClick={() => handleRetryMessage(selectedPeerId || msg.to || '', msg)}
                                  className={`underline font-semibold cursor-pointer transition-colors ${
                                    isLight ? 'text-rose-700 hover:text-rose-900' : 'text-rose-300 hover:text-rose-100'
                                  }`}
                                >
                                  Retry
                                </button>
                                <span className="opacity-40">·</span>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMessage(selectedPeerId || msg.to || '', msg.id)}
                                  className={`underline font-semibold cursor-pointer transition-colors ${
                                    isLight ? 'text-rose-700 hover:text-rose-900' : 'text-rose-300 hover:text-rose-100'
                                  }`}
                                >
                                  Delete
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Chat Input Dock */}
              <footer
                className={`p-3.5 sm:p-4 border-t transition-colors duration-200 backdrop-blur-2xl ${
                  isLight
                    ? 'bg-white/70 border-slate-200/80'
                    : 'bg-slate-950/60 border-white/10'
                }`}
              >
                {/* Non-blocking error notification banner */}
                {sendErrorNotice && sendErrorNotice.peerId === selectedPeer.id && (
                  <div className="mb-2.5 px-3.5 py-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 max-w-5xl mx-auto backdrop-blur-md animate-in fade-in">
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="font-semibold block text-amber-300">Message Delivery Issue</span>
                        <span className="text-[11px] opacity-90 break-words font-mono">{sendErrorNotice.message}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={() => {
                          const targetPeer = peers.find((p) => p.id === sendErrorNotice.peerId) || selectedPeer;
                          if (targetPeer) handleRunPeerDiagnostic(targetPeer);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 font-semibold text-[11px] cursor-pointer transition-colors border border-emerald-500/40 flex items-center gap-1"
                      >
                        <Activity className="w-3 h-3 text-emerald-400" />
                        Diagnose Link
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (typeof window !== 'undefined' && (window as any).electronAPI?.fixFirewallElevation) {
                            try {
                              await (window as any).electronAPI.fixFirewallElevation();
                              setSendErrorNotice((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      message: 'Firewall setup launched. Click "Yes" on the Windows elevation prompt to allow ports 8888 & 8889.',
                                    }
                                  : null
                              );
                            } catch {}
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 text-amber-300 font-medium text-[11px] cursor-pointer transition-colors border border-amber-500/40"
                      >
                        Fix Local Firewall
                      </button>
                      <button
                        type="button"
                        onClick={() => setSendErrorNotice(null)}
                        className="p-1 hover:bg-amber-500/20 rounded-md text-amber-400 cursor-pointer shrink-0"
                        title="Dismiss notification"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                <form onSubmit={handleSendMessage} className="flex items-center gap-2.5 max-w-5xl mx-auto">
                  <button
                    type="button"
                    onClick={() => setActiveTab('files')}
                    title="Send a file over LAN"
                    className={`p-2.5 rounded-2xl transition-all duration-200 cursor-pointer backdrop-blur-md active:scale-95 ${
                      isLight
                        ? 'hover:bg-slate-200/70 text-slate-600 bg-white/70 border border-slate-200/80 shadow-xs'
                        : 'hover:bg-white/10 text-slate-300 bg-slate-900/60 border border-white/10'
                    }`}
                  >
                    <Paperclip className="w-4.5 h-4.5" />
                  </button>

                  <div
                    className={`flex-1 border rounded-2xl px-4 py-2 transition-all duration-200 backdrop-blur-xl ${
                      isLight
                        ? 'bg-white/80 border-slate-200 text-slate-900 focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500/50 shadow-xs'
                        : 'bg-slate-900/65 border-white/10 text-slate-100 focus-within:ring-2 focus-within:ring-emerald-500/25 focus-within:border-emerald-500/40'
                    }`}
                  >
                    <textarea
                      ref={textareaRef}
                      rows={1}
                      value={inputText}
                      onChange={handleTextareaChange}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage(e);
                        }
                      }}
                      placeholder={`Message ${selectedPeer.displayName}... (Enter to send)`}
                      className={`w-full bg-transparent text-xs resize-none focus:outline-none max-h-32 leading-relaxed ${
                        isLight ? 'text-slate-900 placeholder:text-slate-400' : 'text-slate-100 placeholder:text-slate-400'
                      }`}
                    />
                    {inputText.length > 18000 && (
                      <div className="flex items-center justify-between mt-1 text-[10px] font-mono select-none">
                        <span className={inputText.length > 20000 ? 'text-rose-400 font-bold' : 'text-amber-400'}>
                          {inputText.length > 20000
                            ? 'Message exceeds 20,000 character limit (use LAN File Transfer)'
                            : `${inputText.length.toLocaleString()} / 20,000`}
                        </span>
                      </div>
                    )}
                  </div>
                  {(() => {
                    const activeSendingMsg = selectedPeer
                      ? (messages[selectedPeer.id]?.find(
                          (m) => (m.id === sendingMsgId || m.status === 'SENDING') && m.outgoing && m.status === 'SENDING'
                        ) || null)
                      : null;

                    if (activeSendingMsg && selectedPeer) {
                      return (
                        <button
                          type="button"
                          onClick={() => handleCancelMessage(selectedPeer.id, activeSendingMsg.id)}
                          aria-label="Cancel sending message"
                          title="Cancel sending message"
                          className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-rose-600 to-rose-500 hover:from-rose-500 hover:to-rose-400 text-white flex items-center justify-center font-bold cursor-pointer shadow-md shadow-rose-500/25 active:scale-95 transition-all shrink-0 animate-in fade-in"
                        >
                          <X className="w-5 h-5 text-white" />
                        </button>
                      );
                    }

                    return (
                      <button
                        type="submit"
                        disabled={!inputText.trim() || inputText.length > 20000}
                        aria-label="Send message"
                        title="Send message (Enter)"
                        className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 hover:from-teal-400 hover:to-emerald-300 text-slate-950 flex items-center justify-center font-bold cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shadow-md shadow-emerald-500/25 active:scale-95 transition-all shrink-0"
                      >
                        <Send className="w-4 h-4 ml-0.5 text-slate-950" />
                      </button>
                    );
                  })()}
                </form>
              </footer>
            </main>
          ) : (
            /* Glassmorphic Empty Splash Screen */
            <div className={`flex-1 flex flex-col items-center justify-center p-8 text-center select-none backdrop-blur-sm ${
              isLight ? 'bg-slate-50/50' : 'bg-slate-950/40'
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
          <main className="flex-1 h-full overflow-y-auto p-6 sm:p-8 relative">
            <div className="max-w-4xl mx-auto space-y-6">
              {/* Header */}
              <div className="flex items-center justify-between">
                <div>
                  <h2 className={`text-base font-bold font-sans tracking-tight ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    Network Diagnostics &amp; Topology
                  </h2>
                  <p className={`text-xs font-sans mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Real-time local interface binding, socket transport ports, and subnet discovery routing.
                  </p>
                </div>
                <button
                  onClick={handleRefreshNetwork}
                  disabled={isRefreshingNetwork}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-sans font-medium flex items-center gap-2 cursor-pointer transition-all duration-200 backdrop-blur-md active:scale-95 ${
                    isLight
                      ? 'border-slate-200/90 bg-white/80 hover:bg-white text-slate-700 shadow-xs'
                      : 'border-white/10 bg-slate-800/60 hover:bg-slate-800/90 text-slate-200'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingNetwork ? 'animate-spin text-emerald-400' : ''}`} />
                  <span>Re-scan Interfaces</span>
                </button>
              </div>

              {/* Requirement 6: Failure Warning Banner */}
              {diagInfo.packetsRecv === 0 && diagInfo.packetsSent > 2 && (
                <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-200 flex items-start gap-3 backdrop-blur-xl animate-in fade-in-50">
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-1">
                    <span className="font-bold text-amber-300 block text-sm">
                      This PC is not receiving discovery packets. Check Windows Firewall or network isolation.
                    </span>
                    <p className="text-amber-200/90 leading-relaxed">
                      Outbound discovery broadcasts are actively sending ({diagInfo.packetsSent} sent), but 0 inbound UDP packets have been received. Windows Firewall or router AP isolation is dropping incoming port 8888 datagrams.
                    </p>
                  </div>
                </div>
              )}

              {/* Requirement 7: Non-blocking Firewall & Listener Fix Card with Command Buttons */}
              {(diagInfo.bindFailed || (!diagInfo.udpBound && !isAppearOffline) || (diagInfo.packetsRecv === 0 && diagInfo.packetsSent > 2) || (diagInfo.uptimeSeconds >= 60 && diagInfo.packetsRecv === 0 && peers.filter((p) => !isPeerSelf(p)).length > 0)) && (
                <div
                  className={`p-5 rounded-3xl border space-y-3.5 backdrop-blur-2xl shadow-xl ${
                    isLight ? 'bg-amber-50/80 border-amber-200 shadow-amber-500/5' : 'bg-amber-950/20 border-amber-500/25 shadow-amber-950/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center border border-amber-500/30 shrink-0">
                        <Terminal className="w-4 h-4 text-amber-400" />
                      </div>
                      <div>
                        <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-amber-900' : 'text-amber-300'}`}>
                          Windows Firewall Inbound Allow Configuration
                        </h3>
                        <p className={`text-[11px] ${isLight ? 'text-amber-800' : 'text-amber-200/80'}`}>
                          {diagInfo.bindFailed
                            ? 'UDP Discovery listener failed to bind to 0.0.0.0:8888. Port may be occupied or blocked.'
                            : 'No inbound UDP discovery datagrams received. Allow inbound UDP 8888 and TCP 8889 on this machine:'}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      onClick={() => {
                        const cmd = 'New-NetFirewallRule -DisplayName "Lymora LAN Discovery UDP" -Direction Inbound -LocalPort 8888 -Protocol UDP -Action Allow -Profile Any; New-NetFirewallRule -DisplayName "Lymora LAN Messaging TCP" -Direction Inbound -LocalPort 8889 -Protocol TCP -Action Allow -Profile Any';
                        navigator.clipboard.writeText(cmd);
                        setCopiedCmd('powershell');
                        setTimeout(() => setCopiedCmd(null), 2500);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/35 text-amber-300 text-xs font-medium flex items-center gap-2 transition-all cursor-pointer active:scale-95 shadow-xs"
                    >
                      {copiedCmd === 'powershell' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCmd === 'powershell' ? 'PowerShell Command Copied!' : 'Copy PowerShell Firewall Command'}</span>
                    </button>

                    <button
                      onClick={() => {
                        const cmd = 'netsh advfirewall firewall add rule name="Lymora LAN Discovery UDP" dir=in action=allow protocol=UDP localport=8888 profile=any & netsh advfirewall firewall add rule name="Lymora LAN Messaging TCP" dir=in action=allow protocol=TCP localport=8889 profile=any';
                        navigator.clipboard.writeText(cmd);
                        setCopiedCmd('netsh');
                        setTimeout(() => setCopiedCmd(null), 2500);
                      }}
                      className={`px-3.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition-all cursor-pointer active:scale-95 shadow-xs ${
                        isLight
                          ? 'bg-white/80 border-slate-300 hover:bg-white text-slate-800'
                          : 'bg-slate-800/80 border-white/10 hover:bg-slate-800 text-slate-200'
                      }`}
                    >
                      {copiedCmd === 'netsh' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedCmd === 'netsh' ? 'Netsh Command Copied!' : 'Copy Netsh Command'}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Requirement 15: WebSocket State, Last Event Received Time, and Last Message Round-Trip Time */}
              <div
                className={`p-6 rounded-3xl border space-y-4 backdrop-blur-2xl shadow-xl ${
                  isLight ? 'bg-white/80 border-slate-200/90 shadow-black/5' : 'bg-slate-900/70 border-white/10 shadow-black/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${diagInfo.wsConnected ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse' : 'bg-amber-500'}`} />
                    <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                      WebSocket &amp; Real-Time Message Latency Diagnostics
                    </h3>
                  </div>
                  <span className={`px-3 py-0.5 rounded-full text-[11px] font-mono font-medium backdrop-blur-md ${
                    diagInfo.wsConnected ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 border border-emerald-500/25' : 'bg-amber-500/15 text-amber-400 border border-amber-500/25'
                  }`}>
                    {diagInfo.wsConnected ? 'WebSocket: CONNECTED (Active)' : 'WebSocket: RECONNECTING'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">WebSocket Delivery State</span>
                    <span className="font-semibold font-mono text-emerald-500 dark:text-emerald-400 text-sm mt-0.5 block flex items-center gap-1.5">
                      <span className={`w-2 h-2 rounded-full ${diagInfo.wsConnected ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'}`} />
                      {diagInfo.wsConnected ? 'Connected (Zero-Block)' : 'Reconnecting (2s cap)'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Subscribed to: /topic/messages, /topic/peers, /topic/typing
                    </span>
                  </div>

                  <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Last Event Received Time</span>
                    <span className="font-semibold font-mono text-cyan-500 dark:text-cyan-400 text-sm mt-0.5 block">
                      {diagInfo.lastEventReceivedTime || diagInfo.lastRecvTime || 'Waiting...'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      STOMP Real-time Event Stream
                    </span>
                  </div>

                  <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Last Message Round-Trip (RTT)</span>
                    <span className="font-semibold font-mono text-emerald-400 text-sm mt-0.5 block">
                      {diagInfo.lastMessageRoundTripMs > 0 ? `${diagInfo.lastMessageRoundTripMs} ms` : '< 1 ms (Ultra-fast LAN)'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Send to Receiver ACK
                    </span>
                  </div>
                </div>

                {/* Hop Timing Breakdown from Recent Message */}
                {diagInfo.lastHopTiming && (
                  <div className={`p-3.5 rounded-2xl border text-[11px] backdrop-blur-md space-y-2 ${isLight ? 'bg-white/60 border-slate-200/70' : 'bg-slate-950/40 border-white/5'}`}>
                    <div className="flex items-center justify-between text-slate-400 font-medium">
                      <span>Recent Message Hop Timing Telemetry</span>
                      <span className="font-mono text-[10px] text-emerald-400">ID: {diagInfo.lastHopTiming.messageId}</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
                      <div className="p-2 rounded-xl bg-slate-800/40 border border-white/5">
                        <span className="text-[10px] text-slate-400 block">Dial Time</span>
                        <span className="font-bold text-slate-200">{diagInfo.lastHopTiming.senderDialMs || 0} ms</span>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-800/40 border border-white/5">
                        <span className="text-[10px] text-slate-400 block">TCP Write</span>
                        <span className="font-bold text-slate-200">{diagInfo.lastHopTiming.senderWriteMs || 0} ms</span>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-800/40 border border-white/5">
                        <span className="text-[10px] text-slate-400 block">ACK Response</span>
                        <span className="font-bold text-emerald-400">{diagInfo.lastHopTiming.senderAckMs || 0} ms</span>
                      </div>
                      <div className="p-2 rounded-xl bg-slate-800/40 border border-white/5">
                        <span className="text-[10px] text-slate-400 block">Total RTT</span>
                        <span className="font-bold text-cyan-400">{diagInfo.lastHopTiming.senderTotalMs || diagInfo.lastMessageRoundTripMs || 0} ms</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Requirement 10: Process Working Set and RAM Diagnostics */}
              <div
                className={`p-6 rounded-3xl border space-y-4 backdrop-blur-2xl shadow-xl ${
                  isLight ? 'bg-white/85 border-slate-200/90 shadow-black/5' : 'bg-slate-900/70 border-white/10 shadow-black/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)] animate-pulse" />
                    <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                      RAM &amp; Process Working Set Diagnostics
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={fetchProcessMetrics}
                      disabled={isLoadingMetrics}
                      className={`px-3 py-1 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
                        isLight
                          ? 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700 shadow-xs'
                          : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-200'
                      }`}
                    >
                      <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isLoadingMetrics ? 'animate-spin' : ''}`} />
                      <span>Refresh RAM</span>
                    </button>
                    <span className="px-3 py-0.5 rounded-full text-[11px] font-mono font-bold bg-cyan-500/15 text-cyan-400 border border-cyan-500/25">
                      Total: {processMetrics ? `${processMetrics.totalRAMMB} MB` : 'Measuring...'}
                    </span>
                  </div>
                </div>

                {/* Top Summary Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Electron Total RAM</span>
                    <span className="font-semibold font-mono text-cyan-400 text-sm mt-0.5 block">
                      {processMetrics ? `${processMetrics.electronTotalMB} MB` : '--'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Main + Renderer + GPU
                    </span>
                  </div>

                  <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Go Backend RAM</span>
                    <span className="font-semibold font-mono text-emerald-400 text-sm mt-0.5 block">
                      {processMetrics ? `${processMetrics.backendRAMMB} MB` : '--'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      messenger-backend.exe
                    </span>
                  </div>

                  <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Idle Tray Auto-Destroy</span>
                    <span className="font-semibold font-mono text-emerald-400 text-sm mt-0.5 block">
                      Active (60s timer)
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Saves ~180 MB on hide
                    </span>
                  </div>

                  <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Virtual Windowing</span>
                    <span className="font-semibold font-mono text-purple-400 text-sm mt-0.5 block">
                      {visibleMessageCount} msg viewport
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Older loaded on scroll
                    </span>
                  </div>
                </div>

                {/* Per-process detailed table */}
                <div className={`rounded-2xl border overflow-hidden ${isLight ? 'border-slate-200/80 bg-white/60' : 'border-white/10 bg-slate-950/40'}`}>
                  <div className={`px-4 py-2 text-[10px] font-sans font-bold uppercase tracking-wider border-b flex justify-between ${
                    isLight ? 'bg-slate-100/70 border-slate-200/80 text-slate-600' : 'bg-white/5 border-white/10 text-slate-400'
                  }`}>
                    <span className="w-1/3">Process Name</span>
                    <span className="w-1/6 text-right">PID</span>
                    <span className="w-1/4 text-right">Working Set</span>
                    <span className="w-1/4 text-right">Peak RAM</span>
                  </div>
                  <div className="divide-y divide-white/5 text-xs font-mono">
                    {processMetrics?.processes?.map((p, idx) => (
                      <div key={idx} className={`px-4 py-2.5 flex items-center justify-between ${isLight ? 'hover:bg-slate-100/50' : 'hover:bg-white/5'}`}>
                        <div className="w-1/3 flex items-center gap-2 truncate">
                          <span className={`w-1.5 h-1.5 rounded-full ${p.type.includes('Go Backend') ? 'bg-emerald-400' : p.type.includes('Renderer') ? 'bg-cyan-400' : 'bg-slate-400'}`} />
                          <span className="text-[11px] font-sans font-semibold text-slate-800 dark:text-slate-200 truncate" title={p.type}>{p.type}</span>
                        </div>
                        <span className="w-1/6 text-right text-slate-400 text-[11px]">{p.pid || '--'}</span>
                        <span className="w-1/4 text-right font-bold text-cyan-400 text-[11px]">{p.workingSetMB} MB</span>
                        <span className="w-1/4 text-right text-slate-400 text-[11px]">{p.peakWorkingSetMB} MB</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Core P2P Engine & Discovery Diagnostics Status Block (Requirement 6 & 13) */}
              <div
                className={`p-6 rounded-3xl border space-y-4 backdrop-blur-2xl shadow-xl ${
                  isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${diagInfo.backendReachable ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse' : 'bg-rose-500'}`} />
                    <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                      P2P Discovery Engine &amp; Socket Status
                    </h3>
                  </div>
                  <span className={`px-3 py-0.5 rounded-full text-[11px] font-mono font-medium backdrop-blur-md ${
                    diagInfo.backendReachable ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 border border-emerald-500/25' : 'bg-rose-500/15 text-rose-400 border border-rose-500/25'
                  }`}>
                    {diagInfo.backendReachable ? 'Backend 127.0.0.1:8085 (UP)' : 'Backend Offline'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">UDP Discovery Port</span>
                    <span className="font-semibold font-mono text-emerald-500 dark:text-emerald-400 text-sm mt-0.5 block">
                      0.0.0.0:8888 {diagInfo.udpBound ? '✓' : '✗'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      {isAppearOffline ? 'Stealth Mode (Paused)' : 'Broadcasting (2s loop)'}
                    </span>
                  </div>

                  <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">TCP Messaging Socket</span>
                    <span className="font-semibold font-mono text-emerald-500 dark:text-emerald-400 text-sm mt-0.5 block">
                      0.0.0.0:8889 {diagInfo.tcpBound ? '✓' : '✗'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      P2P Direct Sockets
                    </span>
                  </div>

                  <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Broadcast NIC &amp; IP</span>
                    <span className="font-semibold font-mono text-cyan-500 dark:text-cyan-400 text-xs mt-0.5 block truncate" title={diagInfo.broadcastIP || diagInfo.ipAddress}>
                      {diagInfo.broadcastIP || diagInfo.ipAddress || '127.0.0.1'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block truncate" title={diagInfo.broadcastInterface}>
                      NIC: {diagInfo.broadcastInterface || diagInfo.interfaceName || 'Default Adapter'}
                    </span>
                  </div>

                  <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Packets (Sent / Recv)</span>
                    <span className="font-semibold font-mono text-slate-800 dark:text-slate-200 text-sm mt-0.5 block">
                      <span className="text-emerald-400">{diagInfo.packetsSent}</span> / <span className={diagInfo.packetsRecv === 0 && diagInfo.packetsSent > 2 ? 'text-amber-400 font-bold' : 'text-cyan-400'}>{diagInfo.packetsRecv}</span>
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      Seen IPs: <b className="text-emerald-400">{diagInfo.distinctSourceIPsCount}</b>
                    </span>
                  </div>
                </div>

                {/* Requirement 6: Detailed Discovery Packet Stream Counters & Telemetry */}
                <div className={`p-4 rounded-2xl border space-y-2.5 text-xs backdrop-blur-md ${isLight ? 'bg-white/60 border-slate-200/80' : 'bg-slate-950/40 border-white/5'}`}>
                  <div className="flex items-center justify-between text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-400">
                    <span>Discovery Packet Stream Counters</span>
                    <span className="font-mono text-[10px] text-emerald-400">Total Distinct Sources: {diagInfo.distinctSourceIPsCount}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className={`p-3 rounded-xl border ${isLight ? 'bg-white/80 border-slate-200/70' : 'bg-slate-900/60 border-white/5'}`}>
                      <span className="text-[10px] text-slate-400 block font-medium">Last Packet Sent</span>
                      <div className="font-mono text-xs text-slate-800 dark:text-slate-200 mt-0.5 font-semibold">
                        Time: {diagInfo.lastSentTime}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 truncate mt-0.5" title={diagInfo.lastSentTarget}>
                        Target: {diagInfo.lastSentTarget}
                      </div>
                    </div>

                    <div className={`p-3 rounded-xl border ${isLight ? 'bg-white/80 border-slate-200/70' : 'bg-slate-900/60 border-white/5'}`}>
                      <span className="text-[10px] text-slate-400 block font-medium">Last Packet Received</span>
                      <div className="font-mono text-xs text-slate-800 dark:text-slate-200 mt-0.5 font-semibold">
                        Time: {diagInfo.lastRecvTime}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 truncate mt-0.5" title={`${diagInfo.lastRecvIP} (${diagInfo.lastRecvType})`}>
                        Source: {diagInfo.lastRecvIP} · Type: <span className="text-emerald-400 font-semibold">{diagInfo.lastRecvType}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className={`flex items-center justify-between pt-3 border-t text-[11px] ${isLight ? 'border-slate-200/80 text-slate-600' : 'border-white/10 text-slate-400'}`}>
                  <span>
                    Peers Found: <b className="text-emerald-500 dark:text-emerald-400">{peers.filter((p) => !isPeerSelf(p)).length}</b> total (<b className="text-emerald-500 dark:text-emerald-400">{onlineRemotePeersCount}</b> online)
                  </span>
                  <span className="font-mono text-[10px]">
                    Subnet Sweep: Active /24 · Windows Firewall: TCP 8889 + UDP 8888
                  </span>
                </div>
              </div>

              {/* Station Binding Overview Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div
                  className={`p-5 rounded-3xl border backdrop-blur-xl shadow-lg ${
                    isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/20'
                  }`}
                >
                  <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 block">
                    Active Station IP
                  </span>
                  <div className="text-sm font-semibold font-mono text-emerald-500 dark:text-emerald-400 mt-1.5 truncate">
                    {myProfile.ipAddress || '127.0.0.1'}
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 mt-0.5 block truncate">
                    Host: {myProfile.hostname || 'DESKTOP-LAN'}
                  </span>
                </div>

                <div
                  className={`p-5 rounded-3xl border backdrop-blur-xl shadow-lg ${
                    isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/20'
                  }`}
                >
                  <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 block">
                    Socket Transport
                  </span>
                  <div className={`text-sm font-semibold font-mono mt-1.5 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    TCP :{myProfile.tcpPort || CONFIG.tcpMessagePort}
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 mt-0.5 block">
                    UDP Discovery :{CONFIG.udpDiscoveryPort}
                  </span>
                </div>

                <div
                  className={`p-5 rounded-3xl border backdrop-blur-xl shadow-lg ${
                    isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/20'
                  }`}
                >
                  <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 block">
                    Discovered Peers
                  </span>
                  <div className={`text-sm font-semibold font-sans mt-1.5 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    {peers.filter((p) => !isPeerSelf(p)).length} Remote Station{peers.filter((p) => !isPeerSelf(p)).length === 1 ? '' : 's'}
                  </div>
                  <span className="text-[10px] font-sans text-emerald-500 dark:text-emerald-400 mt-0.5 block font-medium">
                    {onlineRemotePeersCount} Active Online
                  </span>
                </div>
              </div>

              {/* Automated Offline Peer Reconnection Utility Card */}
              <div
                className={`p-6 rounded-3xl border space-y-4 backdrop-blur-2xl shadow-xl ${
                  isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse" />
                    <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      Automated Peer Reconnection Utility
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => reconnectOfflinePeers(true)}
                    disabled={isReconnectingPeers}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer backdrop-blur-md active:scale-95"
                  >
                    <RefreshCw className={`w-3 h-3 ${isReconnectingPeers ? 'animate-spin' : ''}`} />
                    <span>{isReconnectingPeers ? 'Pinging Targets...' : 'Re-ping Offline Peers'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className={`p-3 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Offline Targets</span>
                    <span className="font-semibold font-mono text-amber-400 text-sm mt-0.5 block">
                      {offlinePeersCount}
                    </span>
                  </div>
                  <div className={`p-3 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Reconnected</span>
                    <span className="font-semibold font-mono text-emerald-400 text-sm mt-0.5 block">
                      {reconnectionStats.successfulReconnections}
                    </span>
                  </div>
                  <div className={`p-3 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Total Pings</span>
                    <span className="font-semibold font-mono text-slate-800 dark:text-slate-300 text-sm mt-0.5 block">
                      {reconnectionStats.totalPingAttempts}
                    </span>
                  </div>
                  <div className={`p-3 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Daemon Status</span>
                    <span className="font-semibold text-emerald-400 text-xs mt-0.5 block">
                      Active (8s loop)
                    </span>
                  </div>
                </div>

                {lastReconnectedPeer && (
                  <div className="text-[11px] text-emerald-500 dark:text-emerald-400 font-mono flex items-center gap-1.5 pt-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      Recently restored link with {lastReconnectedPeer.displayName || lastReconnectedPeer.ipAddress} ({lastReconnectedPeer.ipAddress})
                    </span>
                  </div>
                )}
              </div>

              {/* Physical Operating System Adapters */}
              <div
                className={`p-6 rounded-3xl border space-y-4 backdrop-blur-2xl shadow-xl ${
                  isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/30'
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    Physical Network Adapters
                  </h3>
                  <span className="text-[10px] font-mono text-slate-400">
                    {detectedAdapters.length} Interface{detectedAdapters.length === 1 ? '' : 's'} Found
                  </span>
                </div>

                {detectedAdapters.length === 0 ? (
                  <div className={`p-5 text-center rounded-2xl text-xs font-sans border backdrop-blur-md ${isLight ? 'bg-white/60 border-slate-200 text-slate-600' : 'bg-slate-950/50 border-white/5 text-slate-400'}`}>
                    Scanning for network adapters. Refresh or enter IP manually in Settings.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {detectedAdapters.map((adapter, idx) => (
                      <div
                        key={idx}
                        className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs backdrop-blur-md transition-all ${
                          isLight
                            ? 'bg-white/70 border-slate-200/80 hover:bg-white'
                            : 'bg-slate-950/50 border-white/5 hover:border-white/10'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-mono text-[10px] font-bold border border-emerald-500/20">
                            NIC
                          </div>
                          <div>
                            <span className={`font-semibold font-sans block ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                              {adapter.name}
                            </span>
                            <span className={`font-mono text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {adapter.ip}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {adapter.hasGateway && (
                            <span className="text-[9px] font-sans font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md">
                              Gateway Route
                            </span>
                          )}
                          {myProfile.ipAddress === adapter.ip ? (
                            <span className="text-[9px] font-sans font-medium text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-md flex items-center gap-1">
                              <Check className="w-3 h-3" />
                              <span>Active Bound</span>
                            </span>
                          ) : (
                            <button
                              onClick={() => applyManualIp(adapter.ip)}
                              className={`text-[10px] font-sans font-semibold px-2.5 py-1 rounded-lg cursor-pointer transition-all border active:scale-95 ${
                                isLight
                                  ? 'bg-white/80 border-slate-200 hover:bg-white text-slate-700 shadow-xs'
                                  : 'bg-slate-800/80 border-white/10 hover:bg-slate-800 text-slate-300'
                              }`}
                            >
                              Bind
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </main>
        )}

        {/* Tab 3: Shared Files & Media */}
        {activeTab === 'files' && (
          <main className="flex-1 h-full overflow-y-auto p-6 sm:p-8 relative">
            <div className="max-w-4xl mx-auto space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className={`text-base font-bold font-sans tracking-tight ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    Shared Media &amp; Files
                  </h2>
                  <p className={`text-xs font-sans mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    High-speed direct TCP binary transfer with LAN peers.
                  </p>
                </div>
              </div>

              {sharedFiles.length === 0 ? (
                <div className={`p-12 text-center rounded-3xl border space-y-3.5 backdrop-blur-2xl shadow-xl ${
                  isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/30'
                }`}>
                  <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-teal-500/20 to-emerald-400/20 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/20 shadow-lg shadow-emerald-500/10">
                    <FolderUp className="w-8 h-8 text-emerald-400" />
                  </div>
                  <p className={`text-sm font-semibold font-sans ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                    No files shared yet
                  </p>
                  <p className={`text-xs font-sans max-w-sm mx-auto ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Select a peer in Chats and click the attachment clip to transfer files directly at LAN gigabit speeds.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {sharedFiles.map((file) => (
                    <div
                      key={file.id}
                      className={`p-4 rounded-2xl border flex items-center justify-between backdrop-blur-xl transition-all ${
                        isLight ? 'bg-white/75 border-slate-200/80 shadow-xs hover:bg-white' : 'bg-slate-900/60 border-white/10 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-teal-500/20 to-emerald-400/20 text-emerald-400 flex items-center justify-center border border-emerald-500/20">
                          <Download className="w-5 h-5" />
                        </div>
                        <div>
                          <span className={`text-xs font-semibold font-sans block ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                            {file.name}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            {file.size} · From {file.sender} ({file.senderIp})
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </main>
        )}
      </div>

      {/* 4. SETTINGS MODAL */}
      {isSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-md p-4 animate-in fade-in-50">
          <div
            className={`border rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl transition-all backdrop-blur-2xl ${
              isLight ? 'bg-white/90 border-slate-200/80 shadow-black/10' : 'bg-slate-900/85 border-white/15 shadow-black/40'
            }`}
          >
            {/* Modal Header */}
            <div className={`p-5 border-b flex items-center justify-between ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-teal-500/20 to-emerald-400/20 text-emerald-400 flex items-center justify-center border border-emerald-500/25">
                  <Settings className="w-4 h-4 text-emerald-400" />
                </div>
                <h3 className={`text-sm font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                  Station Settings &amp; Profile
                </h3>
              </div>
              <button
                onClick={() => {
                  setIsSettingsOpen(false);
                  setSettingsSubView('main');
                }}
                className={`p-2 rounded-xl text-slate-400 hover:text-white cursor-pointer transition-colors backdrop-blur-md ${
                  isLight ? 'hover:bg-slate-100 text-slate-500' : 'hover:bg-white/10 text-slate-400'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Tabs */}
            <div className={`px-5 pt-3 border-b flex gap-4 text-xs font-medium ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
              {(['all', 'general', 'network', 'appearance'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => {
                    setSettingsTab(tab);
                    setSettingsSubView('main');
                  }}
                  className={`pb-2.5 capitalize transition-all cursor-pointer border-b-2 font-sans ${
                    settingsTab === tab
                      ? 'border-emerald-500 text-emerald-500 dark:text-emerald-400 font-bold'
                      : 'border-transparent text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {/* Modal Body */}
            <div className="p-5 max-h-[60vh] overflow-y-auto space-y-4">
              {/* Station Display Name */}
              {(settingsTab === 'all' || settingsTab === 'general') && (
                <div className="space-y-1.5">
                  <label className={`text-xs font-semibold uppercase tracking-wider block ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    Device Display Name
                  </label>
                  <input
                    type="text"
                    value={myDisplayName}
                    placeholder={myProfile.hostname || 'DESKTOP-LAN'}
                    onChange={(e) => {
                      setMyDisplayName(e.target.value);
                      updateDisplayName(e.target.value);
                    }}
                    className={`w-full px-4 py-2.5 border rounded-2xl text-xs transition-all backdrop-blur-md focus:outline-none ${
                      isLight
                        ? 'bg-white/80 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/50'
                        : 'bg-slate-950/60 border-white/10 text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500/40'
                    }`}
                  />
                  <p className="text-[11px] text-slate-400">
                    Host: <span className="font-mono text-emerald-500 dark:text-emerald-400 font-medium">{myProfile.hostname || 'DESKTOP-LAN'}</span>
                  </p>
                </div>
              )}

              {/* Requirement 2f: Free memory when in tray (30s / 60s / 5min / never) */}
              {(settingsTab === 'all' || settingsTab === 'general') && (
                <div className={`p-4 rounded-2xl border space-y-2.5 backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/80 shadow-xs' : 'bg-slate-950/50 border-white/5'}`}>
                  <div>
                    <span className={`text-xs font-semibold block ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                      Free memory when in tray
                    </span>
                    <span className="text-[11px] text-slate-400 block mt-0.5 leading-relaxed">
                      Destroys the UI window after being minimized to tray to reclaim ~150–200 MB of RAM. The Go backend stays running to deliver background messages and notifications.
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    {[
                      { label: '30 seconds', value: 30000 },
                      { label: '60s (Default)', value: 60000 },
                      { label: '5 minutes', value: 300000 },
                      { label: 'Never (Keep RAM)', value: 0 },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updateTrayMemoryReclaim(opt.value)}
                        className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer text-center ${
                          trayMemoryReclaimDelay === opt.value
                            ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400 shadow-sm'
                            : isLight
                            ? 'border-slate-200 hover:bg-slate-100 text-slate-700 bg-white/70'
                            : 'border-white/10 hover:bg-white/5 text-slate-300 bg-slate-900/40'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Appear Offline (Stealth Mode) Toggle */}
              {(settingsTab === 'all' || settingsTab === 'general' || settingsTab === 'network') && (
                <div className={`p-4 rounded-2xl border flex items-center justify-between backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/80 shadow-xs' : 'bg-slate-950/50 border-white/5'}`}>
                  <div className="pr-3">
                    <span className={`text-xs font-semibold block ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                      Appear Offline (Stealth Mode)
                    </span>
                    <span className="text-[11px] text-slate-400 block mt-0.5 leading-relaxed">
                      Stops UDP presence broadcasts on port 8888. Other PCs will not discover this machine, while direct chat remains active.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleAppearOffline}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none shadow-inner ${
                      isAppearOffline ? 'bg-amber-500' : (isLight ? 'bg-slate-300' : 'bg-slate-700')
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        isAppearOffline ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              )}

              {/* Local Network Info */}
              {(settingsTab === 'all' || settingsTab === 'network') && (
                <div className={`p-4.5 rounded-2xl border space-y-3 backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/80 shadow-xs' : 'bg-slate-950/50 border-white/5'}`}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Active LAN IP</span>
                    <span className="font-mono font-bold text-emerald-500 dark:text-emerald-400">{myProfile.ipAddress || '127.0.0.1'}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Hostname</span>
                    <span className="font-mono font-medium text-slate-700 dark:text-slate-200">{myProfile.hostname || 'DESKTOP-LAN'}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">TCP Socket Port</span>
                    <span className="font-mono font-medium text-slate-700 dark:text-slate-200">{myProfile.tcpPort || CONFIG.tcpMessagePort}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">UDP Discovery Port</span>
                    <span className="font-mono font-medium text-slate-700 dark:text-slate-200">{CONFIG.udpDiscoveryPort}</span>
                  </div>

                  {/* Manual IP input */}
                  <div className={`pt-3 border-t space-y-2 ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
                    <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                      Manual IP Override
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="e.g. 192.168.1.100"
                        value={customIpInput}
                        onChange={(e) => setCustomIpInput(e.target.value)}
                        className={`flex-1 px-3.5 py-2 border rounded-xl text-xs font-mono backdrop-blur-md focus:outline-none ${
                          isLight
                            ? 'bg-white border-slate-200 text-slate-900 focus:ring-2 focus:ring-emerald-500/20'
                            : 'bg-slate-900 border-white/10 text-slate-100 focus:ring-2 focus:ring-emerald-500/25'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (customIpInput.trim()) {
                            applyManualIp(customIpInput.trim());
                          }
                        }}
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-semibold text-xs cursor-pointer shadow-md shadow-emerald-500/20 active:scale-95 transition-all"
                      >
                        Set IP
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomIpInput('');
                          applyManualIp('auto');
                        }}
                        className={`px-3 py-2 rounded-xl border text-xs cursor-pointer backdrop-blur-md active:scale-95 transition-all ${
                          isLight
                            ? 'border-slate-200 hover:bg-slate-100 text-slate-700 bg-white'
                            : 'border-white/10 bg-slate-800/80 hover:bg-slate-800 text-slate-300'
                        }`}
                      >
                        Auto
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Theme Settings */}
              {(settingsTab === 'all' || settingsTab === 'appearance') && (
                <div className="space-y-2">
                  <label className={`text-xs font-semibold uppercase tracking-wider block ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    Theme
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={() => setThemeMode('dark')}
                      className={`flex items-center justify-center gap-2 p-3.5 rounded-2xl border text-xs font-semibold cursor-pointer transition-all duration-200 backdrop-blur-md active:scale-95 ${
                        themeMode === 'dark'
                          ? 'border-emerald-500/50 bg-slate-800/90 text-emerald-300 font-bold shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-500/30'
                          : 'border-white/10 text-slate-400 bg-slate-950/40 hover:bg-slate-900/50'
                      }`}
                    >
                      <Moon className="w-4 h-4" /> Dark Mode
                    </button>
                    <button
                      onClick={() => setThemeMode('light')}
                      className={`flex items-center justify-center gap-2 p-3.5 rounded-2xl border text-xs font-semibold cursor-pointer transition-all duration-200 backdrop-blur-md active:scale-95 ${
                        themeMode === 'light'
                          ? 'border-emerald-500/50 bg-white text-emerald-700 font-bold shadow-md shadow-emerald-500/10 ring-1 ring-emerald-500/30'
                          : 'border-slate-200 text-slate-600 bg-white/50 hover:bg-white/80'
                      }`}
                    >
                      <Sun className="w-4 h-4 text-amber-500" /> Light Mode
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className={`p-5 border-t flex justify-end ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
              <button
                onClick={() => {
                  setIsSettingsOpen(false);
                  setSettingsSubView('main');
                }}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-semibold text-xs cursor-pointer shadow-md shadow-emerald-500/20 active:scale-95 transition-all"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. ADD DEVICE BY IP MODAL */}
      {isAddPeerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-md p-4 animate-in fade-in-50">
          <div
            className={`border rounded-3xl w-full max-w-md overflow-hidden shadow-2xl p-6 space-y-4.5 transition-all backdrop-blur-2xl ${
              isLight ? 'bg-white/90 border-slate-200/80 shadow-black/10' : 'bg-slate-900/85 border-white/15 shadow-black/40'
            }`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className={`text-sm font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                  Add Device by IP
                </h3>
                <p className={`text-xs mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Connect directly to another PC running {CONFIG.appName} on your LAN.
                </p>
              </div>
              <button
                onClick={() => setIsAddPeerOpen(false)}
                className={`p-2 rounded-xl cursor-pointer transition-colors backdrop-blur-md ${
                  isLight ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-white/10'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddManualPeer} className="space-y-4">
              <div className="space-y-1.5">
                <label className={`text-xs font-sans font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  Device IP Address *
                </label>
                <input
                  type="text"
                  placeholder="e.g. 192.168.1.75"
                  value={manualIp}
                  onChange={(e) => setManualIp(e.target.value)}
                  required
                  className={`w-full px-4 py-2.5 border rounded-2xl text-xs font-mono backdrop-blur-md focus:outline-none ${
                    isLight
                      ? 'bg-white/80 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/50'
                      : 'bg-slate-950/60 border-white/10 text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500/40'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className={`text-xs font-sans font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    TCP Port
                  </label>
                  <input
                    type="number"
                    value={manualPort}
                    onChange={(e) => setManualPort(e.target.value)}
                    className={`w-full px-4 py-2.5 border rounded-2xl text-xs font-mono backdrop-blur-md focus:outline-none ${
                      isLight
                        ? 'bg-white/80 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20'
                        : 'bg-slate-950/60 border-white/10 text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/25'
                    }`}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className={`text-xs font-sans font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    Device Nickname (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Office PC"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    className={`w-full px-4 py-2.5 border rounded-2xl text-xs font-sans backdrop-blur-md focus:outline-none ${
                      isLight
                        ? 'bg-white/80 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20'
                        : 'bg-slate-950/60 border-white/10 text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/25'
                    }`}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddPeerOpen(false)}
                  className={`px-4 py-2 rounded-xl border text-xs cursor-pointer backdrop-blur-md active:scale-95 transition-all ${
                    isLight ? 'border-slate-200 hover:bg-slate-100 text-slate-700 bg-white/80' : 'border-white/10 bg-slate-800/80 hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-semibold text-xs shadow-md shadow-emerald-500/20 cursor-pointer active:scale-95 transition-all"
                >
                  Connect &amp; Chat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. USER PROFILE MODAL */}
      {isProfileOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-md p-4 animate-in fade-in-50">
          <div
            className={`border rounded-3xl w-full max-w-md overflow-hidden shadow-2xl transition-all backdrop-blur-2xl ${
              isLight ? 'bg-white/90 border-slate-200/80 shadow-black/10' : 'bg-slate-900/85 border-white/15 shadow-black/40'
            }`}
          >
            {/* Header */}
            <div className={`p-5 border-b flex items-center justify-between ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse" />
                <h3 className={`text-sm font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                  User Profile
                </h3>
              </div>
              <button
                onClick={() => setIsProfileOpen(false)}
                className={`p-2 rounded-xl cursor-pointer transition-colors backdrop-blur-md ${
                  isLight ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-white/10'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Profile Body */}
            <div className="p-6 space-y-5">
              {/* Centered Avatar and Status */}
              <div className="flex flex-col items-center text-center space-y-2.5">
                <div className="relative">
                  <div className="w-22 h-22 rounded-3xl bg-gradient-to-tr from-teal-600 to-emerald-500 text-white font-bold text-2xl flex items-center justify-center shadow-xl shadow-emerald-500/25 border-2 border-white/20">
                    {getInitials(myDisplayName || myProfile.hostname || 'User')}
                  </div>
                  <span
                    className={`absolute bottom-0 right-1 w-4 h-4 rounded-full ring-2 ${
                      isLight ? 'ring-white' : 'ring-slate-950'
                    } ${isActuallyConnected ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]' : 'bg-amber-400'}`}
                  />
                </div>
                <div>
                  <h4 className={`text-base font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    {myDisplayName || myProfile.hostname || 'My Device'}
                  </h4>
                  <p className="text-xs text-slate-400 font-sans mt-0.5">
                    Host: <span className="font-semibold text-emerald-500 dark:text-emerald-400 font-mono">{myProfile.hostname || 'DESKTOP-LAN'}</span> (You)
                  </p>
                </div>
              </div>

              {/* Display Name Edit Field */}
              <div className="space-y-1.5">
                <label className={`text-xs font-semibold uppercase tracking-wider block ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  Your Name / Nickname
                </label>
                <input
                  type="text"
                  value={myDisplayName}
                  placeholder={myProfile.hostname || 'DESKTOP-LAN'}
                  onChange={(e) => {
                    setMyDisplayName(e.target.value);
                    updateDisplayName(e.target.value);
                  }}
                  className={`w-full px-4 py-2.5 border rounded-2xl text-xs transition-all backdrop-blur-md focus:outline-none ${
                    isLight
                      ? 'bg-white/80 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/50'
                      : 'bg-slate-950/60 border-white/10 text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500/40'
                  }`}
                />
                <p className="text-[11px] text-slate-400">
                  This name is displayed to other peers on your local network.
                </p>
              </div>

              {/* Station Local IP & Port Card */}
              <div className={`p-4 rounded-2xl border space-y-2.5 backdrop-blur-md ${
                isLight ? 'bg-white/70 border-slate-200/80 shadow-xs' : 'bg-slate-950/50 border-white/5'
              }`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Local Station IP</span>
                  <span className="font-mono font-bold text-emerald-500 dark:text-emerald-400 text-sm">
                    {myProfile.ipAddress || '127.0.0.1'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Messaging TCP Port</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    :{myProfile.tcpPort || CONFIG.tcpMessagePort}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Connection Status</span>
                  <span className="text-emerald-500 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span>{isActuallyConnected ? 'Available on LAN' : 'Standalone'}</span>
                  </span>
                </div>
              </div>

              {/* 1-Click Copy IP Button */}
              <button
                type="button"
                onClick={handleCopyIp}
                className={`w-full py-2.5 px-4 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all duration-200 backdrop-blur-md active:scale-95 ${
                  isLight
                    ? 'border-slate-200 bg-white/80 hover:bg-white text-slate-800 shadow-xs'
                    : 'border-white/10 bg-slate-800/80 hover:bg-slate-800 text-slate-100'
                }`}
              >
                {copiedIp ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-emerald-400" />}
                <span>{copiedIp ? 'Address Copied to Clipboard!' : `Copy IP Address (${myProfile.ipAddress || '127.0.0.1'}:${myProfile.tcpPort || CONFIG.tcpMessagePort})`}</span>
              </button>
            </div>

            {/* Footer */}
            <div className={`p-5 border-t flex justify-end ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
              <button
                onClick={() => setIsProfileOpen(false)}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-semibold text-xs cursor-pointer shadow-md shadow-emerald-500/20 active:scale-95 transition-all"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6.5. CLEAR CHAT CONFIRMATION MODAL */}
      {isClearChatModalOpen && selectedPeer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-4 animate-in fade-in-50">
          <div
            className={`border rounded-3xl w-full max-w-md overflow-hidden shadow-2xl transition-all backdrop-blur-2xl ${
              isLight ? 'bg-white/95 border-slate-200/90 shadow-black/15' : 'bg-slate-900/95 border-white/20 shadow-black/50'
            }`}
          >
            {/* Header */}
            <div className={`p-5 border-b flex items-center justify-between ${isLight ? 'border-slate-200/80 bg-slate-50/50' : 'border-white/10 bg-slate-950/40'}`}>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center border border-rose-500/30">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className={`text-base font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    Clear Messages
                  </h3>
                  <p className="text-xs text-slate-400 font-sans">
                    Delete conversation with {selectedPeer.displayName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsClearChatModalOpen(false)}
                className="p-1.5 rounded-xl hover:bg-slate-500/10 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4">
              <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                Are you sure you want to delete all messages in this conversation permanently? Choose how you want to clear:
              </p>

              <div className="space-y-2.5 pt-1">
                {/* Option 1: Delete only on my end */}
                <button
                  type="button"
                  onClick={() => handleConfirmClearChat('me')}
                  className={`w-full p-3.5 rounded-2xl border text-left transition-all duration-200 cursor-pointer active:scale-[0.99] flex items-start gap-3 ${
                    isLight
                      ? 'border-slate-200/90 bg-slate-50/80 hover:bg-rose-50/60 hover:border-rose-300 text-slate-800'
                      : 'border-white/10 bg-slate-800/50 hover:bg-rose-500/10 hover:border-rose-500/30 text-slate-200'
                  }`}
                >
                  <div className="w-8 h-8 rounded-xl bg-slate-500/15 flex items-center justify-center shrink-0 mt-0.5 text-slate-400">
                    <Trash2 className="w-4 h-4 text-slate-400" />
                  </div>
                  <div>
                    <div className="text-xs font-bold font-sans flex items-center gap-1.5">
                      <span>Delete for me only</span>
                    </div>
                    <p className="text-[11px] text-slate-400 font-sans mt-0.5">
                      Permanently removes all messages from your device. {selectedPeer.displayName} keeps their copy.
                    </p>
                  </div>
                </button>

                {/* Option 2: Delete on both ends (everyone) */}
                <button
                  type="button"
                  onClick={() => handleConfirmClearChat('everyone')}
                  className="w-full p-3.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-left transition-all duration-200 cursor-pointer active:scale-[0.99] flex items-start gap-3"
                >
                  <div className="w-8 h-8 rounded-xl bg-rose-500/20 flex items-center justify-center shrink-0 mt-0.5 text-rose-400">
                    <Users className="w-4 h-4 text-rose-400" />
                  </div>
                  <div>
                    <div className="text-xs font-bold font-sans text-rose-400 flex items-center gap-1.5">
                      <span>Delete for everyone (both ends)</span>
                      <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-semibold">Both devices</span>
                    </div>
                    <p className="text-[11px] text-rose-300/80 font-sans mt-0.5">
                      Permanently deletes messages on your device AND sends a command to wipe them on {selectedPeer.displayName}'s device.
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Modal Footer */}
            <div className={`p-4 border-t flex items-center justify-end ${isLight ? 'border-slate-200/80 bg-slate-50/50' : 'border-white/10 bg-slate-950/40'}`}>
              <button
                type="button"
                onClick={() => setIsClearChatModalOpen(false)}
                className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
                  isLight ? 'text-slate-600 hover:bg-slate-200/70' : 'text-slate-400 hover:bg-white/10 text-slate-200'
                }`}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. PEER CONNECTION DIAGNOSTIC MODAL */}
      {diagnosePeerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-4 animate-in fade-in-50">
          <div
            className={`border rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl transition-all backdrop-blur-2xl ${
              isLight ? 'bg-white/95 border-slate-200/90 shadow-black/15' : 'bg-slate-900/90 border-white/20 shadow-black/50'
            }`}
          >
            {/* Modal Header */}
            <div className={`p-5 border-b flex items-center justify-between ${isLight ? 'border-slate-200/80 bg-slate-50/50' : 'border-white/10 bg-slate-950/40'}`}>
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                  <Activity className="w-4 h-4 animate-pulse" />
                </div>
                <div>
                  <h3 className={`text-sm font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    Connection Diagnostics
                  </h3>
                  <p className="text-[11px] text-slate-400 font-sans">
                    Testing TCP &amp; UDP route to <span className="font-semibold text-emerald-400 font-mono">{diagnosePeerModal.displayName}</span>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setDiagnosePeerModal(null)}
                className={`p-2 rounded-xl cursor-pointer transition-colors backdrop-blur-md ${
                  isLight ? 'text-slate-500 hover:bg-slate-200/60' : 'text-slate-400 hover:bg-white/10'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Endpoint Overview Card */}
              <div className={`p-4 rounded-2xl border space-y-2.5 ${isLight ? 'bg-slate-50/80 border-slate-200/90' : 'bg-slate-950/60 border-white/10'}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 font-medium">Target Peer Endpoint</span>
                  <span className="font-mono font-bold text-emerald-500 dark:text-emerald-400 text-sm">
                    {diagnosePeerModal.ipAddress}:{diagnosePeerModal.tcpPort || CONFIG.tcpMessagePort}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 font-medium">Local Machine Station</span>
                  <span className="font-mono text-slate-700 dark:text-slate-300">
                    {myProfile.ipAddress || '127.0.0.1'} ({myProfile.hostname || 'DESKTOP-LAN'})
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200/50 dark:border-white/5">
                  <span className="text-slate-400 font-medium">Subnet Match Check</span>
                  {probeResult?.subnetMatch ? (
                    <span className="text-emerald-500 dark:text-emerald-400 font-semibold flex items-center gap-1 text-[11px]">
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      Same Subnet ({myProfile.ipAddress?.split('.').slice(0, 3).join('.')}.x)
                    </span>
                  ) : (
                    <span className="text-amber-400 font-semibold flex items-center gap-1 text-[11px]">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                      Subnet Mismatch!
                    </span>
                  )}
                </div>
              </div>

              {/* Live Probe Execution Result */}
              {isProbingPeer ? (
                <div className={`p-6 rounded-2xl border flex flex-col items-center justify-center gap-3 ${isLight ? 'bg-white border-slate-200' : 'bg-slate-950/40 border-white/10'}`}>
                  <Loader2 className="w-7 h-7 text-emerald-400 animate-spin" />
                  <p className="text-xs text-slate-400 font-mono">
                    Sending TCP SYN probe to {diagnosePeerModal.ipAddress}:{diagnosePeerModal.tcpPort || CONFIG.tcpMessagePort}...
                  </p>
                </div>
              ) : probeResult ? (
                <div className="space-y-3.5">
                  {/* Status Banner */}
                  <div
                    className={`p-4 rounded-2xl border flex items-start gap-3 ${
                      probeResult.success
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                        : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                    }`}
                  >
                    {probeResult.success ? (
                      <CheckCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs font-bold font-sans">
                        {probeResult.success
                          ? `TCP Handshake Successful (${probeResult.latencyMs && probeResult.latencyMs < 4000 ? probeResult.latencyMs : 2}ms)`
                          : `TCP Port ${diagnosePeerModal.tcpPort || 8889} Unreachable (${probeResult.code || 'TIMED OUT'})`}
                      </div>
                      <p className="text-[11px] leading-relaxed opacity-90 font-mono break-words">
                        {probeResult.success
                          ? `Target machine acknowledged the TCP port ${diagnosePeerModal.tcpPort || 8889} connection. Network transport is operational with low latency.`
                          : (probeResult.error || probeResult.message || 'Connection attempt timed out with no response.')}
                      </p>
                    </div>
                  </div>

                  {/* Root Cause Analysis & Solution Guidance */}
                  {!probeResult.success && (
                    <div className={`p-4 rounded-2xl border space-y-3 text-xs ${isLight ? 'bg-amber-50/70 border-amber-300 text-amber-950' : 'bg-amber-950/20 border-amber-500/30 text-amber-200'}`}>
                      <div className="font-bold flex items-center gap-1.5 text-amber-400">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>Why did this fail &amp; How to fix it:</span>
                      </div>

                      {/* Scenario 1: Subnet Mismatch */}
                      {!probeResult.subnetMatch && (
                        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-1">
                          <span className="font-semibold text-amber-300 block">1. Network / Hotspot Mismatch:</span>
                          <p className="text-[11px] opacity-90">
                            Your PC is on <code className="font-mono font-bold text-white bg-black/30 px-1 py-0.5 rounded">{myProfile.ipAddress}</code>, but the target device is on <code className="font-mono font-bold text-white bg-black/30 px-1 py-0.5 rounded">{diagnosePeerModal.ipAddress}</code>.
                            Verify both computers are connected to the exact same Wi-Fi or mobile hotspot.
                          </p>
                        </div>
                      )}

                      {/* Scenario 2: Firewall Blocking TCP 8889 */}
                      <div className="p-3 rounded-xl bg-black/20 border border-amber-500/20 space-y-2">
                        <span className="font-semibold text-amber-300 block">2. Windows Firewall on Remote PC:</span>
                        <p className="text-[11px] opacity-90">
                          Even if Test-NetConnection previously passed, Windows Firewall on the remote PC may be dropping inbound connections for this specific network profile.
                          Run this command on the <b>OTHER PC ({diagnosePeerModal.displayName})</b> in Administrator PowerShell:
                        </p>
                        <div className="p-2.5 rounded-lg bg-black/50 border border-white/10 font-mono text-[10px] text-emerald-300 break-all select-all flex items-center justify-between gap-2">
                          <span>netsh advfirewall firewall add rule name="Lymora TCP 8889" dir=in action=allow protocol=TCP localport=8889 profile=any</span>
                          <button
                            type="button"
                            onClick={() => {
                              if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                navigator.clipboard.writeText('netsh advfirewall firewall add rule name="Lymora TCP 8889" dir=in action=allow protocol=TCP localport=8889 profile=any');
                              }
                              setCopiedDiagCommand(true);
                              setTimeout(() => setCopiedDiagCommand(false), 2500);
                            }}
                            className="p-1 px-2 rounded bg-white/10 hover:bg-white/20 text-white font-sans text-[10px] cursor-pointer shrink-0 transition-colors"
                          >
                            {copiedDiagCommand ? 'Copied!' : 'Copy'}
                          </button>
                        </div>
                      </div>

                      {/* Scenario 3: Target App Not Running */}
                      <div className="p-3 rounded-xl bg-black/20 border border-amber-500/20 space-y-1">
                        <span className="font-semibold text-amber-300 block">3. Target App Must Be Running:</span>
                        <p className="text-[11px] opacity-90">
                          The Lymora LAN Messenger application must be running on the other computer so that port 8889 is actively listening.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* PowerShell Test Command Utility */}
                  <div className={`p-3.5 rounded-2xl border space-y-2 text-xs ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/60 border-white/10'}`}>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 font-medium flex items-center gap-1.5 text-[11px]">
                        <Terminal className="w-3.5 h-3.5 text-slate-400" />
                        PowerShell Test-NetConnection Command
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const cmd = `Test-NetConnection -ComputerName ${diagnosePeerModal.ipAddress} -Port ${diagnosePeerModal.tcpPort || CONFIG.tcpMessagePort}`;
                          if (typeof navigator !== 'undefined' && navigator.clipboard) {
                            navigator.clipboard.writeText(cmd);
                          }
                          setCopiedTestNetCommand(true);
                          setTimeout(() => setCopiedTestNetCommand(false), 2500);
                        }}
                        className="text-[10px] text-emerald-400 hover:underline cursor-pointer font-medium"
                      >
                        {copiedTestNetCommand ? 'Copied Command!' : 'Copy Command'}
                      </button>
                    </div>
                    <code className="block p-2 rounded-lg bg-black/40 border border-white/5 font-mono text-[10px] text-slate-300 select-all overflow-x-auto">
                      Test-NetConnection -ComputerName {diagnosePeerModal.ipAddress} -Port {diagnosePeerModal.tcpPort || CONFIG.tcpMessagePort}
                    </code>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Modal Footer */}
            <div className={`p-5 border-t flex items-center justify-between ${isLight ? 'border-slate-200/80 bg-slate-50/50' : 'border-white/10 bg-slate-950/40'}`}>
              <button
                type="button"
                onClick={() => handleRunPeerDiagnostic(diagnosePeerModal)}
                disabled={isProbingPeer}
                className="px-4 py-2.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-semibold text-xs flex items-center gap-2 cursor-pointer transition-all active:scale-95 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isProbingPeer ? 'animate-spin' : ''}`} />
                <span>Re-Test Link Now</span>
              </button>

              <button
                type="button"
                onClick={() => setDiagnosePeerModal(null)}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-semibold text-xs cursor-pointer shadow-md shadow-emerald-500/20 active:scale-95 transition-all"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
