'use client';

/**
 * Lymora LAN - Primary Messenger View
 * Serverless Peer-to-Peer Desktop LAN Messenger
 */

import React, { useState, useEffect } from 'react';
import IdentityCard from '../components/IdentityCard';
import { useNetworkInterface } from '../utils/hooks';
import {
  MessageSquare,
  Search,
  UserPlus,
  RefreshCw,
  Send,
  Paperclip,
  Check,
  Wifi,
  X,
  Settings,
  Sun,
  Moon,
  FileText,
  Copy,
  Radio,
  FolderUp,
  Download,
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
  const [activeTab, setActiveTab] = useState<'chats' | 'devices' | 'files'>('chats');
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>('dark');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAddPeerOpen, setIsAddPeerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [myDisplayName, setMyDisplayName] = useState('My Station');
  const [copiedIp, setCopiedIp] = useState(false);

  const [customIpInput, setCustomIpInput] = useState('');

  const {
    myProfile,
    setMyProfile,
    networkStatus,
    isRefreshingNetwork,
    networkRefreshToast,
    detectedAdapters,
    isManualOverride,
    refreshNetwork: handleRefreshNetwork,
    applyManualIp,
    updateDisplayName,
  } = useNetworkInterface({
    initialDisplayName: '',
    onIpChange: (newIp) => {
      console.log(`[Lymora LAN] Active network IP changed to: ${newIp}`);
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

  // Peers state
  const [peers, setPeers] = useState<Peer[]>([
    {
      id: '192.168.1.42:8889',
      displayName: 'MacBook-Pro-Alice',
      ipAddress: '192.168.1.42',
      tcpPort: 8889,
      status: 'ONLINE',
      lastSeenEpochMs: Date.now() - 1200,
      deviceType: 'laptop',
    },
    {
      id: '192.168.1.78:8889',
      displayName: 'Studio-Workstation',
      ipAddress: '192.168.1.78',
      tcpPort: 8889,
      status: 'ONLINE',
      lastSeenEpochMs: Date.now() - 2500,
      deviceType: 'desktop',
    },
    {
      id: '192.168.1.99:8889',
      displayName: 'Pixel-Hotspot-Dev',
      ipAddress: '192.168.1.99',
      tcpPort: 8889,
      status: 'AWAY',
      lastSeenEpochMs: Date.now() - 1000 * 60 * 18,
      deviceType: 'mobile',
    },
  ]);

  // Periodic backend sync for real peers if Spring Boot is active
  useEffect(() => {
    const syncPeers = async () => {
      try {
        const res = await fetch('http://localhost:8080/api/peers');
        if (res.ok) {
          const remotePeers: Peer[] = await res.json();
          if (Array.isArray(remotePeers) && remotePeers.length > 0) {
            setPeers((prev) => {
              const merged = [...remotePeers];
              for (const p of prev) {
                if (!merged.some((m) => m.id === p.id)) {
                  merged.push(p);
                }
              }
              return merged;
            });
          }
        }
      } catch {}
    };

    syncPeers();
    const interval = setInterval(syncPeers, 3000);
    return () => clearInterval(interval);
  }, []);

  const [selectedPeerId, setSelectedPeerId] = useState<string | null>('192.168.1.42:8889');

  const [messages, setMessages] = useState<Record<string, Message[]>>({
    '192.168.1.42:8889': [
      {
        id: '1',
        from: 'MacBook-Pro-Alice',
        to: 'me',
        body: 'Hello from across the office! Connected via Lymora LAN.',
        timestamp: Date.now() - 1000 * 60 * 60 * 25,
        outgoing: false,
      },
      {
        id: '2',
        from: 'me',
        to: '192.168.1.42:8889',
        body: 'Great to see you on the network. Fast direct TCP socket delivery is working smoothly.',
        timestamp: Date.now() - 1000 * 60 * 60 * 24,
        outgoing: true,
      },
      {
        id: '3',
        from: 'MacBook-Pro-Alice',
        to: 'me',
        body: 'Zero cloud latency! Are we sharing files over LAN today?',
        timestamp: Date.now() - 1000 * 60 * 5,
        outgoing: false,
      },
    ],
    '192.168.1.78:8889': [
      {
        id: 's1',
        from: 'Studio-Workstation',
        to: 'me',
        body: 'Ready for batch sync. LAN throughput is running over 85 MB/s.',
        timestamp: Date.now() - 1000 * 60 * 30,
        outgoing: false,
      },
    ],
  });

  const [sharedFiles, setSharedFiles] = useState<SharedFile[]>([
    {
      id: 'f-101',
      name: 'architecture_diagram_v2.png',
      size: '4.2 MB',
      sender: 'MacBook-Pro-Alice',
      senderIp: '192.168.1.42',
      timestamp: Date.now() - 1000 * 60 * 14,
      status: 'completed',
    },
    {
      id: 'f-102',
      name: 'dataset_backup_2026.zip',
      size: '142.8 MB',
      sender: 'Studio-Workstation',
      senderIp: '192.168.1.78',
      timestamp: Date.now() - 1000 * 60 * 60 * 2,
      status: 'completed',
    },
  ]);

  const [inputText, setInputText] = useState('');
  const [manualIp, setManualIp] = useState('');
  const [manualPort, setManualPort] = useState('8889');
  const [manualName, setManualName] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const selectedPeer = peers.find((p) => p.id === selectedPeerId) || null;

  const filteredPeers = peers.filter((p) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return p.displayName.toLowerCase().includes(q) || p.ipAddress.includes(q);
  });

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || !selectedPeerId) return;

    const newMsg: Message = {
      id: Math.random().toString(36).substring(7),
      from: 'me',
      to: selectedPeerId,
      body: inputText.trim(),
      timestamp: Date.now(),
      outgoing: true,
    };

    setMessages((prev) => ({
      ...prev,
      [selectedPeerId]: [...(prev[selectedPeerId] || []), newMsg],
    }));

    // Post to Spring Boot backend if available
    fetch('http://localhost:8080/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetPeerId: selectedPeerId,
        body: inputText.trim(),
        type: 'text',
      }),
    }).catch(() => {});

    setInputText('');
  };

  const handleAddManualPeer = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanIp = manualIp.trim();
    if (!cleanIp) return;

    const port = parseInt(manualPort, 10) || 8889;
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

    // Also register on backend
    fetch('http://localhost:8080/api/peers/manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ipAddress: cleanIp,
        tcpPort: port,
        displayName: newPeer.displayName,
      }),
    }).catch(() => {});
  };

  const handleCopyIp = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(`${myProfile.ipAddress}:${myProfile.tcpPort}`);
    }
    setCopiedIp(true);
    setTimeout(() => setCopiedIp(false), 2000);
  };

  const handleRefreshDiscovery = () => {
    setIsRefreshing(true);
    fetch('http://localhost:8080/api/peers/scan', { method: 'POST' }).catch(() => {});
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

  return (
    <div
      className={`flex flex-col h-screen w-screen font-sans antialiased overflow-hidden select-none ${
        isLight
          ? 'bg-[#F8FAFC] text-slate-900'
          : 'bg-[#090A10] text-slate-100'
      }`}
    >
      {/* 1. TOP APP BAR */}
      <header
        className={`h-14 border-b px-4 sm:px-5 flex items-center justify-between shrink-0 z-30 transition-colors ${
          isLight
            ? 'bg-white/95 border-slate-200/80 backdrop-blur-md'
            : 'bg-[#0D101A]/95 border-[#1A2033] backdrop-blur-md'
        }`}
      >
        {/* Brand & Network Presence */}
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-xs shadow-xs">
            L
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-xs sm:text-sm tracking-tight text-slate-100">Lymora LAN</span>
              <span
                className={`w-2 h-2 rounded-full ${
                  networkStatus === 'ACTIVE'
                    ? 'bg-emerald-500 ring-2 ring-emerald-500/20'
                    : 'bg-amber-400 ring-2 ring-amber-400/20 animate-pulse'
                }`}
              />
            </div>
            <div className="text-[10px] text-slate-400 font-mono flex items-center gap-1.5">
              <span>lymora.in</span>
              <span>·</span>
              <span
                className={
                  networkStatus === 'ACTIVE'
                    ? 'text-emerald-400'
                    : 'text-amber-400'
                }
              >
                {networkStatus === 'ACTIVE'
                  ? 'LAN Engine Active'
                  : 'Searching for Network'}
              </span>
            </div>
          </div>
        </div>

        {/* Global Search Bar */}
        <div className="flex-1 max-w-xs mx-4 hidden md:block">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              placeholder="Search devices or messages..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full pl-9 pr-3 py-1.5 border rounded-xl text-xs transition-all focus:outline-none ${
                isLight
                  ? 'bg-slate-100/90 border-slate-200 text-slate-900 focus:bg-white focus:ring-2 focus:ring-indigo-500/20'
                  : 'bg-[#121624] border-[#1E2538] text-slate-200 focus:bg-[#161B2B] focus:ring-2 focus:ring-indigo-500/30'
              }`}
            />
          </div>
        </div>

        {/* Header Right: Actions & My Station Profile Card */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            onClick={handleRefreshDiscovery}
            title="Scan local network for devices"
            className={`p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border text-xs transition-colors flex items-center gap-1.5 cursor-pointer ${
              isLight
                ? 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                : 'border-[#1E2538] bg-[#121624] hover:bg-[#191F33] text-slate-300'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-indigo-400' : ''}`} />
            <span className="hidden xl:inline font-medium">Scan</span>
          </button>

          <button
            onClick={() => setIsAddPeerOpen(true)}
            title="Add Device manually by IP"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs shadow-xs transition-all cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Add Device</span>
          </button>

          {/* User Station Profile Card (Header Right) */}
          <div
            className={`flex items-center gap-2.5 pl-2.5 pr-1.5 py-1 rounded-xl border transition-all ${
              isLight
                ? 'bg-slate-50 border-slate-200 text-slate-800'
                : 'bg-[#121624] border-[#1E2538] text-slate-100 hover:border-slate-700'
            }`}
          >
            {/* Avatar with Status Dot */}
            <div className="relative shrink-0">
              <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white font-bold text-[11px] flex items-center justify-center">
                ME
              </div>
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ${
                  isLight ? 'ring-white' : 'ring-[#121624]'
                } ${networkStatus === 'ACTIVE' ? 'bg-emerald-500' : 'bg-amber-400'}`}
              />
            </div>

            {/* Station Identity Info */}
            <div className="flex flex-col text-left leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold max-w-[110px] truncate text-slate-100">
                  {myDisplayName || myProfile.hostname || 'My Station'}
                </span>
                <span className="text-[9px] text-indigo-400 font-semibold">(You)</span>
              </div>
              <div className="text-[10px] font-mono text-slate-400">
                {myProfile.ipAddress || '127.0.0.1'}:{myProfile.tcpPort || 8889}
              </div>
            </div>

            {/* Quick Actions: Re-scan, Copy IP, Settings */}
            <div className="flex items-center gap-0.5 pl-1.5 border-l border-slate-200 dark:border-[#1E2538]">
              <button
                type="button"
                onClick={handleRefreshNetwork}
                disabled={isRefreshingNetwork}
                title="Re-scan Network Routing"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.08] transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingNetwork ? 'animate-spin text-indigo-400' : ''}`} />
              </button>
              <button
                type="button"
                onClick={handleCopyIp}
                title="Copy Station IP"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                {copiedIp ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                title="Lymora LAN Settings"
                className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* 2. MAIN APPLICATION WORKSPACE */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sleek Navigation Rail */}
        <nav
          className={`w-14 sm:w-16 border-r flex flex-col items-center py-3.5 justify-between shrink-0 select-none ${
            isLight
              ? 'bg-white border-slate-200'
              : 'bg-[#0B0E16] border-[#181D2D]'
          }`}
        >
          {/* Section Tabs */}
          <div className="flex flex-col items-center gap-2 w-full px-1.5">
            <button
              onClick={() => setActiveTab('chats')}
              title="Chats"
              className={`w-full py-2 rounded-xl flex flex-col items-center gap-1 transition-all cursor-pointer ${
                activeTab === 'chats'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : isLight
                  ? 'text-slate-600 hover:bg-slate-100'
                  : 'text-slate-400 hover:bg-white/[0.04]'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span className="text-[9px] font-medium tracking-tight">Chats</span>
            </button>

            <button
              onClick={() => setActiveTab('devices')}
              title="Devices"
              className={`w-full py-2 rounded-xl flex flex-col items-center gap-1 transition-all cursor-pointer ${
                activeTab === 'devices'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : isLight
                  ? 'text-slate-600 hover:bg-slate-100'
                  : 'text-slate-400 hover:bg-white/[0.04]'
              }`}
            >
              <Radio className="w-4 h-4" />
              <span className="text-[9px] font-medium tracking-tight">Devices</span>
            </button>

            <button
              onClick={() => setActiveTab('files')}
              title="Shared Files"
              className={`w-full py-2 rounded-xl flex flex-col items-center gap-1 transition-all cursor-pointer ${
                activeTab === 'files'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : isLight
                  ? 'text-slate-600 hover:bg-slate-100'
                  : 'text-slate-400 hover:bg-white/[0.04]'
              }`}
            >
              <FolderUp className="w-4 h-4" />
              <span className="text-[9px] font-medium tracking-tight">Files</span>
            </button>
          </div>

          {/* Theme Quick Switcher */}
          <div className="flex flex-col items-center">
            <button
              onClick={() => setThemeMode(isLight ? 'dark' : 'light')}
              title={`Switch to ${isLight ? 'Dark' : 'Light'} mode`}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                isLight
                  ? 'border-slate-200 text-slate-700 hover:bg-slate-100'
                  : 'border-[#1E2538] text-slate-400 hover:text-slate-200 hover:bg-[#181D2E]'
              }`}
            >
              {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
          </div>
        </nav>

        {/* Sidebar: Online Devices & Chats List */}
        <aside
          className={`w-72 sm:w-80 border-r flex flex-col shrink-0 select-none ${
            isLight
              ? 'bg-[#FBFBFC] border-slate-200'
              : 'bg-[#0E111C] border-[#181D2D]'
          }`}
        >
          {/* List Subheader */}
          <div
            className={`px-4 py-3 flex items-center justify-between text-[11px] font-semibold tracking-wider uppercase border-b ${
              isLight
                ? 'bg-white border-slate-200 text-slate-500'
                : 'bg-[#0E111C] border-[#181D2D] text-slate-400'
            }`}
          >
            <div className="flex items-center gap-2">
              <span>Connected Devices</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-[#181D2D] text-slate-400">
                {filteredPeers.length}
              </span>
            </div>
            <span className="flex items-center gap-1.5 text-emerald-400 font-mono normal-case text-[10px]">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>{filteredPeers.filter((p) => p.status === 'ONLINE').length} Active</span>
            </span>
          </div>

          {/* Devices List */}
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {filteredPeers.map((peer) => {
              const isSelected = selectedPeerId === peer.id;
              const pMsgs = messages[peer.id] || [];
              const lastMsg = pMsgs[pMsgs.length - 1];

              return (
                <IdentityCard
                  key={peer.id}
                  displayName={peer.displayName}
                  hostname={peer.hostname && !/^[0-9.:]+$/.test(peer.hostname) && !peer.hostname.includes(peer.ipAddress) ? peer.hostname : (peer.displayName || 'Peer')}
                  ipAddress={peer.ipAddress}
                  tcpPort={peer.tcpPort}
                  status={peer.status}
                  isSelected={isSelected}
                  isLight={isLight}
                  subtitle={lastMsg ? (lastMsg.outgoing ? `You: ${lastMsg.body}` : lastMsg.body) : undefined}
                  rightAction={
                    <span
                      className={`text-[9px] font-mono uppercase px-1.5 py-0.5 rounded-md ${
                        peer.status === 'ONLINE'
                          ? 'text-emerald-500 bg-emerald-500/10'
                          : 'text-amber-400 bg-amber-400/10'
                      }`}
                    >
                      {peer.status}
                    </span>
                  }
                  onClick={() => {
                    setSelectedPeerId(peer.id);
                    setActiveTab('chats');
                  }}
                />
              );
            })}
          </div>

          {/* Sidebar Footer Info */}
          <div
            className={`p-3 border-t flex items-center justify-between text-[11px] ${
              isLight ? 'border-slate-200 text-slate-500' : 'border-[#181D2D] text-slate-400'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="font-medium text-xs">Direct TCP Port {myProfile.tcpPort}</span>
            </div>
            <button
              onClick={() => setIsAddPeerOpen(true)}
              className="text-indigo-500 hover:text-indigo-400 font-medium cursor-pointer"
            >
              + Quick Add
            </button>
          </div>
        </aside>

        {/* Main Content Area: Tab switching between Chats, Devices, and Files */}
        {activeTab === 'chats' && (
          selectedPeer ? (
            <main className="flex-1 h-full flex flex-col overflow-hidden">
              {/* Chat Peer Header */}
              <header
                className={`h-14 border-b px-5 flex items-center justify-between shrink-0 ${
                  isLight
                    ? 'bg-white border-slate-200'
                    : 'bg-[#0E111C] border-[#181D2D]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-[#181D2C] border border-white/5 flex items-center justify-center font-bold text-xs text-slate-200 shadow-xs">
                    {selectedPeer.displayName.substring(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-slate-100">{selectedPeer.displayName}</div>
                    <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1.5">
                      <span>{selectedPeer.ipAddress}:{selectedPeer.tcpPort}</span>
                      <span>·</span>
                      <span className="text-emerald-400">Direct TCP Link</span>
                    </div>
                  </div>
                </div>

                <div
                  className={`px-2.5 py-1 rounded-lg border text-[10px] font-mono flex items-center gap-1.5 ${
                    isLight
                      ? 'border-slate-200 bg-slate-50 text-slate-600'
                      : 'border-emerald-500/20 bg-emerald-500/10 text-emerald-400'
                  }`}
                >
                  <Wifi className="w-3 h-3 text-emerald-400" />
                  <span>Low Latency LAN</span>
                </div>
              </header>

              {/* Chat Stream */}
              <div className="flex-1 overflow-y-auto p-5 space-y-6">
                {dayGroups.map((group, gIdx) => (
                  <div key={gIdx} className="space-y-4">
                    {/* Clean unboxed day separator */}
                    <div className="flex items-center justify-center my-3 relative">
                      <div className={`absolute inset-0 flex items-center ${isLight ? 'border-slate-200' : 'border-[#181D2D]'}`}>
                        <div className="w-full border-t border-inherit" />
                      </div>
                      <div
                        className={`relative px-3 py-0.5 rounded-full text-[10px] font-medium uppercase tracking-wider ${
                          isLight
                            ? 'bg-[#F8FAFC] text-slate-400'
                            : 'bg-[#090A10] text-slate-500'
                        }`}
                      >
                        {group.label}
                      </div>
                    </div>

                    {/* Messages in Group */}
                    <div className="space-y-2">
                      {group.msgs.map((msg, mIdx) => {
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${msg.outgoing ? 'items-end' : 'items-start'}`}
                          >
                            {!msg.outgoing && (mIdx === 0 || group.msgs[mIdx - 1].outgoing !== msg.outgoing) && (
                              <span className="text-[10px] font-semibold text-slate-400 px-1 mb-1">
                                {msg.from}
                              </span>
                            )}

                            <div
                              className={`max-w-[75%] sm:max-w-[65%] rounded-2xl px-4 py-2.5 text-xs shadow-xs break-words transition-all ${
                                msg.outgoing
                                  ? 'bg-indigo-600 text-white rounded-br-xs'
                                  : isLight
                                  ? 'bg-white text-slate-900 border border-slate-200 rounded-bl-xs shadow-xs'
                                  : 'bg-[#141824] text-slate-100 border border-[#1E2538] rounded-bl-xs shadow-xs'
                              }`}
                            >
                              <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>

                              {/* Timestamp & Receipt */}
                              <div
                                className={`flex items-center justify-end gap-1 mt-1 text-[10px] font-mono ${
                                  msg.outgoing ? 'text-indigo-200' : 'text-slate-400'
                                }`}
                              >
                                <span>
                                  {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                                {msg.outgoing && <Check className="w-3.5 h-3.5 text-indigo-200" />}
                              </div>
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
                className={`p-4 border-t ${
                  isLight
                    ? 'bg-white border-slate-200'
                    : 'bg-[#0E111C] border-[#181D2D]'
                }`}
              >
                <form onSubmit={handleSendMessage} className="flex items-end gap-2.5 max-w-4xl mx-auto">
                  <button
                    type="button"
                    onClick={() => setActiveTab('files')}
                    title="Send a file over LAN"
                    className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                      isLight
                        ? 'border-slate-200 hover:bg-slate-100 text-slate-600'
                        : 'border-[#1E2538] hover:bg-[#161B2B] text-slate-300'
                    }`}
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <div
                    className={`flex-1 border rounded-xl px-3 py-2 transition-all ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-500/20'
                        : 'bg-[#121624] border-[#1E2538] focus-within:bg-[#161A2B] focus-within:ring-2 focus-within:ring-indigo-500/30'
                    }`}
                  >
                    <textarea
                      rows={1}
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSendMessage(e);
                        }
                      }}
                      placeholder={`Message ${selectedPeer.displayName}... (Enter to send)`}
                      className="w-full bg-transparent text-xs resize-none focus:outline-none max-h-32 leading-relaxed"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!inputText.trim()}
                    className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shadow-xs transition-all"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </footer>
            </main>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400">
              <MessageSquare className="w-12 h-12 mb-3 opacity-30 text-indigo-400" />
              <p className="text-sm font-semibold text-slate-300">No Chat Selected</p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                Pick a device from the left panel to begin instant peer-to-peer messaging.
              </p>
            </div>
          )
        )}

        {/* Tab 2: Nearby Devices Overview */}
        {activeTab === 'devices' && (
          <main className="flex-1 h-full overflow-y-auto p-6 sm:p-8">
            <div className="max-w-4xl mx-auto space-y-6">
              <div>
                <h2 className="text-base font-bold tracking-tight">Nearby Network Devices</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Active devices detected on your current local area network via UDP multicast and ARP.
                </p>
              </div>

              {/* Devices Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {peers.map((peer) => (
                  <div
                    key={peer.id}
                    className={`p-4 rounded-2xl border transition-all ${
                      isLight
                        ? 'bg-white border-slate-200 hover:border-indigo-300 shadow-xs'
                        : 'bg-[#111422] border-[#1D2336] hover:border-indigo-500/40 shadow-xs'
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-white font-bold text-xs flex items-center justify-center shadow-xs">
                          {peer.displayName.substring(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <h4 className="text-xs font-semibold">{peer.displayName}</h4>
                          <span className="text-[11px] text-slate-400 font-mono mt-0.5 block">
                            {peer.ipAddress}:{peer.tcpPort}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-full ${
                          peer.status === 'ONLINE'
                            ? 'text-emerald-500 bg-emerald-500/10'
                            : 'text-amber-400 bg-amber-400/10'
                        }`}
                      >
                        {peer.status}
                      </span>
                    </div>

                    <div className="mt-4 pt-3 border-t border-inherit flex items-center justify-between text-xs">
                      <span className="text-slate-400 text-[11px]">
                        Last seen {Math.round((Date.now() - peer.lastSeenEpochMs) / 1000)}s ago
                      </span>
                      <button
                        onClick={() => {
                          setSelectedPeerId(peer.id);
                          setActiveTab('chats');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs shadow-xs transition-colors cursor-pointer"
                      >
                        Open Chat
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </main>
        )}

        {/* Tab 3: Fast File Share */}
        {activeTab === 'files' && (
          <main className="flex-1 h-full overflow-y-auto p-6 sm:p-8">
            <div className="max-w-4xl mx-auto space-y-6">
              <div>
                <h2 className="text-base font-bold tracking-tight">LAN File Transfer</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Share files directly across devices on this Wi-Fi or Ethernet at maximum gigabit speeds.
                </p>
              </div>

              {/* Drag and Drop Card */}
              <div
                className={`p-8 rounded-2xl border-2 border-dashed text-center flex flex-col items-center justify-center transition-all ${
                  isLight
                    ? 'border-indigo-200 bg-indigo-50/40 hover:bg-indigo-50/70'
                    : 'border-indigo-500/30 bg-indigo-950/10 hover:bg-indigo-950/20'
                }`}
              >
                <FolderUp className="w-10 h-10 text-indigo-500 mb-3" />
                <h3 className="text-xs font-semibold">Drop files here to send over LAN</h3>
                <p className="text-[11px] text-slate-400 mt-1 max-w-sm">
                  Files are transferred directly device-to-device through local TCP sockets with zero cloud uploads.
                </p>
                <button
                  onClick={() => {
                    const sampleName = `document_share_${Date.now().toString().slice(-4)}.pdf`;
                    setSharedFiles((prev) => [
                      {
                        id: `f-${Date.now()}`,
                        name: sampleName,
                        size: '8.4 MB',
                        sender: myProfile.displayName,
                        senderIp: myProfile.ipAddress,
                        timestamp: Date.now(),
                        status: 'completed',
                      },
                      ...prev,
                    ]);
                  }}
                  className="mt-4 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs shadow-xs transition-colors cursor-pointer"
                >
                  Choose File to Send
                </button>
              </div>

              {/* Shared Files List */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Recent LAN Transfers
                </h3>
                <div className="space-y-2">
                  {sharedFiles.map((f) => (
                    <div
                      key={f.id}
                      className={`p-3.5 rounded-xl border flex items-center justify-between transition-colors ${
                        isLight
                          ? 'bg-white border-slate-200'
                          : 'bg-[#111422] border-[#1D2336]'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-lg bg-indigo-600/10 text-indigo-500 flex items-center justify-center">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-semibold">{f.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                            {f.size} · From {f.sender} ({f.senderIp})
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-[10px] font-mono text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-md">
                          Completed
                        </span>
                        <button
                          title="Save File"
                          className={`p-2 rounded-lg border text-xs transition-colors cursor-pointer ${
                            isLight
                              ? 'border-slate-200 hover:bg-slate-50 text-slate-700'
                              : 'border-[#222A40] hover:bg-[#181D2E] text-slate-300'
                          }`}
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </main>
        )}
      </div>

      {/* 3. PREFERENCES & SETTINGS MODAL */}
      {isSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div
            className={`border rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[90vh] transition-all ${
              isLight ? 'bg-white border-slate-200' : 'bg-[#111422] border-[#20273C]'
            }`}
          >
            <div className={`flex items-center justify-between px-6 py-4 border-b ${isLight ? 'border-slate-200' : 'border-[#1E253A]'}`}>
              <div className="flex items-center gap-2.5">
                <Settings className="w-4 h-4 text-indigo-500" />
                <h3 className="text-sm font-semibold">Lymora LAN Settings</h3>
              </div>
              <button
                onClick={() => setIsSettingsOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-current cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Station Display Name */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Device Display Name
                  </label>
                  <span className="text-[10px] text-slate-500 font-mono">
                    Host: {myProfile.hostname || 'DESKTOP-LAN'}
                  </span>
                </div>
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
                      ? 'bg-slate-50 border-slate-200 text-slate-900 focus:bg-white focus:ring-2 focus:ring-indigo-500/20'
                      : 'bg-[#0D101A] border-[#1E253A] text-slate-100 focus:bg-[#131726] focus:ring-2 focus:ring-indigo-500/30'
                  }`}
                />
                <p className="text-[10px] text-slate-500">
                  Automatically set to your host machine identification ({myProfile.hostname || 'DESKTOP-LAN'}). You can edit it anytime.
                </p>
              </div>

              {/* Local Network Info Card */}
              <div className={`p-4 rounded-xl border space-y-2.5 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#0D101A] border-[#1E253A]'}`}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Active LAN IP</span>
                  <span className="font-mono font-medium text-emerald-400">{myProfile.ipAddress || 'Detecting...'}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">TCP Socket Port</span>
                  <span className="font-mono font-medium">{myProfile.tcpPort}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Host Identification</span>
                  <span className="font-mono font-medium">{myProfile.hostname}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400">Domain</span>
                  <span className="font-mono font-medium text-indigo-500">lymora.in</span>
                </div>

                <div className="pt-2 border-t border-slate-200/50 dark:border-[#1E253A]/50">
                  <button
                    onClick={handleRefreshNetwork}
                    disabled={isRefreshingNetwork}
                    className="w-full py-2.5 px-4 rounded-xl border border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 hover:text-indigo-300 font-semibold text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingNetwork ? 'animate-spin' : ''}`} />
                    <span>{isRefreshingNetwork ? 'Re-scanning Network Routing...' : 'Refresh Network Info'}</span>
                  </button>
                  {networkRefreshToast && (
                    <div className="mt-2 text-center text-[11px] font-mono text-emerald-400 bg-emerald-500/10 py-1.5 px-3 rounded-lg border border-emerald-500/20">
                      ✓ {networkRefreshToast}
                    </div>
                  )}
                  <p className="mt-1.5 text-[10px] text-slate-500 text-center">
                    Forces an immediate re-detection of active Windows routing when switching between Wi-Fi and Mobile Hotspot.
                  </p>
                </div>

                {/* Detected Adapters on This PC */}
                {detectedAdapters.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200/50 dark:border-[#1E253A]/50">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                      Detected PC Adapters (Click to Switch)
                    </label>
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {detectedAdapters.map((ad, idx) => {
                        const isCurrent = myProfile.ipAddress === ad.ip;
                        return (
                          <div
                            key={idx}
                            className={`flex items-center justify-between p-2 rounded-lg border text-xs ${
                              isCurrent
                                ? 'border-indigo-500/50 bg-indigo-500/10 text-indigo-400'
                                : isLight
                                ? 'border-slate-200 bg-white text-slate-700'
                                : 'border-[#1E253A] bg-[#111422] text-slate-300'
                            }`}
                          >
                            <div className="min-w-0 flex-1 pr-2">
                              <div className="font-semibold truncate text-[11px] flex items-center gap-1.5">
                                <span className="truncate">{ad.name}</span>
                                {ad.hasGateway && (
                                  <span className="text-[9px] px-1 py-0.2 bg-emerald-500/20 text-emerald-400 rounded shrink-0">
                                    Gateway
                                  </span>
                                )}
                              </div>
                              <div className="font-mono text-[10px] opacity-75">{ad.ip}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => applyManualIp(ad.ip)}
                              className={`px-2 py-1 rounded text-[10px] font-semibold cursor-pointer shrink-0 transition-colors ${
                                isCurrent
                                  ? 'bg-indigo-600 text-white'
                                  : 'border border-indigo-500/30 text-indigo-400 hover:bg-indigo-500/10'
                              }`}
                            >
                              {isCurrent ? 'Active' : 'Use This IP'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Manual IP Override Box */}
                <div className="space-y-2 pt-2 border-t border-slate-200/50 dark:border-[#1E253A]/50">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                      Manual IP Override
                    </label>
                    {isManualOverride && (
                      <span className="text-[9px] font-mono text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded">
                        Manual Override Active
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="e.g. 192.168.43.100"
                      value={customIpInput}
                      onChange={(e) => setCustomIpInput(e.target.value)}
                      className={`flex-1 px-3 py-1.5 border rounded-xl text-xs font-mono transition-colors focus:outline-none ${
                        isLight
                          ? 'bg-white border-slate-200 text-slate-900 focus:ring-2 focus:ring-indigo-500/20'
                          : 'bg-[#111422] border-[#1E253A] text-slate-100 focus:ring-2 focus:ring-indigo-500/30'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (customIpInput.trim()) {
                          applyManualIp(customIpInput.trim());
                        }
                      }}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-colors cursor-pointer shrink-0"
                    >
                      Set IP
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomIpInput('');
                        applyManualIp('auto');
                      }}
                      title="Reset to Windows Auto-Detection"
                      className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                        isLight
                          ? 'border-slate-200 hover:bg-slate-100 text-slate-600'
                          : 'border-[#1E253A] hover:bg-[#161B2B] text-slate-400'
                      }`}
                    >
                      Auto
                    </button>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    If automatic detection selects the wrong interface, pick your adapter above or type your exact IP here.
                  </p>
                </div>
              </div>

              {/* Theme Mode */}
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 block">
                  Interface Appearance
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setThemeMode('dark')}
                    className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                      themeMode === 'dark'
                        ? 'border-indigo-500 bg-indigo-950/30 text-white shadow-xs'
                        : isLight
                        ? 'border-slate-200 text-slate-700'
                        : 'border-[#1E253A] text-slate-400'
                    }`}
                  >
                    <Moon className="w-4 h-4" /> Dark Mode
                  </button>
                  <button
                    onClick={() => setThemeMode('light')}
                    className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                      themeMode === 'light'
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-900 shadow-xs'
                        : isLight
                        ? 'border-slate-200 text-slate-700'
                        : 'border-[#1E253A] text-slate-400'
                    }`}
                  >
                    <Sun className="w-4 h-4" /> Light Mode
                  </button>
                </div>
              </div>
            </div>

            <div className={`p-4 border-t flex justify-end ${isLight ? 'border-slate-200' : 'border-[#1E253A]'}`}>
              <button
                onClick={() => setIsSettingsOpen(false)}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-colors cursor-pointer"
              >
                Save &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. ADD DEVICE BY IP MODAL */}
      {isAddPeerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div
            className={`border rounded-2xl w-full max-w-md overflow-hidden shadow-2xl p-6 space-y-4 transition-all ${
              isLight ? 'bg-white border-slate-200' : 'bg-[#111422] border-[#20273C]'
            }`}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold">Add Device by IP</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Directly connect to another device running Lymora LAN.
                </p>
              </div>
              <button onClick={() => setIsAddPeerOpen(false)} className="p-1 text-slate-400 hover:text-current cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddManualPeer} className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400">Device IP Address *</label>
                <input
                  type="text"
                  placeholder="e.g. 192.168.1.75"
                  value={manualIp}
                  onChange={(e) => setManualIp(e.target.value)}
                  required
                  className={`w-full px-3.5 py-2 border rounded-xl text-xs transition-colors focus:outline-none ${
                    isLight
                      ? 'bg-slate-50 border-slate-200 focus:bg-white focus:ring-2 focus:ring-indigo-500/20'
                      : 'bg-[#0D101A] border-[#1E253A] focus:bg-[#131726] focus:ring-2 focus:ring-indigo-500/30'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-400">TCP Port</label>
                  <input
                    type="number"
                    value={manualPort}
                    onChange={(e) => setManualPort(e.target.value)}
                    className={`w-full px-3.5 py-2 border rounded-xl text-xs transition-colors focus:outline-none ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 focus:bg-white focus:ring-2 focus:ring-indigo-500/20'
                        : 'bg-[#0D101A] border-[#1E253A] focus:bg-[#131726] focus:ring-2 focus:ring-indigo-500/30'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-400">Device Name</label>
                  <input
                    type="text"
                    placeholder="e.g. Alice's PC"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    className={`w-full px-3.5 py-2 border rounded-xl text-xs transition-colors focus:outline-none ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 focus:bg-white focus:ring-2 focus:ring-indigo-500/20'
                        : 'bg-[#0D101A] border-[#1E253A] focus:bg-[#131726] focus:ring-2 focus:ring-indigo-500/30'
                    }`}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setIsAddPeerOpen(false)}
                  className={`px-3.5 py-2 rounded-xl border text-xs cursor-pointer ${
                    isLight ? 'border-slate-200 hover:bg-slate-50' : 'border-[#1E253A] hover:bg-[#161B2B]'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs shadow-xs transition-colors cursor-pointer"
                >
                  Connect &amp; Chat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
