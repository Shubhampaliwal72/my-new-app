'use client';

/**
 * Lymora LAN - Primary Messenger View
 * Serverless Peer-to-Peer Desktop LAN Messenger
 */

import React, { useState, useEffect } from 'react';
import IdentityCard, { getInitials } from '../components/IdentityCard';
import { useNetworkInterface } from '../utils/hooks';
import { CONFIG } from '../config/env';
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
  ChevronDown,
  Activity,
  FolderArchive,
  AlertCircle,
  Plus,
  ArrowLeft,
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
  const [activeTab, setActiveTab] = useState<'chats' | 'diagnostics' | 'files'>('chats');
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(CONFIG.defaultTheme);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'all' | 'general' | 'network' | 'appearance'>('all');
  const [settingsSubView, setSettingsSubView] = useState<'main' | 'adapters'>('main');
  const [isAddPeerOpen, setIsAddPeerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [myDisplayName, setMyDisplayName] = useState('');
  const [copiedIp, setCopiedIp] = useState(false);

  const [customIpInput, setCustomIpInput] = useState('');

  // Global Escape key handler to consistently close modals and flyouts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSettingsOpen(false);
        setSettingsSubView('main');
        setIsAddPeerOpen(false);
        setIsProfileMenuOpen(false);
        setIsSearchExpanded(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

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

  // Peers state - dynamically populated by real LAN broadcasts
  const [peers, setPeers] = useState<Peer[]>([]);

  // Periodic backend sync for real peers if Spring Boot is active
  useEffect(() => {
    const syncPeers = async () => {
      try {
        const res = await fetch(`${CONFIG.backendUrl}/api/peers`);
        if (res.ok) {
          const remotePeers: Peer[] = await res.json();
          if (Array.isArray(remotePeers)) {
            setPeers(remotePeers);
          }
        }
      } catch {}
    };

    syncPeers();
    const interval = setInterval(syncPeers, 3000);
    return () => clearInterval(interval);
  }, []);

  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);

  // Keep selectedPeerId valid when peers list updates
  useEffect(() => {
    if (selectedPeerId && !peers.some((p) => p.id === selectedPeerId)) {
      setSelectedPeerId(null);
    }
  }, [peers, selectedPeerId]);

  const [messages, setMessages] = useState<Record<string, Message[]>>({});
  const [sharedFiles, setSharedFiles] = useState<SharedFile[]>([]);

  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileMenuRef = React.useRef<HTMLDivElement>(null);

  // Close profile dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    if (isProfileMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [isProfileMenuOpen]);

  const isActuallyConnected =
    (myProfile.ipAddress && myProfile.ipAddress !== '127.0.0.1') || networkStatus === 'ACTIVE';

  const [inputText, setInputText] = useState('');
  const [manualIp, setManualIp] = useState('');
  const [manualPort, setManualPort] = useState(CONFIG.tcpMessagePort.toString());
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
    fetch(`${CONFIG.backendUrl}/api/messages`, {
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

    // Also register on backend
    fetch(`${CONFIG.backendUrl}/api/peers/manual`, {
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
    fetch(`${CONFIG.backendUrl}/api/peers/scan`, { method: 'POST' }).catch(() => {});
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
      {/* 1. COMPACT TOP STATUS & TOOLBAR */}
      <header
        className={`h-13 border-b px-4 flex items-center justify-between shrink-0 select-none transition-colors ${
          isLight
            ? 'bg-white border-slate-200'
            : 'bg-[#0E111C] border-[#181D2D]'
        }`}
      >
        {/* Left: Branding & Connection Status */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-indigo-600 flex items-center justify-center text-white font-bold text-xs shadow-xs font-sans">
              L
            </div>
            <span className={`font-bold text-xs sm:text-sm tracking-tight font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
              {CONFIG.appName}
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-400">
            <span className={isLight ? 'text-slate-300' : 'text-slate-600'}>·</span>
            <div className="flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isActuallyConnected
                    ? 'bg-emerald-500'
                    : isRefreshingNetwork
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-slate-500'
                }`}
              />
              <span
                className={`font-sans text-xs font-medium ${
                  isActuallyConnected
                    ? 'text-emerald-500 dark:text-emerald-400'
                    : isRefreshingNetwork
                    ? 'text-amber-500 dark:text-amber-400'
                    : isLight
                    ? 'text-slate-600'
                    : 'text-slate-400'
                }`}
              >
                {isActuallyConnected
                  ? 'Connected'
                  : isRefreshingNetwork
                  ? 'Detecting LAN...'
                  : 'Standalone'}
              </span>
              {(myProfile.ipAddress || isActuallyConnected) && (
                <>
                  <span className={isLight ? 'text-slate-300' : 'text-slate-600'}>·</span>
                  <span className={`font-mono text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {myProfile.ipAddress || '127.0.0.1'}:{myProfile.tcpPort || CONFIG.tcpMessagePort}
                  </span>
                </>
              )}
              {myProfile.hostname && (
                <>
                  <span className={isLight ? 'text-slate-300' : 'text-slate-600'}>·</span>
                  <span className={`font-mono text-[11px] font-semibold ${isLight ? 'text-indigo-600' : 'text-indigo-400'}`}>
                    {myProfile.hostname}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Center: Expandable Search Bar */}
        {isSearchExpanded ? (
          <div className="flex-1 max-w-sm mx-3 animate-in fade-in-50 duration-150">
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                autoFocus
                type="text"
                placeholder="Search devices or messages..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setIsSearchExpanded(false);
                  }
                }}
                className={`w-full pl-9 pr-8 py-1.5 border rounded-xl text-xs font-sans transition-all focus:outline-none ${
                  isLight
                    ? 'bg-slate-100 border-slate-300 text-slate-900 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 placeholder:text-slate-400'
                    : 'bg-[#121624] border-[#1E2538] text-slate-100 focus:bg-[#161B2B] focus:ring-2 focus:ring-indigo-500/30 placeholder:text-slate-500'
                }`}
              />
              <button
                onClick={() => {
                  setSearchQuery('');
                  setIsSearchExpanded(false);
                }}
                className={`absolute right-2.5 p-0.5 cursor-pointer ${isLight ? 'text-slate-400 hover:text-slate-700' : 'text-slate-400 hover:text-slate-200'}`}
                title="Close Search (Esc)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1" />
        )}

        {/* Right: Actions & Simplified Account Avatar Menu */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Collapsible Search Trigger */}
          {!isSearchExpanded && (
            <button
              onClick={() => setIsSearchExpanded(true)}
              title="Search devices or messages"
              className={`p-1.5 rounded-xl border text-xs transition-colors cursor-pointer ${
                isLight
                  ? 'border-slate-200 bg-white hover:bg-slate-50 text-slate-600'
                  : 'border-[#1E2538] bg-[#121624] hover:bg-[#181D2D] text-slate-300'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Theme Toggle Button (Single Source of Truth) */}
          <button
            onClick={() => setThemeMode(isLight ? 'dark' : 'light')}
            title={isLight ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            className={`p-1.5 rounded-xl border text-xs transition-colors cursor-pointer ${
              isLight
                ? 'border-slate-200 bg-white hover:bg-slate-50 text-slate-600'
                : 'border-[#1E2538] bg-[#121624] hover:bg-[#181D2D] text-slate-300'
            }`}
          >
            {isLight ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>

          {/* Account / Profile Avatar Dropdown Menu */}
          <div className="relative" ref={profileMenuRef}>
            <button
              onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
              title="Station Profile & Network Controls"
              className={`flex items-center gap-1.5 pl-1.5 pr-2 py-1 rounded-xl border transition-all cursor-pointer ${
                isLight
                  ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-800'
                  : 'bg-[#121624] border-[#1E2538] hover:border-slate-600 text-slate-100'
              }`}
            >
              <div className="relative">
                <div className="w-6 h-6 rounded-lg bg-indigo-600 text-white font-bold text-[11px] flex items-center justify-center font-sans">
                  {getInitials(myDisplayName || myProfile.hostname || 'User')}
                </div>
                <span
                  className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ${
                    isLight ? 'ring-white' : 'ring-[#121624]'
                  } ${isActuallyConnected ? 'bg-emerald-500' : 'bg-amber-400'}`}
                />
              </div>
              <ChevronDown className="w-3 h-3 text-slate-400" />
            </button>

            {/* Profile Dropdown Popover */}
            {isProfileMenuOpen && (
              <div
                className={`absolute right-0 mt-2 w-64 rounded-2xl border shadow-xl p-3 z-50 animate-in fade-in-50 zoom-in-95 ${
                  isLight
                    ? 'bg-white border-slate-200 text-slate-800'
                    : 'bg-[#121624] border-[#1E2538] text-slate-100'
                }`}
              >
                {/* Station Identity Header */}
                <div className={`pb-2.5 border-b ${isLight ? 'border-slate-100' : 'border-[#1E2538]'} space-y-1`}>
                  <div className="flex items-center justify-between">
                    <span className={`font-semibold text-xs font-sans truncate ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                      {myDisplayName || myProfile.hostname || 'My Station'}
                    </span>
                    <span className="text-[9px] font-sans text-indigo-500 font-semibold">(You)</span>
                  </div>
                  <div className={`text-[10px] font-mono truncate flex items-center gap-1.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    <span>{myProfile.ipAddress || '127.0.0.1'}:{myProfile.tcpPort || CONFIG.tcpMessagePort}</span>
                    <span>·</span>
                    <span className="truncate">{myProfile.hostname || 'DESKTOP-LAN'}</span>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="pt-2 space-y-1 text-xs">
                  <button
                    onClick={() => {
                      handleRefreshDiscovery();
                      setIsProfileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                      isLight ? 'hover:bg-slate-100 text-slate-700' : 'hover:bg-white/5 text-slate-200'
                    }`}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-indigo-400' : 'text-slate-400'}`} />
                    <span className="font-sans">Scan Network for Peers</span>
                  </button>

                  <button
                    onClick={() => {
                      handleCopyIp();
                      setIsProfileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                      isLight ? 'hover:bg-slate-100 text-slate-700' : 'hover:bg-white/5 text-slate-200'
                    }`}
                  >
                    {copiedIp ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                    <span className="font-sans">{copiedIp ? 'Address Copied!' : 'Copy IP Address'}</span>
                  </button>

                  <button
                    onClick={() => {
                      setIsSettingsOpen(true);
                      setSettingsSubView('main');
                      setIsProfileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                      isLight ? 'hover:bg-slate-100 text-slate-700' : 'hover:bg-white/5 text-slate-200'
                    }`}
                  >
                    <Settings className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-sans">Network & Station Settings</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 2. MAIN APPLICATION WORKSPACE */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sleek Navigation Rail */}
        <nav
          className={`w-14 sm:w-16 border-r flex flex-col items-center py-3.5 justify-start shrink-0 select-none ${
            isLight
              ? 'bg-white border-slate-200'
              : 'bg-[#0B0E16] border-[#181D2D]'
          }`}
        >
          {/* Section Tabs - Rounded Pill Shaped Highlight */}
          <div className="flex flex-col items-center gap-2 w-full px-1.5">
            <button
              onClick={() => setActiveTab('chats')}
              title="Chats"
              className={`w-full py-2 px-1 rounded-full flex flex-col items-center gap-1 transition-all cursor-pointer ${
                activeTab === 'chats'
                  ? isLight
                    ? 'bg-indigo-600/[0.08] text-indigo-700 font-semibold ring-1 ring-indigo-600/20 shadow-xs'
                    : 'bg-indigo-500/[0.12] text-indigo-300 font-semibold ring-1 ring-indigo-400/20 shadow-xs'
                  : isLight
                  ? 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="text-[9px] font-medium tracking-tight">Chats</span>
            </button>

            <button
              onClick={() => setActiveTab('diagnostics')}
              title="Network Diagnostics & Topology"
              className={`w-full py-2 px-1 rounded-full flex flex-col items-center gap-1 transition-all cursor-pointer ${
                activeTab === 'diagnostics'
                  ? isLight
                    ? 'bg-indigo-600/[0.08] text-indigo-700 font-semibold ring-1 ring-indigo-600/20 shadow-xs'
                    : 'bg-indigo-500/[0.12] text-indigo-300 font-semibold ring-1 ring-indigo-400/20 shadow-xs'
                  : isLight
                  ? 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span className="text-[9px] font-sans font-medium tracking-tight">Network</span>
            </button>

            <button
              onClick={() => setActiveTab('files')}
              title="Shared Files"
              className={`w-full py-2 px-1 rounded-full flex flex-col items-center gap-1 transition-all cursor-pointer ${
                activeTab === 'files'
                  ? isLight
                    ? 'bg-indigo-600/[0.08] text-indigo-700 font-semibold ring-1 ring-indigo-600/20 shadow-xs'
                    : 'bg-indigo-500/[0.12] text-indigo-300 font-semibold ring-1 ring-indigo-400/20 shadow-xs'
                  : isLight
                  ? 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900'
                  : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
              }`}
            >
              <FolderUp className="w-3.5 h-3.5" />
              <span className="text-[9px] font-medium tracking-tight">Files</span>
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
          {/* Station Profile Card ("This Device") - Top-Left Visible Station Identity */}
          <div className={`p-2.5 border-b ${isLight ? 'bg-white border-slate-200' : 'bg-[#0E111C] border-[#181D2D]'}`}>
            <div className="flex items-center justify-between text-[10px] font-semibold tracking-wider uppercase mb-1.5 px-1">
              <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>This Device</span>
              <span className="flex items-center gap-1 text-emerald-500 dark:text-emerald-400 font-mono text-[9px] lowercase">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>{isActuallyConnected ? 'online' : 'detecting'}</span>
              </span>
            </div>
            <IdentityCard
              isSelf={true}
              displayName={myDisplayName || myProfile.displayName || myProfile.hostname || 'My Station'}
              hostname={myProfile.hostname || 'DESKTOP-LAN'}
              ipAddress={myProfile.ipAddress || '127.0.0.1'}
              tcpPort={myProfile.tcpPort || CONFIG.tcpMessagePort}
              status={isActuallyConnected ? 'ONLINE' : 'AWAY'}
              isLight={isLight}
              onClick={() => {
                setIsSettingsOpen(true);
                setSettingsSubView('main');
              }}
            />
          </div>

          {/* List Subheader with Single Canonical Add Device Button */}
          <div
            className={`px-4 py-2.5 flex items-center justify-between text-[11px] font-semibold tracking-wider uppercase border-b ${
              isLight
                ? 'bg-slate-50/60 border-slate-200 text-slate-600'
                : 'bg-[#0D101A] border-[#181D2D] text-slate-400'
            }`}
          >
            <div className="flex items-center gap-2">
              <span>Connected Devices</span>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${isLight ? 'bg-slate-100 text-slate-600' : 'bg-[#181D2D] text-slate-400'}`}>
                {filteredPeers.length}
              </span>
            </div>
            <button
              onClick={() => setIsAddPeerOpen(true)}
              title="Add device manually by IP address"
              className="flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300 transition-colors cursor-pointer normal-case"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Device</span>
            </button>
          </div>

          {/* Devices List */}
          <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-1.5 flex flex-col">
            {filteredPeers.length === 0 ? (
              <div className="p-6 text-center space-y-3 my-auto flex flex-col items-center justify-center">
                <div className="w-10 h-10 rounded-2xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
                  <Radio className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <p className={`text-xs font-semibold font-sans ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>No devices found yet</p>
                  <p className={`text-[11px] mt-1 leading-relaxed font-sans max-w-[200px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Listening for peer broadcasts on UDP port {CONFIG.udpDiscoveryPort}. Make sure other devices are on the same Wi-Fi or subnet.
                  </p>
                </div>
                <button
                  onClick={() => setIsAddPeerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium font-sans transition-colors cursor-pointer shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Device Manually</span>
                </button>
              </div>
            ) : (
              filteredPeers.map((peer) => {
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
                        className={`text-[9px] font-mono px-1.5 py-0.5 rounded-md ${
                          peer.status === 'ONLINE'
                            ? 'text-emerald-500 dark:text-emerald-400 bg-emerald-500/10'
                            : 'text-amber-500 dark:text-amber-400 bg-amber-400/10'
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
              })
            )}
          </div>

          {/* Sidebar Footer Info */}
          <div
            className={`p-3 border-t flex items-center justify-between text-[11px] ${
              isLight ? 'bg-white border-slate-200 text-slate-600' : 'bg-[#0E111C] border-[#181D2D] text-slate-400'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <span className="font-medium text-xs">Direct TCP Port {myProfile.tcpPort || CONFIG.tcpMessagePort}</span>
            </div>
            <button
              onClick={() => setIsAddPeerOpen(true)}
              className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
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
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs shadow-xs ${
                    isLight
                      ? 'bg-slate-100 border border-slate-200 text-slate-700'
                      : 'bg-[#181D2C] border border-white/5 text-slate-200'
                  }`}>
                    {selectedPeer.displayName.substring(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className={`text-sm font-semibold font-sans tracking-tight ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>{selectedPeer.displayName}</div>
                    <div className={`text-[10px] font-mono flex items-center gap-1.5 mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      <span>{selectedPeer.ipAddress}:{selectedPeer.tcpPort || CONFIG.tcpMessagePort}</span>
                      <span>·</span>
                      <span className="text-emerald-500 dark:text-emerald-400 font-sans">Direct Link</span>
                    </div>
                  </div>
                </div>

                <div className="text-[11px] font-sans flex items-center gap-1.5 text-emerald-500 dark:text-emerald-400">
                  <Wifi className="w-3.5 h-3.5" />
                  <span>Gigabit LAN</span>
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
                            ? 'bg-slate-100 text-slate-600'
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
                              <span className={`text-[10px] font-semibold px-1 mb-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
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
                                  msg.outgoing ? 'text-indigo-200' : isLight ? 'text-slate-500' : 'text-slate-400'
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
                      className={`w-full bg-transparent text-xs resize-none focus:outline-none max-h-32 leading-relaxed ${
                        isLight ? 'text-slate-900 placeholder:text-slate-400' : 'text-slate-100 placeholder:text-slate-500'
                      }`}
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
              <p className={`text-sm font-semibold font-sans ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                {peers.length === 0 ? 'No Devices Connected' : 'No Chat Selected'}
              </p>
              <p className={`text-xs mt-1 max-w-sm font-sans leading-relaxed ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                {peers.length === 0
                  ? `${CONFIG.appName} is actively listening on UDP port ${CONFIG.udpDiscoveryPort}. Once another station runs ${CONFIG.appName} on your local network, it will be discovered automatically.`
                  : 'Select a peer from the left sidebar to start low-latency direct TCP messaging.'}
              </p>
            </div>
          )
        )}

        {/* Tab 2: Network Diagnostics & Topology (Repurposed from redundant devices list) */}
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
                      : 'border-[#1E2538] bg-[#121624] hover:bg-[#181D2D] text-slate-200'
                  }`}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingNetwork ? 'animate-spin text-indigo-400' : ''}`} />
                  <span>Re-scan Interfaces</span>
                </button>
              </div>

              {/* Station Binding Overview Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div
                  className={`p-4 rounded-2xl border ${
                    isLight ? 'bg-white border-slate-200' : 'bg-[#111422] border-[#1D2336]'
                  }`}
                >
                  <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 block">
                    Active Station IP
                  </span>
                  <div className="text-sm font-semibold font-mono text-emerald-500 dark:text-emerald-400 mt-1 truncate">
                    {myProfile.ipAddress || 'Not Assigned'}
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 mt-0.5 block truncate">
                    Host: {myProfile.hostname || 'DESKTOP-LAN'}
                  </span>
                </div>

                <div
                  className={`p-4 rounded-2xl border ${
                    isLight ? 'bg-white border-slate-200' : 'bg-[#111422] border-[#1D2336]'
                  }`}
                >
                  <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 block">
                    Socket Transport
                  </span>
                  <div className={`text-sm font-semibold font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    TCP :{myProfile.tcpPort || CONFIG.tcpMessagePort}
                  </div>
                  <span className="text-[10px] font-mono text-slate-500 mt-0.5 block">
                    UDP Discovery :{CONFIG.udpDiscoveryPort}
                  </span>
                </div>

                <div
                  className={`p-4 rounded-2xl border ${
                    isLight ? 'bg-white border-slate-200' : 'bg-[#111422] border-[#1D2336]'
                  }`}
                >
                  <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 block">
                    Discovered Peers
                  </span>
                  <div className={`text-sm font-semibold font-sans mt-1 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                    {peers.length} Known Station{peers.length === 1 ? '' : 's'}
                  </div>
                  <span className="text-[10px] font-sans text-emerald-500 dark:text-emerald-400 mt-0.5 block">
                    {peers.filter((p) => p.status === 'ONLINE').length} Active Online
                  </span>
                </div>
              </div>

              {/* Physical Operating System Adapters */}
              <div
                className={`p-5 rounded-2xl border space-y-3 ${
                  isLight ? 'bg-white border-slate-200' : 'bg-[#111422] border-[#1D2336]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    Physical Network Adapters
                  </h3>
                  <span className="text-[10px] font-mono text-slate-500">
                    {detectedAdapters.length} Interface{detectedAdapters.length === 1 ? '' : 's'} Found
                  </span>
                </div>

                {detectedAdapters.length === 0 ? (
                  <div className={`p-4 text-center rounded-xl text-xs font-sans ${isLight ? 'bg-slate-50 border border-slate-200 text-slate-600' : 'bg-slate-900/30 border border-slate-800/40 text-slate-400'}`}>
                    No physical adapters returned by system query. Refresh or enter IP manually in Settings.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {detectedAdapters.map((adapter, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl border flex items-center justify-between text-xs ${
                          isLight
                            ? 'bg-slate-50 border-slate-200'
                            : 'bg-[#0E111C] border-[#181D2D]'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-indigo-600/10 text-indigo-500 flex items-center justify-center font-mono text-[10px] font-bold">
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
                            <span className="text-[9px] font-sans font-medium text-indigo-500 bg-indigo-500/10 px-2 py-0.5 rounded-md">
                              Gateway Route
                            </span>
                          )}
                          {myProfile.ipAddress === adapter.ip ? (
                            <span className="text-[9px] font-sans font-medium text-emerald-500 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md flex items-center gap-1">
                              <Check className="w-3 h-3" />
                              <span>Active Bound</span>
                            </span>
                          ) : (
                            <button
                              onClick={() => applyManualIp(adapter.ip)}
                              className={`text-[10px] font-sans font-medium transition-colors px-2 py-0.5 rounded cursor-pointer ${
                                isLight ? 'text-slate-600 hover:text-indigo-600 hover:bg-slate-100' : 'text-slate-400 hover:text-indigo-400 hover:bg-white/5'
                              }`}
                            >
                              Use Interface
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Subnet Sweep & Presence Daemon */}
              <div
                className={`p-5 rounded-2xl border space-y-3 ${
                  isLight ? 'bg-white border-slate-200' : 'bg-[#111422] border-[#1D2336]'
                }`}
              >
                <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  Subnet Discovery Protocol
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className={`p-3 rounded-xl space-y-1 ${isLight ? 'bg-slate-50 border border-slate-200' : 'bg-slate-900/30 border border-slate-800/40'}`}>
                    <span className={`font-sans text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Presence Multicast</span>
                    <p className={`font-mono text-xs ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                      224.0.0.251:{CONFIG.udpDiscoveryPort} (Broadcast 255.255.255.255)
                    </p>
                  </div>
                  <div className={`p-3 rounded-xl space-y-1 ${isLight ? 'bg-slate-50 border border-slate-200' : 'bg-slate-900/30 border border-slate-800/40'}`}>
                    <span className={`font-sans text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>Unicast Sweep (AP Isolation Bypass)</span>
                    <p className={`font-mono text-xs ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                      Direct Probe 1..254 across /24 subnet
                    </p>
                  </div>
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    onClick={handleRefreshDiscovery}
                    disabled={isRefreshing}
                    className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs font-sans shadow-xs transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                    <span>Broadcast Presence &amp; Sweep Subnet</span>
                  </button>
                </div>
              </div>
            </div>
          </main>
        )}

        {/* Tab 3: Fast File Share */}
        {activeTab === 'files' && (
          <main className="flex-1 h-full overflow-y-auto p-6 sm:p-8">
            <div className="max-w-4xl mx-auto space-y-6">
              <div>
                <h2 className={`text-base font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                  LAN File Transfer
                </h2>
                <p className={`text-xs mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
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
                <h3 className={`text-xs font-semibold ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                  Drop files here to send over LAN
                </h3>
                <p className={`text-[11px] mt-1 max-w-sm ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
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
                <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  Recent LAN Transfers
                </h3>
                {sharedFiles.length === 0 ? (
                  <div className={`p-8 text-center rounded-2xl border border-dashed flex flex-col items-center justify-center space-y-2 ${
                    isLight ? 'border-slate-300 bg-white' : 'border-slate-700/60 bg-transparent'
                  }`}>
                    <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
                      <FolderArchive className="w-5 h-5" />
                    </div>
                    <p className={`text-xs font-semibold font-sans ${isLight ? 'text-slate-800' : 'text-slate-300'}`}>
                      No transfers yet
                    </p>
                    <p className={`text-[11px] max-w-xs font-sans leading-relaxed ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Files shared with or received from peer devices on your network will be listed here.
                    </p>
                  </div>
                ) : (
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
                            <div className={`text-xs font-semibold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>{f.name}</div>
                            <div className={`text-[10px] font-mono mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              {f.size} · From {f.sender} ({f.senderIp})
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-[10px] font-sans text-emerald-500 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md">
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
                )}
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
            {/* Modal Navigation Header */}
            <div className={`flex items-center justify-between px-6 py-4 border-b ${isLight ? 'border-slate-200 bg-white' : 'border-[#1E253A] bg-[#111422]'}`}>
              <div className="flex items-center gap-2.5">
                {settingsSubView !== 'main' ? (
                  <button
                    onClick={() => setSettingsSubView('main')}
                    title="Back to Settings Overview"
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                      isLight ? 'bg-slate-100 text-indigo-600 hover:bg-slate-200' : 'bg-white/5 text-indigo-400 hover:bg-white/10'
                    }`}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                ) : (
                  <Settings className="w-4 h-4 text-indigo-500" />
                )}
                <h3 className={`text-sm font-semibold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                  {settingsSubView === 'adapters' ? 'Network Adapters & Override' : `${CONFIG.appName} Settings`}
                </h3>
              </div>
              <button
                onClick={() => {
                  setIsSettingsOpen(false);
                  setSettingsSubView('main');
                }}
                aria-label="Close Settings (Esc)"
                title="Close Settings (Esc)"
                className={`p-1.5 rounded-xl cursor-pointer transition-colors ${
                  isLight ? 'text-slate-400 hover:text-slate-900 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-white/10'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Category Navigation Pills (Main View) */}
            {settingsSubView === 'main' && (
              <div className={`px-6 pt-3 pb-0 border-b flex items-center gap-2 text-xs select-none ${isLight ? 'border-slate-200 bg-slate-50/50' : 'border-[#1E253A] bg-[#0E111C]/50'}`}>
                {[
                  { id: 'all', label: 'All Settings' },
                  { id: 'general', label: 'Identity' },
                  { id: 'network', label: 'Network' },
                  { id: 'appearance', label: 'Appearance' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setSettingsTab(tab.id as any)}
                    className={`pb-2.5 px-2 font-medium transition-colors cursor-pointer border-b-2 -mb-px ${
                      settingsTab === tab.id
                        ? isLight
                          ? 'border-indigo-600 text-indigo-600 font-semibold'
                          : 'border-indigo-500 text-indigo-400 font-semibold'
                        : isLight
                        ? 'border-transparent text-slate-500 hover:text-slate-900'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* SUB-SCREEN: Dedicated Adapters & Manual IP Override */}
              {settingsSubView === 'adapters' ? (
                <div className="space-y-5 animate-in fade-in-50 duration-150">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                        Network Interface Management
                      </h4>
                      <p className={`text-[11px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Bind Lymora LAN to a specific Wi-Fi adapter or assign a manual IP.
                      </p>
                    </div>
                  </div>

                  {/* Detected Adapters on This PC */}
                  <div className="space-y-2">
                    <label className={`text-[11px] font-semibold uppercase tracking-wider block ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                      Detected System Adapters
                    </label>
                    {detectedAdapters.length === 0 ? (
                      <div className={`p-4 text-center rounded-xl text-xs font-sans ${isLight ? 'bg-slate-50 border border-slate-200 text-slate-600' : 'bg-[#0D101A] border border-[#1E253A] text-slate-400'}`}>
                        No physical adapters detected yet. Click refresh below to scan system routing.
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {detectedAdapters.map((ad, idx) => {
                          const isCurrent = myProfile.ipAddress === ad.ip;
                          return (
                            <div
                              key={idx}
                              className={`flex items-center justify-between p-2.5 rounded-xl border text-xs ${
                                isCurrent
                                  ? 'border-indigo-500/50 bg-indigo-500/10 text-indigo-500 font-medium'
                                  : isLight
                                  ? 'border-slate-200 bg-white text-slate-700'
                                  : 'border-[#1E253A] bg-[#111422] text-slate-300'
                              }`}
                            >
                              <div className="min-w-0 flex-1 pr-2">
                                <div className="font-semibold truncate text-[11px] flex items-center gap-1.5">
                                  <span className="truncate">{ad.name}</span>
                                  {ad.hasGateway && (
                                    <span className="text-[9px] px-1 py-0.2 bg-emerald-500/20 text-emerald-500 dark:text-emerald-400 rounded shrink-0">
                                      Gateway
                                    </span>
                                  )}
                                </div>
                                <div className={`font-mono text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>{ad.ip}</div>
                              </div>
                              <button
                                type="button"
                                onClick={() => applyManualIp(ad.ip)}
                                className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer shrink-0 transition-colors ${
                                  isCurrent
                                    ? 'bg-indigo-600 text-white'
                                    : isLight
                                    ? 'border border-indigo-200 text-indigo-600 hover:bg-indigo-50'
                                    : 'border border-indigo-500/30 text-indigo-400 hover:bg-indigo-500/10'
                                }`}
                              >
                                {isCurrent ? 'Active' : 'Use This IP'}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Manual IP Override Box */}
                  <div className={`space-y-2 pt-3 border-t ${isLight ? 'border-slate-200' : 'border-[#1E253A]'}`}>
                    <div className="flex items-center justify-between">
                      <label className={`text-[11px] font-semibold uppercase tracking-wider block ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                        Custom IP Address Override
                      </label>
                      {isManualOverride && (
                        <span className="text-[9px] font-mono text-amber-500 dark:text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded">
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
                            ? 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:ring-2 focus:ring-indigo-500/20'
                            : 'bg-[#111422] border-[#1E253A] text-slate-100 placeholder:text-slate-500 focus:ring-2 focus:ring-indigo-500/30'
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
                            ? 'border-slate-200 hover:bg-slate-100 text-slate-700 bg-white'
                            : 'border-[#1E253A] hover:bg-[#161B2B] text-slate-400 bg-[#111422]'
                        }`}
                      >
                        Auto
                      </button>
                    </div>
                    <p className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      If automatic detection binds to an inactive virtual adapter, enter your router IP above or select Auto.
                    </p>
                  </div>
                </div>
              ) : (
                /* MAIN SCREEN: Sections filtered by settingsTab */
                <>
                  {/* Station Display Name (General) */}
                  {(settingsTab === 'all' || settingsTab === 'general') && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className={`text-xs font-semibold uppercase tracking-wider ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                          Device Display Name
                        </label>
                        <span className={`text-[10px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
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
                            ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20'
                            : 'bg-[#0D101A] border-[#1E253A] text-slate-100 placeholder:text-slate-500 focus:bg-[#131726] focus:ring-2 focus:ring-indigo-500/30'
                        }`}
                      />
                      <p className={`text-[10px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        Defaults to your system identity source ({CONFIG.defaultDisplayNameSource === 'hostname' ? myProfile.hostname || 'DESKTOP-LAN' : 'custom'}).
                      </p>
                    </div>
                  )}

                  {/* Local Network Info Card (Network) */}
                  {(settingsTab === 'all' || settingsTab === 'network') && (
                    <div className={`p-4 rounded-xl border space-y-2.5 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#0D101A] border-[#1E253A]'}`}>
                      <div className="flex items-center justify-between text-xs">
                        <span className={`font-sans ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Active LAN IP</span>
                        {myProfile.ipAddress && myProfile.ipAddress !== '127.0.0.1' ? (
                          <span className="font-mono font-medium text-emerald-500 dark:text-emerald-400">{myProfile.ipAddress}</span>
                        ) : isRefreshingNetwork ? (
                          <span className="font-mono text-amber-500 dark:text-amber-400 text-xs flex items-center gap-1.5">
                            <RefreshCw className="w-3 h-3 animate-spin" />
                            <span>Detecting LAN IP...</span>
                          </span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-amber-500 dark:text-amber-400 text-xs flex items-center gap-1">
                              <AlertCircle className="w-3 h-3" />
                              <span>No LAN IP detected</span>
                            </span>
                            <button
                              type="button"
                              onClick={handleRefreshNetwork}
                              className="text-[10px] text-indigo-600 dark:text-indigo-400 hover:underline font-sans cursor-pointer"
                            >
                              Retry
                            </button>
                          </div>
                        )}
                      </div>

                      {(!myProfile.ipAddress || myProfile.ipAddress === '127.0.0.1') && !isRefreshingNetwork && (
                        <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-600 dark:text-amber-300 space-y-1 font-sans">
                          <p className="font-medium">No local Wi-Fi or Ethernet connection detected.</p>
                          <p className="opacity-90">
                            Ensure your computer is connected to a local router or hotspot, or configure an adapter below.
                          </p>
                        </div>
                      )}

                      <div className="flex items-center justify-between text-xs">
                        <span className={`font-sans ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>TCP Socket Port</span>
                        <span className={`font-mono font-medium ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                          {myProfile.tcpPort || CONFIG.tcpMessagePort}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className={`font-sans ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>UDP Discovery Port</span>
                        <span className={`font-mono font-medium ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                          {CONFIG.udpDiscoveryPort}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className={`font-sans ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Host Identification</span>
                        <span className={`font-mono font-medium ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                          {myProfile.hostname || 'DESKTOP-LAN'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-xs">
                        <span className={`font-sans ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Domain</span>
                        <span className="font-mono font-medium text-indigo-500">local.lan</span>
                      </div>

                      <div className={`pt-2.5 border-t flex flex-col gap-2 ${isLight ? 'border-slate-200' : 'border-[#1E253A]'}`}>
                        <div className="flex items-center justify-between">
                          <span className={`text-[11px] font-sans ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                            {detectedAdapters.length} Physical Adapter{detectedAdapters.length === 1 ? '' : 's'} Available
                          </span>
                          <button
                            type="button"
                            onClick={() => setSettingsSubView('adapters')}
                            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer flex items-center gap-1"
                          >
                            <span>Manage Adapters &amp; Override</span>
                            <span>→</span>
                          </button>
                        </div>

                        <button
                          onClick={handleRefreshNetwork}
                          disabled={isRefreshingNetwork}
                          className={`w-full py-2 px-3 rounded-xl border text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 ${
                            isLight
                              ? 'border-indigo-200 bg-indigo-50/60 hover:bg-indigo-50 text-indigo-600'
                              : 'border-indigo-500/40 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400'
                          }`}
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingNetwork ? 'animate-spin' : ''}`} />
                          <span>{isRefreshingNetwork ? 'Re-scanning Network Routing...' : 'Refresh Network Info'}</span>
                        </button>
                        {networkRefreshToast && (
                          <div className="mt-1 text-center text-[11px] font-mono text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 py-1 px-3 rounded-lg border border-emerald-500/20">
                            ✓ {networkRefreshToast}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Theme Mode (Appearance) */}
                  {(settingsTab === 'all' || settingsTab === 'appearance') && (
                    <div className="space-y-2">
                      <label className={`text-xs font-semibold uppercase tracking-wider block ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                        Interface Appearance
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          onClick={() => setThemeMode('dark')}
                          className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                            themeMode === 'dark'
                              ? 'border-indigo-500 bg-indigo-950/30 text-white shadow-xs'
                              : isLight
                              ? 'border-slate-200 text-slate-700 bg-white hover:bg-slate-50'
                              : 'border-[#1E253A] text-slate-400 bg-[#0D101A] hover:bg-[#131726]'
                          }`}
                        >
                          <Moon className="w-4 h-4" /> Dark Mode
                        </button>
                        <button
                          onClick={() => setThemeMode('light')}
                          className={`flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-semibold cursor-pointer transition-all ${
                            themeMode === 'light'
                              ? 'border-indigo-500 bg-indigo-50 text-indigo-900 font-bold shadow-xs'
                              : isLight
                              ? 'border-slate-200 text-slate-700 bg-white hover:bg-slate-50'
                              : 'border-[#1E253A] text-slate-400 bg-[#0D101A] hover:bg-[#131726]'
                          }`}
                        >
                          <Sun className="w-4 h-4" /> Light Mode
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Modal Navigation Footer */}
            <div className={`p-4 border-t flex items-center justify-between ${isLight ? 'border-slate-200 bg-slate-50' : 'border-[#1E253A] bg-[#0E111C]'}`}>
              {settingsSubView !== 'main' ? (
                <button
                  type="button"
                  onClick={() => setSettingsSubView('main')}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${
                    isLight ? 'border-slate-300 hover:bg-slate-100 text-slate-700 bg-white' : 'border-[#1E253A] hover:bg-[#161B2B] text-slate-300 bg-[#111422]'
                  }`}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Settings</span>
                </button>
              ) : (
                <span className={`text-[11px] font-sans ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Changes take effect immediately
                </span>
              )}
              <button
                onClick={() => {
                  setIsSettingsOpen(false);
                  setSettingsSubView('main');
                }}
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs transition-colors cursor-pointer shadow-xs"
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
                <h3 className={`text-sm font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
                  Add Device by IP
                </h3>
                <p className={`text-xs mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Directly connect to another device running {CONFIG.appName}.
                </p>
              </div>
              <button
                onClick={() => setIsAddPeerOpen(false)}
                aria-label="Close (Esc)"
                title="Close (Esc)"
                className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                  isLight ? 'text-slate-400 hover:text-slate-900 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-white/10'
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
                  className={`w-full px-3.5 py-2 border rounded-xl text-xs font-mono transition-colors focus:outline-none ${
                    isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20'
                      : 'bg-[#0D101A] border-[#1E253A] text-slate-100 placeholder:text-slate-500 focus:bg-[#131726] focus:ring-2 focus:ring-indigo-500/30'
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
                    className={`w-full px-3.5 py-2 border rounded-xl text-xs font-mono transition-colors focus:outline-none ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20'
                        : 'bg-[#0D101A] border-[#1E253A] text-slate-100 placeholder:text-slate-500 focus:bg-[#131726] focus:ring-2 focus:ring-indigo-500/30'
                    }`}
                  />
                </div>
                <div className="space-y-1">
                  <label className={`text-xs font-sans font-medium ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>
                    Device Name (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Office Laptop"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    className={`w-full px-3.5 py-2 border rounded-xl text-xs font-sans transition-colors focus:outline-none ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20'
                        : 'bg-[#0D101A] border-[#1E253A] text-slate-100 placeholder:text-slate-500 focus:bg-[#131726] focus:ring-2 focus:ring-indigo-500/30'
                    }`}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-3">
                <button
                  type="button"
                  onClick={() => setIsAddPeerOpen(false)}
                  className={`px-3.5 py-2 rounded-xl border text-xs cursor-pointer ${
                    isLight ? 'border-slate-300 hover:bg-slate-100 text-slate-700 bg-white' : 'border-[#1E253A] hover:bg-[#161B2B] text-slate-300 bg-transparent'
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
