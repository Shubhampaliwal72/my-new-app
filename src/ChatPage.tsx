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
            return Array.from(map.values());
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
      className={`flex flex-col h-screen w-screen font-sans antialiased overflow-hidden select-none ${
        isLight
          ? 'bg-[#F0F2F5] text-slate-900'
          : 'bg-[#0c1317] text-slate-100'
      }`}
    >
      {/* 1. MINIMAL TOP HEADER (Kept clean as requested: only essential controls) */}
      <header
        className={`h-12 border-b px-4 flex items-center justify-between shrink-0 select-none transition-colors ${
          isLight
            ? 'bg-white border-slate-200 shadow-xs'
            : 'bg-[#111b21] border-[#222e35]'
        }`}
      >
        {/* Left: Branding */}
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-emerald-500 flex items-center justify-center text-slate-950 font-extrabold text-sm shadow-sm font-sans">
            <MessageSquare className="w-4 h-4 fill-slate-950 text-slate-950" />
          </div>
          <span className={`font-bold text-sm tracking-tight font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
            {CONFIG.appName}
          </span>
        </div>

        {/* Right: Quick Global Actions */}
        <div className="flex items-center gap-2">
          {/* Enhanced Scan / Refresh network button with interactive tooltip */}
          <div className="relative group">
            <button
              onClick={handleRefreshDiscovery}
              disabled={isRefreshing}
              aria-label="Scan local network for devices"
              className={`relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 cursor-pointer shadow-xs active:scale-95 ${
                isRefreshing
                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/40 ring-2 ring-emerald-500/20'
                  : isLight
                  ? 'bg-slate-100 hover:bg-slate-200/90 text-slate-700 hover:text-slate-950 border border-slate-200/80 hover:shadow-xs'
                  : 'bg-[#202c33] hover:bg-[#2a3942] text-slate-200 hover:text-white border border-white/5 hover:border-white/10'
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
            <div className="pointer-events-none absolute -bottom-10 right-0 z-50 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/95 dark:bg-[#182229] text-white text-[11px] font-sans font-medium whitespace-nowrap shadow-xl border border-white/10 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 backdrop-blur-xs">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>{isRefreshing ? 'Scanning LAN for devices...' : 'Rescan local network for devices'}</span>
              <span className="text-[10px] text-slate-400 font-mono pl-1 border-l border-white/10">UDP {CONFIG.udpDiscoveryPort}</span>
              {/* Tooltip arrow */}
              <div className="absolute -top-1 right-3.5 w-2 h-2 bg-slate-950/95 dark:bg-[#182229] rotate-45 border-l border-t border-white/10" />
            </div>
          </div>

          {/* Theme Toggle Button */}
          <div className="relative group">
            <button
              onClick={() => setThemeMode(isLight ? 'dark' : 'light')}
              aria-label={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
              className={`p-2 rounded-xl text-xs transition-all duration-200 cursor-pointer shadow-xs active:scale-95 ${
                isLight
                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200/80'
                  : 'bg-[#202c33] hover:bg-[#2a3942] text-slate-300 border border-white/5'
              }`}
            >
              {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5 text-amber-300" />}
            </button>

            {/* Tooltip for Theme */}
            <div className="pointer-events-none absolute -bottom-9 right-0 z-50 px-2 py-0.5 rounded-md bg-slate-950/95 dark:bg-[#182229] text-white text-[10px] font-sans whitespace-nowrap shadow-xl border border-white/10 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200">
              {isLight ? 'Dark Mode' : 'Light Mode'}
            </div>
          </div>
        </div>
      </header>

      {/* 2. MAIN APPLICATION WORKSPACE */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sleek WhatsApp Navigation Rail (Icons of uniform size w-10 h-10 with matching active/hover state) */}
        <nav
          className={`w-16 border-r flex flex-col items-center py-3 justify-between shrink-0 select-none z-10 transition-colors ${
            isLight
              ? 'bg-white border-slate-200'
              : 'bg-[#111b21] border-[#222e35]'
          }`}
        >
          {/* Top Icons: Chats & Network */}
          <div className="flex flex-col items-center gap-2.5 w-full">
            {/* Chats Tab */}
            <button
              onClick={() => setActiveTab('chats')}
              title="Chats"
              className={`w-9 h-9 flex items-center justify-center transition-all duration-200 cursor-pointer relative group ${
                activeTab === 'chats'
                  ? `rounded-full ${
                      isLight
                        ? 'bg-emerald-500/15 text-emerald-700 font-bold ring-1 ring-emerald-600/30'
                        : 'bg-[#202c33] text-emerald-400 font-bold ring-1 ring-emerald-500/40 shadow-xs'
                    }`
                  : `rounded-xl hover:rounded-full ${
                      isLight
                        ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        : 'text-slate-400 hover:bg-[#202c33]/70 hover:text-slate-200'
                    }`
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              {totalUnreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-[9px] font-bold text-slate-950 flex items-center justify-center">
                  {totalUnreadCount}
                </span>
              )}
            </button>

            {/* Network Diagnostics Tab */}
            <button
              onClick={() => setActiveTab('diagnostics')}
              title="Network Diagnostics & Topology"
              className={`w-9 h-9 flex items-center justify-center transition-all duration-200 cursor-pointer relative group ${
                activeTab === 'diagnostics'
                  ? `rounded-full ${
                      isLight
                        ? 'bg-emerald-500/15 text-emerald-700 font-bold ring-1 ring-emerald-600/30'
                        : 'bg-[#202c33] text-emerald-400 font-bold ring-1 ring-emerald-500/40 shadow-xs'
                    }`
                  : `rounded-xl hover:rounded-full ${
                      isLight
                        ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        : 'text-slate-400 hover:bg-[#202c33]/70 hover:text-slate-200'
                    }`
              }`}
            >
              <Activity className="w-4 h-4" />
            </button>
          </div>

          {/* Bottom Icons: Media & Files above Settings & Profile */}
          <div className="flex flex-col items-center gap-2.5 w-full">
            {/* Media Part / Files (Placed directly above profile/settings as requested) */}
            <button
              onClick={() => setActiveTab('files')}
              title="Shared Media & Files"
              className={`w-9 h-9 flex items-center justify-center transition-all duration-200 cursor-pointer relative group ${
                activeTab === 'files'
                  ? `rounded-full ${
                      isLight
                        ? 'bg-emerald-500/15 text-emerald-700 font-bold ring-1 ring-emerald-600/30'
                        : 'bg-[#202c33] text-emerald-400 font-bold ring-1 ring-emerald-500/40 shadow-xs'
                    }`
                  : `rounded-xl hover:rounded-full ${
                      isLight
                        ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        : 'text-slate-400 hover:bg-[#202c33]/70 hover:text-slate-200'
                    }`
              }`}
            >
              <FolderUp className="w-4 h-4" />
            </button>

            {/* Settings Tab */}
            <button
              onClick={() => {
                setIsSettingsOpen(true);
                setSettingsSubView('main');
              }}
              title="Settings"
              className={`w-9 h-9 flex items-center justify-center transition-all duration-200 cursor-pointer ${
                isSettingsOpen
                  ? `rounded-full ${
                      isLight
                        ? 'bg-emerald-500/15 text-emerald-700 font-bold ring-1 ring-emerald-600/30'
                        : 'bg-[#202c33] text-emerald-400 font-bold ring-1 ring-emerald-500/40 shadow-xs'
                    }`
                  : `rounded-xl hover:rounded-full ${
                      isLight
                        ? 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        : 'text-slate-400 hover:bg-[#202c33]/70 hover:text-slate-200'
                    }`
              }`}
            >
              <Settings className="w-4 h-4" />
            </button>

            {/* Profile Avatar Icon (Station Identity at Bottom) */}
            <button
              onClick={() => setIsProfileOpen(true)}
              title={`Station: ${myDisplayName || myProfile.hostname || 'My Device'} - Click to view profile`}
              className={`relative w-9 h-9 rounded-full flex items-center justify-center transition-all duration-200 hover:scale-105 cursor-pointer mt-1 ${
                isProfileOpen ? 'ring-2 ring-emerald-500' : ''
              }`}
            >
              <div className="w-8 h-8 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center ring-2 ring-emerald-500/40 shadow-xs">
                {getInitials(myDisplayName || myProfile.hostname || 'User')}
              </div>
              <span
                className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ${
                  isLight ? 'ring-white' : 'ring-[#111b21]'
                } bg-emerald-500`}
              />
            </button>
          </div>
        </nav>

        {/* Sidebar: WhatsApp-Style Chats List Column */}
        <aside
          className={`w-80 sm:w-88 border-r flex flex-col shrink-0 select-none transition-colors ${
            isLight
              ? 'bg-white border-slate-200'
              : 'bg-[#111b21] border-[#222e35]'
          }`}
        >
          {/* Top Logo & Title with Single Canonical "Add Device" button */}
          <div className="p-3.5 pb-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h1 className={`text-xl font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                Chats
              </h1>
              <span className={`text-xs font-mono px-2 py-0.5 rounded-full ${isLight ? 'bg-slate-100 text-slate-600' : 'bg-[#202c33] text-slate-400'}`}>
                {peers.length}
              </span>
            </div>

            {/* Canonical Add Device Icon Button */}
            <div className="flex items-center gap-1">
              <button
                onClick={() => setIsAddPeerOpen(true)}
                title="Add Device manually by IP"
                className={`p-2 rounded-xl transition-colors cursor-pointer flex items-center gap-1.5 ${
                  isLight
                    ? 'hover:bg-slate-100 text-emerald-600'
                    : 'hover:bg-[#202c33] text-emerald-400'
                }`}
              >
                <UserPlus className="w-4 h-4" />
                <span className="text-xs font-semibold font-sans">Add Device</span>
              </button>
            </div>
          </div>

          {/* 1. SEARCH BOX ON TOP (As requested) */}
          <div className="px-3 pt-1 pb-2">
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                placeholder="Search devices or messages..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={`w-full pl-9 pr-8 py-2 border rounded-xl text-xs font-sans transition-all focus:outline-none ${
                  isLight
                    ? 'bg-slate-100 border-slate-200 text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 placeholder:text-slate-400'
                    : 'bg-[#202c33] border-transparent text-slate-100 focus:bg-[#222e35] focus:ring-1 focus:ring-emerald-500/40 placeholder:text-slate-400'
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

          {/* 2. FILTER CHIPS BELOW SEARCH BOX: [All] [Unread] [Favourites] [Online] */}
          <div className="px-3 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setChatFilter('all')}
              className={`px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-all ${
                chatFilter === 'all'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 font-semibold shadow-xs'
                  : isLight
                  ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  : 'bg-[#202c33]/70 text-slate-400 hover:text-slate-200 hover:bg-[#202c33]'
              }`}
            >
              All
            </button>

            <button
              onClick={() => setChatFilter('unread')}
              className={`px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-all flex items-center gap-1 ${
                chatFilter === 'unread'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 font-semibold shadow-xs'
                  : isLight
                  ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  : 'bg-[#202c33]/70 text-slate-400 hover:text-slate-200 hover:bg-[#202c33]'
              }`}
            >
              <span>Unread</span>
              {totalUnreadCount > 0 && (
                <span className="w-4 h-4 rounded-full bg-emerald-500 text-[9px] font-extrabold text-slate-950 flex items-center justify-center">
                  {totalUnreadCount}
                </span>
              )}
            </button>

            <button
              onClick={() => setChatFilter('favorites')}
              className={`px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-all flex items-center gap-1 ${
                chatFilter === 'favorites'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 font-semibold shadow-xs'
                  : isLight
                  ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  : 'bg-[#202c33]/70 text-slate-400 hover:text-slate-200 hover:bg-[#202c33]'
              }`}
            >
              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
              <span>Favourites</span>
            </button>

            <button
              onClick={() => setChatFilter('online')}
              className={`px-3 py-1 rounded-full text-xs font-medium cursor-pointer transition-all flex items-center gap-1.5 ${
                chatFilter === 'online'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 font-semibold shadow-xs'
                  : isLight
                  ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  : 'bg-[#202c33]/70 text-slate-400 hover:text-slate-200 hover:bg-[#202c33]'
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>Online</span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">
                {peers.filter((p) => p.status === 'ONLINE').length + 1}
              </span>
            </button>
          </div>

          {/* 3. DEVICES / CHATS LIST */}
          <div className="flex-1 overflow-y-auto px-2 py-1 space-y-1 flex flex-col">
            {filteredPeers.length === 0 ? (
              <div className="p-6 text-center space-y-3 my-auto flex flex-col items-center justify-center">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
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
                      : 'Adjust your search query or filter chips.'}
                  </p>
                </div>
                {peers.length === 0 && (
                  <button
                    onClick={() => setIsAddPeerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold font-sans transition-colors cursor-pointer shadow-xs"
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
                          className={`text-[9px] font-mono px-1.5 py-0.5 rounded-md ${
                            peer.status === 'ONLINE' || isSelf
                              ? 'text-emerald-400 bg-emerald-500/10 font-bold'
                              : 'text-amber-400 bg-amber-400/10'
                          }`}
                        >
                          {peer.status === 'ONLINE' || isSelf ? 'ONLINE' : 'OFFLINE'}
                        </span>
                        {peer.status === 'OFFLINE' && !isSelf && (
                          <button
                            type="button"
                            title="Re-ping offline peer now"
                            onClick={() => reconnectPeer(peer)}
                            className="p-0.5 text-slate-400 hover:text-emerald-400 transition-colors"
                          >
                            <RefreshCw className="w-2.5 h-2.5" />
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
            className={`p-3 border-t flex items-center justify-between text-[11px] ${
              isLight ? 'bg-slate-50 border-slate-200 text-slate-600' : 'bg-[#111b21] border-[#222e35] text-slate-400'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="font-medium text-xs font-mono">Port {myProfile.tcpPort || CONFIG.tcpMessagePort} TCP</span>
            </div>
            <span className="text-[10px] text-slate-500 font-mono">LAN Broadcast {CONFIG.udpDiscoveryPort}</span>
          </div>
        </aside>

        {/* 3. MAIN WORKSPACE AREA: Chats, Network Diagnostics, and Files */}
        {activeTab === 'chats' && (
          selectedPeer ? (
            <main className="flex-1 h-full flex flex-col overflow-hidden">
              {/* WhatsApp-Style Chat Peer Header */}
              <header
                className={`h-14 border-b px-5 flex items-center justify-between shrink-0 transition-colors ${
                  isLight
                    ? 'bg-white border-slate-200 shadow-xs'
                    : 'bg-[#111b21] border-[#222e35]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <div className="w-10 h-10 rounded-full bg-[#2a3942] text-slate-200 flex items-center justify-center font-bold text-xs shadow-xs">
                      {selectedPeer.displayName.substring(0, 2).toUpperCase()}
                    </div>
                    <span
                      className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ${
                        isLight ? 'ring-white' : 'ring-[#111b21]'
                      } ${selectedPeer.status === 'ONLINE' || selectedPeer.id === 'self-station' ? 'bg-emerald-500' : 'bg-amber-400'}`}
                    />
                  </div>
                  <div>
                    <div className={`text-sm font-semibold font-sans tracking-tight flex items-center gap-1.5 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                      <span>{selectedPeer.id === 'self-station' ? `${selectedPeer.displayName} (You)` : selectedPeer.displayName}</span>
                      {selectedPeer.hostname && selectedPeer.id !== 'self-station' && (
                        <span className="text-xs font-normal text-slate-400">({selectedPeer.hostname})</span>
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
                        <span className="text-emerald-400 font-sans font-medium">
                          {selectedPeer.id === 'self-station' ? 'Direct Station (You)' : 'Direct Peer Link'}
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
                    className={`p-2 rounded-xl transition-colors cursor-pointer ${
                      isLight ? 'hover:bg-slate-100' : 'hover:bg-[#202c33]'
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
                    className={`p-2 rounded-xl transition-colors cursor-pointer ${
                      isLight ? 'hover:bg-slate-100 text-slate-600' : 'hover:bg-[#202c33] text-slate-300'
                    }`}
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <div className="text-[11px] font-sans flex items-center gap-1.5 text-emerald-400 px-2.5 py-1 rounded-full bg-emerald-500/10">
                    <Wifi className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">P2P Socket</span>
                  </div>
                </div>
              </header>

              {/* Chat Stream with WhatsApp Dark Slate Canvas */}
              <div
                ref={chatScrollRef}
                className={`flex-1 overflow-y-auto p-5 space-y-6 ${
                  isLight ? 'bg-[#EFEAE2]' : 'bg-[#0b141a]'
                }`}
                style={{
                  backgroundImage: !isLight
                    ? 'radial-gradient(rgba(255, 255, 255, 0.03) 1px, transparent 1px)'
                    : 'radial-gradient(rgba(0, 0, 0, 0.04) 1px, transparent 1px)',
                  backgroundSize: '20px 20px',
                }}
              >
                {dayGroups.map((group, gIdx) => (
                  <div key={gIdx} className="space-y-4">
                    {/* WhatsApp Day Separator Badge */}
                    <div className="flex items-center justify-center my-3">
                      <div
                        className={`px-3 py-1 rounded-lg text-[10px] font-semibold uppercase tracking-wider shadow-xs ${
                          isLight
                            ? 'bg-white/80 text-slate-600 border border-slate-200'
                            : 'bg-[#182229] text-slate-300 border border-white/5'
                        }`}
                      >
                        {group.label}
                      </div>
                    </div>

                    {/* Messages in Group */}
                    <div className="space-y-2">
                      {group.msgs.map((msg) => {
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${msg.outgoing ? 'items-end' : 'items-start'}`}
                          >
                            <div
                              className={`max-w-[80%] sm:max-w-[70%] rounded-2xl px-3.5 py-2 text-xs shadow-sm break-words transition-all ${
                                msg.outgoing
                                  ? isLight
                                    ? 'bg-[#D9FDD3] text-slate-900 rounded-tr-xs'
                                    : 'bg-[#005c4b] text-slate-100 rounded-tr-xs'
                                  : isLight
                                  ? 'bg-white text-slate-900 border border-slate-200 rounded-tl-xs'
                                  : 'bg-[#202c33] text-slate-100 border border-white/5 rounded-tl-xs'
                              }`}
                            >
                              <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>

                              {/* Timestamp & Delivery Status */}
                              <div
                                className={`flex items-center justify-end gap-1 mt-1 text-[10px] font-mono ${
                                  msg.outgoing
                                    ? isLight
                                      ? 'text-slate-500'
                                      : 'text-emerald-200'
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
                                      <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                    </span>
                                  ) : (
                                    <CheckCheck className="w-3.5 h-3.5 text-emerald-400 inline-block shrink-0" />
                                  )
                                )}
                              </div>

                              {/* Delivery Error Notice below message if failed */}
                              {msg.status === 'FAILED' && msg.errorMessage && (
                                <div className="mt-1.5 text-[10px] text-rose-300 bg-rose-950/60 px-2 py-0.5 rounded border border-rose-500/30 flex items-center gap-1">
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

              {/* Chat Input Dock with WhatsApp Green Send Button */}
              <footer
                className={`p-3.5 border-t transition-colors ${
                  isLight
                    ? 'bg-[#F0F2F5] border-slate-200'
                    : 'bg-[#202c33] border-[#222e35]'
                }`}
              >
                {/* Non-blocking error notification banner */}
                {sendErrorNotice && sendErrorNotice.peerId === selectedPeer.id && (
                  <div className="mb-2 px-3.5 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 max-w-5xl mx-auto animate-in fade-in">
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

                <form onSubmit={handleSendMessage} className="flex items-center gap-2 max-w-5xl mx-auto">
                  <button
                    type="button"
                    onClick={() => setActiveTab('files')}
                    title="Send a file over LAN"
                    className={`p-2.5 rounded-full transition-colors cursor-pointer ${
                      isLight
                        ? 'hover:bg-slate-200 text-slate-600'
                        : 'hover:bg-[#2a3942] text-slate-300'
                    }`}
                  >
                    <Paperclip className="w-5 h-5" />
                  </button>

                  <div
                    className={`flex-1 border rounded-2xl px-4 py-2 transition-all ${
                      isLight
                        ? 'bg-white border-slate-200 focus-within:ring-2 focus-within:ring-emerald-500/20'
                        : 'bg-[#2a3942] border-transparent focus-within:ring-1 focus-within:ring-emerald-500/40'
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
                      className="px-3 py-2 rounded-full text-xs font-semibold bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 cursor-pointer transition-all flex items-center gap-1 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Cancel</span>
                    </button>
                  )}

                  <button
                    type="submit"
                    disabled={!inputText.trim() || isSendingMessage}
                    className="w-10 h-10 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white flex items-center justify-center font-semibold cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shadow-md shadow-emerald-950/40 transition-all shrink-0"
                  >
                    {isSendingMessage ? (
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                    ) : (
                      <Send className="w-4 h-4 ml-0.5" />
                    )}
                  </button>
                </form>
              </footer>
            </main>
          ) : (
            /* WhatsApp Desktop Empty Splash Screen */
            <div className={`flex-1 flex flex-col items-center justify-center p-8 text-center select-none ${
              isLight ? 'bg-[#F0F2F5]' : 'bg-[#111b21]'
            }`}>
              <div className="w-16 h-16 rounded-3xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center mb-4 ring-1 ring-emerald-500/20">
                <MessageSquare className="w-8 h-8 fill-emerald-500/20" />
              </div>
              <h2 className={`text-lg font-bold font-sans tracking-tight ${isLight ? 'text-slate-800' : 'text-slate-100'}`}>
                {CONFIG.appName} for Desktop
              </h2>
              <p className={`text-xs mt-1.5 max-w-md font-sans leading-relaxed ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                Send and receive messages directly across your local Wi-Fi or Ethernet network without servers or cloud dependencies.
              </p>
              <div className="mt-6 flex items-center gap-2 text-[11px] text-slate-500 font-sans">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Zero cloud servers · 100% direct peer-to-peer on LAN</span>
              </div>
            </div>
          )
        )}

        {/* Tab 2: Network Diagnostics & Topology */}
        {activeTab === 'diagnostics' && (
          <main className="flex-1 h-full overflow-y-auto p-6 sm:p-8">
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
                  className={`px-3 py-1.5 rounded-xl border text-xs font-sans font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                    isLight
                      ? 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                      : 'border-[#222e35] bg-[#202c33] hover:bg-[#2a3942] text-slate-200'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingNetwork ? 'animate-spin text-emerald-400' : ''}`} />
                  <span>Re-scan Interfaces</span>
                </button>
              </div>

              {/* Core P2P Engine & Discovery Diagnostics Status Block (Requirement 13) */}
              <div
                className={`p-5 rounded-2xl border space-y-3.5 ${
                  isLight ? 'bg-white border-slate-200 shadow-xs' : 'bg-[#162127] border-[#222e35]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${diagInfo.backendReachable ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`} />
                    <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                      P2P Discovery Engine &amp; Socket Status
                    </h3>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium ${
                    diagInfo.backendReachable ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'
                  }`}>
                    {diagInfo.backendReachable ? 'Backend 127.0.0.1:8085 (UP)' : 'Backend Offline'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className={`p-3 rounded-xl ${isLight ? 'bg-slate-50' : 'bg-[#111b21]'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">UDP Discovery Port</span>
                    <span className="font-semibold font-mono text-emerald-400 text-sm mt-0.5 block">
                      0.0.0.0:8888 {diagInfo.udpBound ? '✓' : '✗'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      {isAppearOffline ? 'Stealth Mode (Paused)' : 'Broadcasting (2s loop)'}
                    </span>
                  </div>

                  <div className={`p-3 rounded-xl ${isLight ? 'bg-slate-50' : 'bg-[#111b21]'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">TCP Messaging Socket</span>
                    <span className="font-semibold font-mono text-emerald-400 text-sm mt-0.5 block">
                      0.0.0.0:8889 {diagInfo.tcpBound ? '✓' : '✗'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block">
                      P2P Direct Sockets
                    </span>
                  </div>

                  <div className={`p-3 rounded-xl ${isLight ? 'bg-slate-50' : 'bg-[#111b21]'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Active Interface &amp; IP</span>
                    <span className="font-semibold font-mono text-sky-400 text-xs mt-0.5 block truncate">
                      {diagInfo.ipAddress || myProfile.ipAddress || '127.0.0.1'}
                    </span>
                    <span className="text-[10px] text-slate-400 mt-1 block truncate">
                      Host: {diagInfo.interfaceName || myProfile.hostname || 'LAN Host'}
                    </span>
                  </div>

                  <div className={`p-3 rounded-xl ${isLight ? 'bg-slate-50' : 'bg-[#111b21]'}`}>
                    <span className="text-[10px] text-slate-400 block font-medium">Discovery Packet Telemetry</span>
                    <span className="font-semibold font-mono text-slate-200 text-xs mt-0.5 block">
                      Sent: {diagInfo.lastDiscoveryPacketSent}
                    </span>
                    <span className="text-[10px] font-mono text-slate-400 mt-0.5 block">
                      Recv: {diagInfo.lastDiscoveryPacketRecv}
                    </span>
                  </div>
                </div>

                <div className={`flex items-center justify-between pt-2 border-t text-[11px] ${isLight ? 'border-slate-200 text-slate-600' : 'border-[#222e35] text-slate-400'}`}>
                  <span>
                    Peers Found: <b className="text-emerald-400">{peers.length}</b> total (<b className="text-emerald-400">{peers.filter((p) => p.status === 'ONLINE').length}</b> online)
                  </span>
                  <span className="font-mono text-[10px]">
                    Subnet Sweep: Active /24 · Windows Firewall: TCP 8889 + UDP 8888
                  </span>
                </div>
              </div>

              {/* Station Binding Overview Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div
                  className={`p-4 rounded-2xl border ${
                    isLight ? 'bg-white border-slate-200 shadow-xs' : 'bg-[#162127] border-[#222e35]'
                  }`}
                >
                  <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 block">
                    Active Station IP
                  </span>
                  <div className="text-sm font-semibold font-mono text-emerald-400 mt-1 truncate">
                    {myProfile.ipAddress || '127.0.0.1'}
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 mt-0.5 block truncate">
                    Host: {myProfile.hostname || 'DESKTOP-LAN'}
                  </span>
                </div>

                <div
                  className={`p-4 rounded-2xl border ${
                    isLight ? 'bg-white border-slate-200 shadow-xs' : 'bg-[#162127] border-[#222e35]'
                  }`}
                >
                  <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 block">
                    Socket Transport
                  </span>
                  <div className={`text-sm font-semibold font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    TCP :{myProfile.tcpPort || CONFIG.tcpMessagePort}
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 mt-0.5 block">
                    UDP Discovery :{CONFIG.udpDiscoveryPort}
                  </span>
                </div>

                <div
                  className={`p-4 rounded-2xl border ${
                    isLight ? 'bg-white border-slate-200 shadow-xs' : 'bg-[#162127] border-[#222e35]'
                  }`}
                >
                  <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 block">
                    Discovered Peers
                  </span>
                  <div className={`text-sm font-semibold font-sans mt-1 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    {peers.length} Known Station{peers.length === 1 ? '' : 's'}
                  </div>
                  <span className="text-[10px] font-sans text-emerald-400 mt-0.5 block">
                    {peers.filter((p) => p.status === 'ONLINE').length} Active Online
                  </span>
                </div>
              </div>

              {/* Automated Offline Peer Reconnection Utility Card */}
              <div
                className={`p-5 rounded-2xl border space-y-3 ${
                  isLight ? 'bg-white border-slate-200 shadow-xs' : 'bg-[#162127] border-[#222e35]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                    <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      Automated Peer Reconnection Utility
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => reconnectOfflinePeers(true)}
                    disabled={isReconnectingPeers}
                    className="px-3 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${isReconnectingPeers ? 'animate-spin' : ''}`} />
                    <span>{isReconnectingPeers ? 'Pinging Targets...' : 'Re-ping Offline Peers'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className={`p-2.5 rounded-xl ${isLight ? 'bg-slate-50' : 'bg-[#111b21]'}`}>
                    <span className="text-[10px] text-slate-400 block">Offline Targets</span>
                    <span className="font-semibold font-mono text-amber-400 text-sm mt-0.5 block">
                      {offlinePeersCount}
                    </span>
                  </div>
                  <div className={`p-2.5 rounded-xl ${isLight ? 'bg-slate-50' : 'bg-[#111b21]'}`}>
                    <span className="text-[10px] text-slate-400 block">Reconnected</span>
                    <span className="font-semibold font-mono text-emerald-400 text-sm mt-0.5 block">
                      {reconnectionStats.successfulReconnections}
                    </span>
                  </div>
                  <div className={`p-2.5 rounded-xl ${isLight ? 'bg-slate-50' : 'bg-[#111b21]'}`}>
                    <span className="text-[10px] text-slate-400 block">Total Pings</span>
                    <span className="font-semibold font-mono text-slate-300 text-sm mt-0.5 block">
                      {reconnectionStats.totalPingAttempts}
                    </span>
                  </div>
                  <div className={`p-2.5 rounded-xl ${isLight ? 'bg-slate-50' : 'bg-[#111b21]'}`}>
                    <span className="text-[10px] text-slate-400 block">Daemon Status</span>
                    <span className="font-semibold text-emerald-400 text-xs mt-0.5 block">
                      Active (8s loop)
                    </span>
                  </div>
                </div>

                {lastReconnectedPeer && (
                  <div className="text-[11px] text-emerald-400/90 font-mono flex items-center gap-1.5 pt-1">
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      Recently restored link with {lastReconnectedPeer.displayName || lastReconnectedPeer.ipAddress} ({lastReconnectedPeer.ipAddress})
                    </span>
                  </div>
                )}
              </div>

              {/* Physical Operating System Adapters */}
              <div
                className={`p-5 rounded-2xl border space-y-3 ${
                  isLight ? 'bg-white border-slate-200 shadow-xs' : 'bg-[#162127] border-[#222e35]'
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
                  <div className={`p-4 text-center rounded-xl text-xs font-sans ${isLight ? 'bg-slate-50 border border-slate-200 text-slate-600' : 'bg-[#202c33] border border-white/5 text-slate-400'}`}>
                    Scanning for network adapters. Refresh or enter IP manually in Settings.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {detectedAdapters.map((adapter, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                          isLight
                            ? 'bg-slate-50 border-slate-200'
                            : 'bg-[#202c33] border-[#222e35]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-mono text-[10px] font-bold">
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
                            <span className="text-[9px] font-sans font-medium text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md">
                              Gateway Route
                            </span>
                          )}
                          {myProfile.ipAddress === adapter.ip ? (
                            <span className="text-[9px] font-sans font-medium text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md flex items-center gap-1">
                              <Check className="w-3 h-3" />
                              <span>Active Bound</span>
                            </span>
                          ) : (
                            <button
                              onClick={() => applyManualIp(adapter.ip)}
                              className={`text-[10px] font-sans font-semibold px-2 py-1 rounded-md cursor-pointer transition-colors ${
                                isLight
                                  ? 'bg-white border border-slate-300 hover:bg-slate-100 text-slate-700'
                                  : 'bg-[#2a3942] border border-white/5 hover:bg-white/10 text-slate-300'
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
          <main className="flex-1 h-full overflow-y-auto p-6 sm:p-8">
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
                <div className={`p-12 text-center rounded-2xl border space-y-3 ${
                  isLight ? 'bg-white border-slate-200' : 'bg-[#162127] border-[#222e35]'
                }`}>
                  <FolderUp className="w-10 h-10 mx-auto text-emerald-400 opacity-60" />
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
                      className={`p-3.5 rounded-xl border flex items-center justify-between ${
                        isLight ? 'bg-white border-slate-200' : 'bg-[#162127] border-[#222e35]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
                          <Download className="w-4 h-4" />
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in-50">
          <div
            className={`border rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl transition-all ${
              isLight ? 'bg-white border-slate-200' : 'bg-[#111b21] border-[#222e35]'
            }`}
          >
            {/* Modal Header */}
            <div className={`p-4 border-b flex items-center justify-between ${isLight ? 'border-slate-200' : 'border-[#222e35]'}`}>
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-emerald-400" />
                <h3 className={`text-sm font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                  Station Settings &amp; Profile
                </h3>
              </div>
              <button
                onClick={() => {
                  setIsSettingsOpen(false);
                  setSettingsSubView('main');
                }}
                className={`p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer ${
                  isLight ? 'hover:bg-slate-100' : 'hover:bg-[#202c33]'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Tabs */}
            <div className={`px-4 pt-2 border-b flex gap-4 text-xs font-medium ${isLight ? 'border-slate-200' : 'border-[#222e35]'}`}>
              {(['all', 'general', 'network', 'appearance'] as const).map((tab) => (
                <button
                  key={tab}
                  onClick={() => {
                    setSettingsTab(tab);
                    setSettingsSubView('main');
                  }}
                  className={`pb-2 capitalize transition-colors cursor-pointer border-b-2 ${
                    settingsTab === tab
                      ? 'border-emerald-500 text-emerald-400 font-semibold'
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
                    className={`w-full px-3.5 py-2 border rounded-xl text-xs transition-colors focus:outline-none ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20'
                        : 'bg-[#202c33] border-transparent text-slate-100 placeholder:text-slate-400 focus:ring-1 focus:ring-emerald-500/40'
                    }`}
                  />
                  <p className="text-[10px] text-slate-400">
                    Host: <span className="font-mono text-emerald-400">{myProfile.hostname || 'DESKTOP-LAN'}</span>
                  </p>
                </div>
              )}

              {/* Appear Offline (Stealth Mode) Toggle */}
              {(settingsTab === 'all' || settingsTab === 'general' || settingsTab === 'network') && (
                <div className={`p-4 rounded-xl border flex items-center justify-between ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#162127] border-[#222e35]'}`}>
                  <div className="pr-3">
                    <span className={`text-xs font-semibold block ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                      Appear Offline (Stealth Mode)
                    </span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">
                      Stops UDP presence broadcasts on port 8888. Other PCs will not discover this machine, while direct chat remains active.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={toggleAppearOffline}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      isAppearOffline ? 'bg-amber-500' : (isLight ? 'bg-slate-300' : 'bg-slate-700')
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                        isAppearOffline ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              )}

              {/* Local Network Info */}
              {(settingsTab === 'all' || settingsTab === 'network') && (
                <div className={`p-4 rounded-xl border space-y-2.5 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#162127] border-[#222e35]'}`}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Active LAN IP</span>
                    <span className="font-mono font-medium text-emerald-400">{myProfile.ipAddress || '127.0.0.1'}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">Hostname</span>
                    <span className="font-mono font-medium text-slate-200">{myProfile.hostname || 'DESKTOP-LAN'}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">TCP Socket Port</span>
                    <span className="font-mono font-medium text-slate-200">{myProfile.tcpPort || CONFIG.tcpMessagePort}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">UDP Discovery Port</span>
                    <span className="font-mono font-medium text-slate-200">{CONFIG.udpDiscoveryPort}</span>
                  </div>

                  {/* Manual IP input */}
                  <div className={`pt-2.5 border-t space-y-2 ${isLight ? 'border-slate-200' : 'border-[#222e35]'}`}>
                    <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                      Manual IP Override
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="e.g. 192.168.1.100"
                        value={customIpInput}
                        onChange={(e) => setCustomIpInput(e.target.value)}
                        className={`flex-1 px-3 py-1.5 border rounded-xl text-xs font-mono focus:outline-none ${
                          isLight
                            ? 'bg-white border-slate-300 text-slate-900 focus:ring-2 focus:ring-emerald-500/20'
                            : 'bg-[#202c33] border-transparent text-slate-100 focus:ring-1 focus:ring-emerald-500/40'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (customIpInput.trim()) {
                            applyManualIp(customIpInput.trim());
                          }
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer"
                      >
                        Set IP
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCustomIpInput('');
                          applyManualIp('auto');
                        }}
                        className={`px-2.5 py-1.5 rounded-xl border text-xs cursor-pointer ${
                          isLight
                            ? 'border-slate-300 hover:bg-slate-100 text-slate-700'
                            : 'border-[#222e35] bg-[#202c33] hover:bg-[#2a3942] text-slate-300'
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
                      className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                        themeMode === 'dark'
                          ? 'border-emerald-500 bg-[#202c33] text-emerald-400 font-bold shadow-xs'
                          : 'border-slate-700 text-slate-400 bg-[#162127]'
                      }`}
                    >
                      <Moon className="w-4 h-4" /> Dark Mode
                    </button>
                    <button
                      onClick={() => setThemeMode('light')}
                      className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                        themeMode === 'light'
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 font-bold shadow-xs'
                          : 'border-slate-200 text-slate-700 bg-white'
                      }`}
                    >
                      <Sun className="w-4 h-4" /> Light Mode
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className={`p-4 border-t flex justify-end ${isLight ? 'border-slate-200' : 'border-[#222e35]'}`}>
              <button
                onClick={() => {
                  setIsSettingsOpen(false);
                  setSettingsSubView('main');
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer shadow-xs"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. ADD DEVICE BY IP MODAL */}
      {isAddPeerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in-50">
          <div
            className={`border rounded-2xl w-full max-w-md overflow-hidden shadow-2xl p-6 space-y-4 transition-all ${
              isLight ? 'bg-white border-slate-200' : 'bg-[#111b21] border-[#222e35]'
            }`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className={`text-sm font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                  Add Device by IP
                </h3>
                <p className={`text-xs mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Connect directly to another PC running {CONFIG.appName} on your LAN.
                </p>
              </div>
              <button
                onClick={() => setIsAddPeerOpen(false)}
                className={`p-1.5 rounded-xl cursor-pointer ${
                  isLight ? 'text-slate-400 hover:bg-slate-100' : 'text-slate-400 hover:bg-[#202c33]'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddManualPeer} className="space-y-3.5">
              <div className="space-y-1">
                <label className={`text-xs font-sans font-medium ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>
                  Device IP Address *
                </label>
                <input
                  type="text"
                  placeholder="e.g. 192.168.1.75"
                  value={manualIp}
                  onChange={(e) => setManualIp(e.target.value)}
                  required
                  className={`w-full px-3.5 py-2 border rounded-xl text-xs font-mono focus:outline-none ${
                    isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20'
                      : 'bg-[#202c33] border-transparent text-slate-100 placeholder:text-slate-400 focus:ring-1 focus:ring-emerald-500/40'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className={`text-xs font-sans font-medium ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>
                    TCP Port
                  </label>
                  <input
                    type="number"
                    value={manualPort}
                    onChange={(e) => setManualPort(e.target.value)}
                    className={`w-full px-3.5 py-2 border rounded-xl text-xs font-mono focus:outline-none ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20'
                        : 'bg-[#202c33] border-transparent text-slate-100 placeholder:text-slate-400 focus:ring-1 focus:ring-emerald-500/40'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <label className={`text-xs font-sans font-medium ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>
                    Device Nickname (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Office PC"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    className={`w-full px-3.5 py-2 border rounded-xl text-xs font-sans focus:outline-none ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20'
                        : 'bg-[#202c33] border-transparent text-slate-100 placeholder:text-slate-400 focus:ring-1 focus:ring-emerald-500/40'
                    }`}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setIsAddPeerOpen(false)}
                  className={`px-3.5 py-2 rounded-xl border text-xs cursor-pointer ${
                    isLight ? 'border-slate-300 hover:bg-slate-100 text-slate-700' : 'border-[#222e35] bg-[#202c33] hover:bg-[#2a3942] text-slate-300'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs shadow-xs cursor-pointer transition-colors"
                >
                  Connect &amp; Chat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. USER PROFILE MODAL (Shows strictly user profile related info) */}
      {isProfileOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in-50">
          <div
            className={`border rounded-2xl w-full max-w-md overflow-hidden shadow-2xl transition-all ${
              isLight ? 'bg-white border-slate-200' : 'bg-[#111b21] border-[#222e35]'
            }`}
          >
            {/* Header */}
            <div className={`p-4 border-b flex items-center justify-between ${isLight ? 'border-slate-200' : 'border-[#222e35]'}`}>
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <h3 className={`text-sm font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                  User Profile
                </h3>
              </div>
              <button
                onClick={() => setIsProfileOpen(false)}
                className={`p-1.5 rounded-xl cursor-pointer ${
                  isLight ? 'text-slate-400 hover:bg-slate-100' : 'text-slate-400 hover:bg-[#202c33]'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Profile Body: Purely User Profile Related Information */}
            <div className="p-6 space-y-5">
              {/* Centered Avatar and Status */}
              <div className="flex flex-col items-center text-center space-y-2">
                <div className="relative">
                  <div className="w-20 h-20 rounded-full bg-emerald-600 text-white font-bold text-2xl flex items-center justify-center ring-4 ring-emerald-500/30 shadow-md">
                    {getInitials(myDisplayName || myProfile.hostname || 'User')}
                  </div>
                  <span
                    className={`absolute bottom-0 right-1 w-4 h-4 rounded-full ring-2 ${
                      isLight ? 'ring-white' : 'ring-[#111b21]'
                    } ${isActuallyConnected ? 'bg-emerald-500' : 'bg-amber-400'}`}
                  />
                </div>
                <div>
                  <h4 className={`text-base font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    {myDisplayName || myProfile.hostname || 'My Device'}
                  </h4>
                  <p className="text-xs text-slate-400 font-sans mt-0.5">
                    Host: <span className="font-semibold text-emerald-400 font-mono">{myProfile.hostname || 'DESKTOP-LAN'}</span> (You)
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
                  className={`w-full px-3.5 py-2.5 border rounded-xl text-xs transition-colors focus:outline-none ${
                    isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20'
                      : 'bg-[#202c33] border-transparent text-slate-100 placeholder:text-slate-400 focus:ring-1 focus:ring-emerald-500/40'
                  }`}
                />
                <p className="text-[11px] text-slate-400">
                  This name is displayed to other peers on your local network.
                </p>
              </div>

              {/* Station Local IP & Port Card */}
              <div className={`p-3.5 rounded-xl border space-y-2.5 ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#162127] border-[#222e35]'
              }`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Local Station IP</span>
                  <span className="font-mono font-bold text-emerald-400 text-sm">
                    {myProfile.ipAddress || '127.0.0.1'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Messaging TCP Port</span>
                  <span className="font-mono text-slate-300">
                    :{myProfile.tcpPort || CONFIG.tcpMessagePort}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Connection Status</span>
                  <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    <span>{isActuallyConnected ? 'Available on LAN' : 'Standalone'}</span>
                  </span>
                </div>
              </div>

              {/* 1-Click Copy IP Button */}
              <button
                type="button"
                onClick={handleCopyIp}
                className={`w-full py-2.5 px-3.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                  isLight
                    ? 'border-slate-200 bg-white hover:bg-slate-100 text-slate-800'
                    : 'border-[#222e35] bg-[#202c33] hover:bg-[#2a3942] text-slate-100'
                }`}
              >
                {copiedIp ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-emerald-400" />}
                <span>{copiedIp ? 'Address Copied to Clipboard!' : `Copy IP Address (${myProfile.ipAddress || '127.0.0.1'}:${myProfile.tcpPort || CONFIG.tcpMessagePort})`}</span>
              </button>
            </div>

            {/* Footer */}
            <div className={`p-4 border-t flex justify-end ${isLight ? 'border-slate-200' : 'border-[#222e35]'}`}>
              <button
                onClick={() => setIsProfileOpen(false)}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs cursor-pointer shadow-xs"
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
