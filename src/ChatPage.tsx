'use client';

/**
 * LAN Messenger - WhatsApp-Inspired Serverless Peer-to-Peer Desktop LAN Messenger
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import IdentityCard, { getInitials } from './components/IdentityCard';
import { useNetworkInterface } from './utils/hooks';
import { CONFIG } from './config/env';
import { messengerApi } from './services/api';
import { messengerSocket } from './services/socket';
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
  const [testTargetIp, setTestTargetIp] = useState('');
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [copiedFirewallCmd, setCopiedFirewallCmd] = useState(false);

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
            const newPeers = Array.from(map.values());
            if (prev.length === newPeers.length) {
              const isSame = prev.every((p, idx) => {
                const np = newPeers[idx];
                return (
                  np &&
                  np.id === p.id &&
                  np.status === p.status &&
                  np.displayName === p.displayName &&
                  np.ipAddress === p.ipAddress
                );
              });
              if (isSame) return prev;
            }
            return newPeers;
          });
        }
      } catch {} finally {
        inFlight = false;
      }
    };

    syncPeers();
    const interval = setInterval(syncPeers, 3000);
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
    interfaceName: string;
    ipAddress: string;
    lastDiscoveryPacketSent: string;
    lastDiscoveryPacketRecv: string;
    peersFound: number;
    appearOffline: boolean;
  }>({
    backendReachable: true,
    udpBound: true,
    tcpBound: true,
    interfaceName: '',
    ipAddress: '',
    lastDiscoveryPacketSent: 'Active',
    lastDiscoveryPacketRecv: 'Listening',
    peersFound: 0,
    appearOffline: false,
  });

  const [isAppearOffline, setIsAppearOffline] = useState(false);

  useEffect(() => {
    let mounted = true;
    const fetchDiag = async () => {
      try {
        const res = await fetch(`${CONFIG.backendUrl}/api/diagnostics`);
        if (res.ok && mounted) {
          const data = await res.json();
          setDiagInfo({
            backendReachable: true,
            udpBound: data.udpBound ?? true,
            tcpBound: data.tcpBound ?? true,
            interfaceName: data.interfaceName || myProfile.hostname || 'LAN Adapter',
            ipAddress: data.ipAddress || myProfile.ipAddress || '127.0.0.1',
            lastDiscoveryPacketSent: data.lastDiscoveryPacketSent || 'Active',
            lastDiscoveryPacketRecv: data.lastDiscoveryPacketRecv || 'Waiting...',
            peersFound: data.peersFound ?? peers.length,
            appearOffline: data.appearOffline ?? false,
          });
          if (data.appearOffline !== undefined) {
            setIsAppearOffline(data.appearOffline);
          }
        }
      } catch {
        if (mounted) {
          setDiagInfo((prev) => ({ ...prev, backendReachable: false }));
        }
      }
    };
    fetchDiag();
    const interval = setInterval(fetchDiag, 4000);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [myProfile.hostname, myProfile.ipAddress, peers.length]);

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

  // Connect socket and listen for real-time peer typing status events
  useEffect(() => {
    messengerSocket.connect();

    const unsubscribe = messengerSocket.on('typing', (data: any) => {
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

      if (data.isTyping) {
        setTypingPeers((prev) => {
          const next = new Map(prev);
          next.set(senderId, Date.now());
          return next;
        });

        // Clear existing auto-clear timer for this sender
        if (peerTypingTimersRef.current.has(senderId)) {
          clearTimeout(peerTypingTimersRef.current.get(senderId));
        }

        // 2-second debounce for clearing the indicator
        const timer = setTimeout(() => {
          setTypingPeers((prev) => {
            const next = new Map(prev);
            next.delete(senderId);
            return next;
          });
          peerTypingTimersRef.current.delete(senderId);
        }, 2000);

        peerTypingTimersRef.current.set(senderId, timer);
      } else {
        // Explicit typing: false event received
        if (peerTypingTimersRef.current.has(senderId)) {
          clearTimeout(peerTypingTimersRef.current.get(senderId));
          peerTypingTimersRef.current.delete(senderId);
        }
        setTypingPeers((prev) => {
          const next = new Map(prev);
          next.delete(senderId);
          return next;
        });
      }
    });

    return () => {
      unsubscribe();
      // Clean up all pending debounce timers
      peerTypingTimersRef.current.forEach((t) => clearTimeout(t));
      peerTypingTimersRef.current.clear();
      if (myTypingDebounceTimerRef.current) {
        clearTimeout(myTypingDebounceTimerRef.current);
      }
    };
  }, [myDisplayName, myProfile.displayName, myProfile.hostname, myProfile.ipAddress]);

  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);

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

  // Keep selectedPeerId valid when peers list updates
  useEffect(() => {
    if (selectedPeerId && selectedPeerId !== 'self-station' && !peers.some((p) => p.id === selectedPeerId)) {
      setSelectedPeerId(null);
    }
  }, [peers, selectedPeerId]);

  const [messages, setMessages] = useState<Record<string, Message[]>>({});
  const [sharedFiles, setSharedFiles] = useState<SharedFile[]>([]);

  const isActuallyConnected =
    (myProfile.ipAddress && myProfile.ipAddress !== '127.0.0.1') || networkStatus === 'ACTIVE';

  const selectedPeer =
    selectedPeerId === 'self-station'
      ? selfPeer
      : peers.find((p) => p.id === selectedPeerId) || null;

  // Filter peers based on search query and active WhatsApp-style chip filter
  const filteredPeers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    // Determine if self matches search query
    const selfMatches =
      !q ||
      selfPeer.displayName.toLowerCase().includes(q) ||
      (selfPeer.hostname && selfPeer.hostname.toLowerCase().includes(q)) ||
      selfPeer.ipAddress.includes(q) ||
      'you'.includes(q) ||
      'myself'.includes(q) ||
      'self'.includes(q);

    const remotePeers = peers.filter((p) => {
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
        const pMsgs = messages[p.id] || [];
        const hasUnread = pMsgs.some((m) => !m.outgoing);
        return hasUnread;
      }
      return true;
    });

    // Requirement: Never list own machine in peers list
    return remotePeers;
  }, [peers, searchQuery, chatFilter, favoritePeerIds, messages]);

  // Compute unread counts
  const totalUnreadCount = useMemo(() => {
    let count = 0;
    Object.keys(messages).forEach((peerId) => {
      const pMsgs = messages[peerId] || [];
      if (pMsgs.some((m) => !m.outgoing)) {
        count++;
      }
    });
    return count;
  }, [messages]);

  // Message sending state for non-blocking UI and cancellation
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [sendErrorNotice, setSendErrorNotice] = useState<{ peerId: string; message: string } | null>(null);
  const activeSendAbortRef = useRef<AbortController | null>(null);

  const handleCancelSend = () => {
    if (activeSendAbortRef.current) {
      activeSendAbortRef.current.abort('User cancelled sending');
      activeSendAbortRef.current = null;
    }
    setIsSendingMessage(false);
  };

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

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !selectedPeerId || isSendingMessage) return;

    const currentText = inputText.trim();
    const targetId = selectedPeerId;
    setInputText('');
    setSendErrorNotice(null);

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

    const tempMsgId = 'msg-' + Math.random().toString(36).substring(7);
    const newMsg: Message = {
      id: tempMsgId,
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

    setIsSendingMessage(true);
    const abortController = new AbortController();
    activeSendAbortRef.current = abortController;

    try {
      const response = await messengerApi.sendMessage(
        {
          targetPeerId: targetId,
          body: currentText,
          type: 'text',
        },
        abortController.signal,
        4500 // 4.5 second fail-fast timeout
      );

      const isDelivered = response && response.status !== 'FAILED';
      setMessages((prev) => {
        const peerMsgs = prev[targetId] || [];
        return {
          ...prev,
          [targetId]: peerMsgs.map((m) =>
            m.id === tempMsgId
              ? {
                  ...m,
                  id: response.id || m.id,
                  status: isDelivered ? 'DELIVERED' : 'FAILED',
                  errorMessage: isDelivered ? undefined : 'Delivery failed: Peer unreachable on TCP 8889',
                }
              : m
          ),
        };
      });

      if (!isDelivered) {
        setSendErrorNotice({
          peerId: targetId,
          message: `Delivery failed: Target peer at ${targetId} is unreachable. Check if Windows Firewall is blocking TCP 8889 or if device is offline.`,
        });
      }
    } catch (err: any) {
      const isAborted = abortController.signal.aborted;
      const errorMsg = isAborted
        ? 'Message sending cancelled.'
        : `Delivery timed out: Peer at ${targetId} is unreachable. Check firewall (TCP 8889) or network connection.`;

      setMessages((prev) => {
        const peerMsgs = prev[targetId] || [];
        return {
          ...prev,
          [targetId]: peerMsgs.map((m) =>
            m.id === tempMsgId
              ? {
                  ...m,
                  status: 'FAILED',
                  errorMessage: errorMsg,
                }
              : m
          ),
        };
      });

      setSendErrorNotice({
        peerId: targetId,
        message: errorMsg,
      });
    } finally {
      if (activeSendAbortRef.current === abortController) {
        activeSendAbortRef.current = null;
      }
      setIsSendingMessage(false);
    }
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

  const handleTestConnection = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanIp = testTargetIp.trim();
    if (!cleanIp) return;

    setIsTestingConnection(true);
    setTestResult(null);

    try {
      const port = CONFIG.tcpMessagePort;
      const res = await messengerApi.pingPeer(cleanIp, port);
      if (res.reachable || res.status === 'ONLINE') {
        setTestResult({
          success: true,
          message: `Success! Device at ${cleanIp}:${port} responded on TCP socket. It is now registered and marked ONLINE!`,
        });
        const peerId = `${cleanIp}:${port}`;
        setPeers((prev) => {
          if (prev.some((p) => p.id === peerId)) {
            return prev.map((p) => (p.id === peerId ? { ...p, status: 'ONLINE', lastSeenEpochMs: Date.now() } : p));
          }
          return [
            {
              id: peerId,
              displayName: `Station-${cleanIp}`,
              ipAddress: cleanIp,
              tcpPort: port,
              status: 'ONLINE',
              lastSeenEpochMs: Date.now(),
              deviceType: 'laptop',
            },
            ...prev,
          ];
        });
      } else {
        setTestResult({
          success: false,
          message: `Unable to connect to ${cleanIp}:${port}. Verify: 1) ${CONFIG.appName} is running on the other PC, 2) Windows Firewall allows TCP 8889 on both PCs, 3) Both devices share the same Wi-Fi.`,
        });
      }
    } catch (err: any) {
      setTestResult({
        success: false,
        message: `Error testing connection to ${cleanIp}: ${err.message || 'Timeout'}. Verify Windows Firewall allows port 8889.`,
      });
    } finally {
      setIsTestingConnection(false);
    }
  };

  const handleCopyFirewallCmd = () => {
    const cmd = `New-NetFirewallRule -DisplayName "Lymora LAN TCP" -Direction Inbound -LocalPort 8889 -Protocol TCP -Action Allow -Profile Any; New-NetFirewallRule -DisplayName "Lymora LAN UDP" -Direction Inbound -LocalPort 8888 -Protocol UDP -Action Allow -Profile Any`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(cmd);
    }
    setCopiedFirewallCmd(true);
    setTimeout(() => setCopiedFirewallCmd(false), 2500);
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

  const rawMessages = selectedPeer ? messages[selectedPeer.id] || [] : [];
  const dayGroups: { label: string; msgs: Message[] }[] = [];
  rawMessages.forEach((m) => {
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
      className={`relative flex flex-col h-screen w-screen font-sans antialiased overflow-hidden select-none transition-colors duration-300 ${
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
                {peers.length}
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
                  {peers.filter((p) => p.status === 'ONLINE').length + 1}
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
                    status="ONLINE"
                    isSelected={isSelected}
                    isLight={isLight}
                    isFavorite={isFav}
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
                      } ${selectedPeer.status === 'ONLINE' || selectedPeer.id === 'self-station' ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-amber-400'}`}
                    />
                  </div>
                  <div>
                    <div className={`text-sm font-bold font-sans tracking-tight flex items-center gap-1.5 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                      <span>{selectedPeer.id === 'self-station' ? `${selectedPeer.displayName} (You)` : selectedPeer.displayName}</span>
                      {selectedPeer.hostname && selectedPeer.id !== 'self-station' && (
                        <span className="text-xs font-normal text-slate-400 font-mono">({selectedPeer.hostname})</span>
                      )}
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
                      <div className="text-[11px] font-mono flex items-center gap-1.5 text-slate-400">
                        <span>{selectedPeer.ipAddress}:{selectedPeer.tcpPort || CONFIG.tcpMessagePort}</span>
                        <span>·</span>
                        <span className="text-emerald-500 dark:text-emerald-400 font-sans font-medium">
                          {selectedPeer.id === 'self-station' ? 'Direct Loopback (You)' : 'Direct P2P Link'}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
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

                  <div className="text-[11px] font-sans flex items-center gap-1.5 text-emerald-600 dark:text-emerald-300 px-3 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/20 backdrop-blur-md font-medium">
                    <Wifi className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">P2P Socket</span>
                  </div>
                </div>
              </header>

              {/* Chat Stream with Frosted Glass Canvas */}
              <div
                ref={chatScrollRef}
                className={`flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 backdrop-blur-xs ${
                  isLight ? 'bg-slate-50/40' : 'bg-slate-950/30'
                }`}
                style={{
                  backgroundImage: !isLight
                    ? 'radial-gradient(rgba(255, 255, 255, 0.05) 1px, transparent 1px)'
                    : 'radial-gradient(rgba(0, 0, 0, 0.04) 1px, transparent 1px)',
                  backgroundSize: '24px 24px',
                }}
              >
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
                                    <span title="Sending over TCP..." className="inline-flex items-center">
                                      <Clock className="w-3.5 h-3.5 text-amber-300 animate-pulse shrink-0" />
                                    </span>
                                  ) : msg.status === 'FAILED' ? (
                                    <span title={msg.errorMessage || 'Failed to deliver'} className="inline-flex items-center">
                                      <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                                    </span>
                                  ) : (
                                    <CheckCheck className="w-3.5 h-3.5 text-emerald-200 inline-block shrink-0" />
                                  )
                                )}
                              </div>

                              {/* Delivery Error Notice below message if failed */}
                              {msg.status === 'FAILED' && msg.errorMessage && (
                                <div className="mt-1.5 text-[10px] text-rose-200 bg-rose-950/80 px-2.5 py-1 rounded-lg border border-rose-500/40 flex items-center gap-1.5">
                                  <AlertCircle className="w-3 h-3 text-rose-400 shrink-0" />
                                  <span className="truncate">{msg.errorMessage}</span>
                                </div>
                              )}
                            </div>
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
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="truncate">{sendErrorNotice.message}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                      <button
                        type="button"
                        onClick={async () => {
                          if (typeof window !== 'undefined' && (window as any).electronAPI?.fixFirewallElevation) {
                            try {
                              await (window as any).electronAPI.fixFirewallElevation();
                              setSendErrorNotice({
                                peerId: selectedPeer.id,
                                message: 'Firewall setup launched. Click "Yes" on the Windows elevation prompt to allow ports 8888 & 8889.',
                              });
                            } catch {}
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 text-amber-300 font-medium text-[11px] cursor-pointer transition-colors border border-amber-500/40"
                      >
                        Fix Windows Firewall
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
                  </div>

                  {/* Cancel button if currently sending to slow/unreachable peer */}
                  {isSendingMessage && (
                    <button
                      type="button"
                      onClick={handleCancelSend}
                      title="Cancel sending message"
                      className="px-3 py-2 rounded-2xl text-xs font-semibold bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 cursor-pointer transition-all flex items-center gap-1 shrink-0 backdrop-blur-md"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Cancel</span>
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={!inputText.trim() || isSendingMessage}
                    className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 hover:from-teal-400 hover:to-emerald-300 text-slate-950 flex items-center justify-center font-bold cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shadow-md shadow-emerald-500/25 active:scale-95 transition-all shrink-0"
                  >
                    {isSendingMessage ? (
                      <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                    ) : (
                      <Send className="w-4 h-4 ml-0.5 text-slate-950" />
                    )}
                  </button>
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

              {/* Core P2P Engine & Discovery Diagnostics Status Block (Requirement 13) */}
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
                    <span className="text-[10px] text-slate-400 block font-medium">Active Interface &amp; IP</span>
                    <span className="font-semibold font-mono text-cyan-500 dark:text-cyan-400 text-xs mt-0.5 block truncate">
                      {diagInfo.ipAddress || myProfile.ipAddress || '127.0.0.1'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block truncate">
                      Host: {diagInfo.interfaceName || myProfile.hostname || 'LAN Host'}
                    </span>
                  </div>

                  <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Discovery Packet Telemetry</span>
                    <span className="font-semibold font-mono text-slate-800 dark:text-slate-200 text-xs mt-0.5 block">
                      Sent: {diagInfo.lastDiscoveryPacketSent}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 mt-0.5 block">
                      Recv: {diagInfo.lastDiscoveryPacketRecv}
                    </span>
                  </div>
                </div>

                <div className={`flex items-center justify-between pt-3 border-t text-[11px] ${isLight ? 'border-slate-200/80 text-slate-600' : 'border-white/10 text-slate-400'}`}>
                  <span>
                    Peers Found: <b className="text-emerald-500 dark:text-emerald-400">{peers.length}</b> total (<b className="text-emerald-500 dark:text-emerald-400">{peers.filter((p) => p.status === 'ONLINE').length}</b> online)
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
                    {peers.length} Known Station{peers.length === 1 ? '' : 's'}
                  </div>
                  <span className="text-[10px] font-sans text-emerald-500 dark:text-emerald-400 mt-0.5 block font-medium">
                    {peers.filter((p) => p.status === 'ONLINE').length} Active Online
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
    </div>
  );
}
