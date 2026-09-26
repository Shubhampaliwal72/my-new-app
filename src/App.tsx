/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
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
  Plus,
  Circle,
  Clock,
  Settings,
  Sun,
  Moon,
  Laptop,
  CheckCircle2,
  Palette,
  User,
  Radio,
  ArrowRight,
} from 'lucide-react';

interface Peer {
  id: string;
  displayName: string;
  ipAddress: string;
  tcpPort: number;
  status: 'ONLINE' | 'AWAY' | 'OFFLINE';
  lastSeenEpochMs: number;
}

interface Message {
  id: string;
  from: string;
  to: string;
  body: string;
  timestamp: number;
  outgoing: boolean;
}

export default function App() {
  const [themeMode, setThemeMode] = useState<'dark' | 'light'>('dark');
  const [accentColor, setAccentColor] = useState<string>('#F5F5F5');
  const [isOnboarded, setIsOnboarded] = useState<boolean>(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAddPeerOpen, setIsAddPeerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [myDisplayName, setMyDisplayName] = useState('Local Station');

  const [peers, setPeers] = useState<Peer[]>([
    {
      id: '192.168.1.42:8889',
      displayName: 'MacBook-Pro-Alice',
      ipAddress: '192.168.1.42',
      tcpPort: 8889,
      status: 'ONLINE',
      lastSeenEpochMs: Date.now() - 1200,
    },
    {
      id: '192.168.1.78:8889',
      displayName: 'Workstation-Bob',
      ipAddress: '192.168.1.78',
      tcpPort: 8889,
      status: 'ONLINE',
      lastSeenEpochMs: Date.now() - 2500,
    },
  ]);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>('192.168.1.42:8889');

  const [messages, setMessages] = useState<Record<string, Message[]>>({
    '192.168.1.42:8889': [
      {
        id: '1',
        from: 'MacBook-Pro-Alice',
        to: 'me',
        body: 'Hey! Connected over LAN.',
        timestamp: Date.now() - 1000 * 60 * 60 * 25, // Yesterday
        outgoing: false,
      },
      {
        id: '2',
        from: 'me',
        to: '192.168.1.42:8889',
        body: 'Awesome, direct TCP socket delivery verified.',
        timestamp: Date.now() - 1000 * 60 * 60 * 24, // Yesterday
        outgoing: true,
      },
      {
        id: '3',
        from: 'MacBook-Pro-Alice',
        to: 'me',
        body: 'Testing grouped messages! Notice the day divider above.',
        timestamp: Date.now() - 1000 * 60 * 5, // Today
        outgoing: false,
      },
      {
        id: '4',
        from: 'MacBook-Pro-Alice',
        to: 'me',
        body: 'Second consecutive message in cluster without repeating avatar.',
        timestamp: Date.now() - 1000 * 60 * 4, // Today
        outgoing: false,
      },
    ],
  });

  const [inputText, setInputText] = useState('');
  const [manualIp, setManualIp] = useState('');
  const [manualPort, setManualPort] = useState('8889');
  const [manualName, setManualName] = useState('');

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
      displayName: manualName.trim() || `Peer-${cleanIp}`,
      ipAddress: cleanIp,
      tcpPort: port,
      status: 'ONLINE',
      lastSeenEpochMs: Date.now(),
    };

    setPeers((prev) => [newPeer, ...prev.filter((p) => p.id !== peerId)]);
    setSelectedPeerId(peerId);
    setManualIp('');
    setManualName('');
    setIsAddPeerOpen(false);
  };

  const isLight = themeMode === 'light';
  const effectiveAccent = accentColor === '#F5F5F5' && isLight ? '#18181B' : accentColor;
  const isAccentLight = ['#F5F5F5', '#F59E0B'].includes(effectiveAccent);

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
      className={`flex flex-col h-screen w-screen font-sans selection:bg-[#F5F5F5] selection:text-[#0A0A0A] ${
        isLight ? 'bg-[#FAFAFA] text-[#111111]' : 'bg-[#0A0A0A] text-[#F5F5F5]'
      }`}
    >
      {/* 1. DISTINCT TOP BAR */}
      <header
        className={`h-14 border-b px-5 flex items-center justify-between shrink-0 select-none z-20 ${
          isLight ? 'bg-[#FFFFFF] border-[#E5E5E5]' : 'bg-[#141414] border-[#2A2A2A]'
        }`}
      >
        {/* Left: Brand Logo & Title */}
        <div className="flex items-center gap-3 w-72 shrink-0">
          <div
            style={{
              backgroundColor: effectiveAccent,
              color: isAccentLight ? '#0A0A0A' : '#FFFFFF',
            }}
            className="w-8 h-8 rounded-lg font-bold text-xs flex items-center justify-center tracking-wider shadow-sm"
          >
            LM
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm tracking-tight">LAN Messenger</span>
              <span className="w-2 h-2 rounded-full bg-[#22C55E] animate-pulse" />
            </div>
            <div className="text-[10px] text-[#A3A3A3] font-mono flex items-center gap-1.5">
              <span>P2P Direct Sockets</span>
              <span>·</span>
              <span>{peers.length} Online</span>
            </div>
          </div>
        </div>

        {/* Center: Global Search Bar */}
        <div className="flex-1 max-w-md mx-4">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#A3A3A3] absolute left-3 pointer-events-none" />
            <input
              type="text"
              placeholder="Search peers by name or IP..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full pl-9 pr-3 py-1.5 border rounded-lg text-xs transition-colors focus:outline-none ${
                isLight
                  ? 'bg-[#F4F4F5] border-[#E4E4E7] text-[#18181B]'
                  : 'bg-[#0A0A0A] border-[#2A2A2A] text-[#F5F5F5]'
              }`}
            />
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setIsAddPeerOpen(true)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
              isLight ? 'border-[#E4E4E7] bg-[#FFFFFF]' : 'border-[#2A2A2A] bg-[#141414]'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Connect IP</span>
          </button>

          <button
            onClick={() => setIsSettingsOpen(true)}
            title="Settings & Appearance"
            className={`p-1.5 rounded-lg border cursor-pointer ${
              isLight ? 'border-[#E4E4E7] bg-[#FFFFFF]' : 'border-[#2A2A2A] bg-[#141414]'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* 2. MAIN SPLIT BODY */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside
          className={`w-80 h-full border-r flex flex-col shrink-0 select-none ${
            isLight ? 'bg-[#FFFFFF] border-[#E5E5E5]' : 'bg-[#141414] border-[#2A2A2A]'
          }`}
        >
          {/* Identity card */}
          <div className={`p-3.5 border-b flex items-center justify-between ${isLight ? 'border-[#E5E5E5]' : 'border-[#2A2A2A]'}`}>
            <div className="flex items-center gap-2.5">
              <div className="relative">
                <div
                  style={{
                    backgroundColor: effectiveAccent,
                    color: isAccentLight ? '#0A0A0A' : '#FFFFFF',
                  }}
                  className="w-9 h-9 rounded-full font-bold text-xs flex items-center justify-center shadow-xs"
                >
                  ME
                </div>
                <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#22C55E] ring-2 ring-transparent" />
              </div>
              <div>
                <div className="text-xs font-semibold">{myDisplayName}</div>
                <div className="text-[10px] text-[#A3A3A3] font-mono">192.168.1.15:8889</div>
              </div>
            </div>

            <button
              onClick={() => setIsSettingsOpen(true)}
              className="text-xs text-[#A3A3A3] hover:text-current cursor-pointer"
            >
              Edit
            </button>
          </div>

          {/* Subheader */}
          <div className="px-3.5 py-2 flex items-center justify-between text-[11px] font-semibold text-[#A3A3A3] uppercase tracking-wider">
            <span>LAN Contacts ({filteredPeers.length})</span>
            <span className="text-[10px] normal-case text-[#22C55E]">2 active</span>
          </div>

          {/* Peers List */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#2A2A2A]/20">
            {filteredPeers.map((peer) => {
              const isSelected = selectedPeerId === peer.id;
              const pMsgs = messages[peer.id] || [];
              const lastMsg = pMsgs[pMsgs.length - 1];

              return (
                <div
                  key={peer.id}
                  onClick={() => setSelectedPeerId(peer.id)}
                  className={`px-3.5 py-3 flex items-center gap-3 cursor-pointer transition-colors relative ${
                    isSelected
                      ? isLight
                        ? 'bg-[#F4F4F5] border-l-2 border-[#18181B]'
                        : 'bg-[#1F1F1F] border-l-2 border-[#F5F5F5]'
                      : 'hover:opacity-80'
                  }`}
                >
                  <div
                    style={
                      isSelected
                        ? {
                            backgroundColor: effectiveAccent,
                            color: isAccentLight ? '#0A0A0A' : '#FFFFFF',
                          }
                        : {}
                    }
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs shrink-0 ${
                      isSelected
                        ? ''
                        : isLight
                        ? 'bg-[#E4E4E7] text-[#18181B]'
                        : 'bg-[#1F1F1F] text-[#F5F5F5]'
                    }`}
                  >
                    {peer.displayName.substring(0, 2).toUpperCase()}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold truncate">{peer.displayName}</span>
                      <span className="text-[9px] uppercase px-1 py-0.2 rounded font-mono text-[#22C55E] bg-[#22C55E]/10">
                        {peer.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#A3A3A3] truncate mt-0.5">
                      {lastMsg ? lastMsg.body : `${peer.ipAddress}:${peer.tcpPort}`}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer */}
          <div className={`p-3 border-t flex items-center justify-between text-[11px] text-[#A3A3A3] ${isLight ? 'border-[#E5E5E5]' : 'border-[#2A2A2A]'}`}>
            <span className="flex items-center gap-1.5 font-medium">
              <Circle className="w-2 h-2 fill-[#22C55E] text-[#22C55E]" />
              <span>Local Engine Active</span>
            </span>
            <button
              onClick={() => setIsAddPeerOpen(true)}
              className="hover:underline cursor-pointer"
            >
              + Manual IP
            </button>
          </div>
        </aside>

        {/* Chat Area */}
        {selectedPeer ? (
          <section className="flex-1 h-full flex flex-col overflow-hidden">
            {/* Peer Header */}
            <header className={`h-14 border-b px-5 flex items-center justify-between shrink-0 ${isLight ? 'bg-[#FFFFFF] border-[#E5E5E5]' : 'bg-[#141414] border-[#2A2A2A]'}`}>
              <div className="flex items-center gap-3">
                <div
                  style={{
                    backgroundColor: effectiveAccent,
                    color: isAccentLight ? '#0A0A0A' : '#FFFFFF',
                  }}
                  className="w-8 h-8 rounded-full font-bold text-xs flex items-center justify-center shadow-xs"
                >
                  {selectedPeer.displayName.substring(0, 2).toUpperCase()}
                </div>
                <div>
                  <div className="text-xs font-semibold">{selectedPeer.displayName}</div>
                  <div className="text-[11px] text-[#A3A3A3] font-mono">
                    {selectedPeer.ipAddress}:{selectedPeer.tcpPort} · Direct TCP
                  </div>
                </div>
              </div>

              <div className="px-2.5 py-1 rounded border text-[11px] text-[#A3A3A3] font-mono flex items-center gap-1.5">
                <Wifi className="w-3 h-3 text-[#22C55E]" />
                <span>P2P Channel Active</span>
              </div>
            </header>

            {/* Stream with Day Dividers & Grouped Timestamps */}
            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {dayGroups.map((group, gIdx) => (
                <div key={gIdx} className="space-y-4">
                  {/* Day Divider Pill */}
                  <div className="flex items-center justify-center my-3 relative">
                    <div className={`absolute inset-0 flex items-center ${isLight ? 'border-[#E5E5E5]' : 'border-[#2A2A2A]'}`}>
                      <div className="w-full border-t border-inherit" />
                    </div>
                    <div className={`relative px-3 py-1 rounded-full border text-[10px] font-semibold text-[#A3A3A3] uppercase tracking-wider ${isLight ? 'bg-[#FFFFFF] border-[#E5E5E5]' : 'bg-[#141414] border-[#2A2A2A]'}`}>
                      {group.label}
                    </div>
                  </div>

                  {/* Messages */}
                  <div className="space-y-2">
                    {group.msgs.map((msg, mIdx) => {
                      const isNextSameSender =
                        mIdx < group.msgs.length - 1 && group.msgs[mIdx + 1].outgoing === msg.outgoing;

                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${msg.outgoing ? 'items-end' : 'items-start'}`}
                        >
                          {!msg.outgoing && (mIdx === 0 || group.msgs[mIdx - 1].outgoing !== msg.outgoing) && (
                            <span className="text-[10px] font-semibold text-[#A3A3A3] px-1 mb-1">
                              {msg.from}
                            </span>
                          )}

                          <div
                            className={`max-w-[70%] rounded-2xl px-4 py-2 text-xs shadow-sm break-words border ${
                              msg.outgoing
                                ? isLight
                                  ? 'bg-[#E4E4E7] text-[#18181B] border-[#D4D4D8] rounded-br-xs'
                                  : 'bg-[#262626] text-[#F5F5F5] border-[#3A3A3A] rounded-br-xs'
                                : isLight
                                ? 'bg-[#FFFFFF] text-[#18181B] border-[#E4E4E7] rounded-bl-xs'
                                : 'bg-[#141414] text-[#F5F5F5] border-[#2A2A2A] rounded-bl-xs'
                            }`}
                          >
                            <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>

                            {/* Grouped Timestamp */}
                            <div className="flex items-center justify-end gap-1 mt-1 text-[9px] text-[#A3A3A3] font-mono">
                              <span>
                                {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                              {msg.outgoing && <Check className="w-3 h-3 text-[#22C55E]" />}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Input Bar */}
            <footer className={`p-4 border-t ${isLight ? 'bg-[#FFFFFF] border-[#E5E5E5]' : 'bg-[#141414] border-[#2A2A2A]'}`}>
              <form onSubmit={handleSendMessage} className="flex items-end gap-2 max-w-4xl mx-auto">
                <button
                  type="button"
                  title="Attach file (Phase 3)"
                  className="p-2 rounded-lg text-[#A3A3A3] hover:text-current cursor-pointer"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <div className={`flex-1 border rounded-xl px-3 py-2 ${isLight ? 'bg-[#F4F4F5] border-[#E4E4E7]' : 'bg-[#0A0A0A] border-[#2A2A2A]'}`}>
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
                    className="w-full bg-transparent text-xs resize-none focus:outline-none max-h-32"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  style={{
                    backgroundColor: effectiveAccent,
                    color: isAccentLight ? '#0A0A0A' : '#FFFFFF',
                  }}
                  className="p-2.5 rounded-xl font-semibold cursor-pointer disabled:opacity-30 shadow-xs"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </footer>
          </section>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#A3A3A3]">
            <MessageSquare className="w-10 h-10 mb-2 opacity-40" />
            <p className="text-sm font-medium">Select a peer to chat</p>
          </div>
        )}
      </div>

      {/* 3. SETTINGS MODAL (Theme mode + Custom Accent Color with Live Preview) */}
      {isSettingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className={`border rounded-xl w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh] ${isLight ? 'bg-[#FFFFFF] border-[#E5E5E5]' : 'bg-[#141414] border-[#2A2A2A]'}`}>
            <div className={`flex items-center justify-between px-6 py-4 border-b ${isLight ? 'border-[#E5E5E5]' : 'border-[#2A2A2A]'}`}>
              <div className="flex items-center gap-2.5">
                <Palette className="w-4 h-4" />
                <h3 className="text-sm font-semibold">Preferences &amp; Theme</h3>
              </div>
              <button onClick={() => setIsSettingsOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Theme Mode */}
              <div className="space-y-2">
                <label className="text-xs font-semibold uppercase tracking-wider block">Theme Mode</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setThemeMode('dark')}
                    className={`flex items-center justify-center gap-2 p-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                      themeMode === 'dark' ? 'border-[#F5F5F5] bg-[#1F1F1F]' : 'border-[#2A2A2A]'
                    }`}
                  >
                    <Moon className="w-4 h-4" /> Dark Mode
                  </button>
                  <button
                    onClick={() => setThemeMode('light')}
                    className={`flex items-center justify-center gap-2 p-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                      themeMode === 'light' ? 'border-[#18181B] bg-[#E4E4E7]' : 'border-[#2A2A2A]'
                    }`}
                  >
                    <Sun className="w-4 h-4" /> Light Mode
                  </button>
                </div>
              </div>

              {/* Accent Color */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider block">Accent Color</label>
                  <span className="text-[11px] font-mono">{accentColor}</span>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  {['#F5F5F5', '#10B981', '#3B82F6', '#8B5CF6', '#F59E0B', '#EF4444'].map((hex) => (
                    <button
                      key={hex}
                      onClick={() => setAccentColor(hex)}
                      style={{ backgroundColor: hex }}
                      className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer ${
                        accentColor === hex ? 'ring-2 ring-offset-2 ring-current scale-105' : 'border border-[#2A2A2A]'
                      }`}
                    >
                      {accentColor === hex && <Check className="w-4 h-4 text-[#0A0A0A]" />}
                    </button>
                  ))}
                  <input
                    type="color"
                    value={accentColor}
                    onChange={(e) => setAccentColor(e.target.value)}
                    className="w-8 h-8 rounded-full border cursor-pointer bg-transparent"
                  />
                </div>

                {/* Live Preview tile */}
                <div className={`p-4 rounded-lg border mt-3 space-y-2 ${isLight ? 'bg-[#F4F4F5] border-[#E4E4E7]' : 'bg-[#0A0A0A] border-[#2A2A2A]'}`}>
                  <span className="text-[10px] uppercase font-semibold text-[#A3A3A3] block">Live Preview</span>
                  <div className="flex items-center gap-3">
                    <div
                      style={{
                        backgroundColor: effectiveAccent,
                        color: isAccentLight ? '#0A0A0A' : '#FFFFFF',
                      }}
                      className="w-8 h-8 rounded-full font-bold text-xs flex items-center justify-center"
                    >
                      JD
                    </div>
                    <span className="text-xs font-medium">Sample Interface Tile</span>
                    <button
                      style={{
                        backgroundColor: effectiveAccent,
                        color: isAccentLight ? '#0A0A0A' : '#FFFFFF',
                      }}
                      className="px-3 py-1 rounded text-xs font-semibold ml-auto"
                    >
                      Primary Action
                    </button>
                  </div>
                </div>
              </div>

              {/* Station Name */}
              <div className="space-y-2 pt-2 border-t border-[#2A2A2A]/40">
                <label className="text-xs font-semibold uppercase tracking-wider block">Station Name</label>
                <input
                  type="text"
                  value={myDisplayName}
                  onChange={(e) => setMyDisplayName(e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-xs ${isLight ? 'bg-[#FFFFFF] border-[#E4E4E7]' : 'bg-[#0A0A0A] border-[#2A2A2A]'}`}
                />
              </div>
            </div>

            <div className={`p-4 border-t flex justify-end ${isLight ? 'border-[#E5E5E5]' : 'border-[#2A2A2A]'}`}>
              <button
                onClick={() => setIsSettingsOpen(false)}
                className="px-4 py-1.5 rounded-lg bg-current text-current font-semibold text-xs cursor-pointer"
                style={{
                  backgroundColor: effectiveAccent,
                  color: isAccentLight ? '#0A0A0A' : '#FFFFFF',
                }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. MANUAL PEER MODAL */}
      {isAddPeerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className={`border rounded-xl w-full max-w-md overflow-hidden shadow-2xl p-5 space-y-4 ${isLight ? 'bg-[#FFFFFF] border-[#E5E5E5]' : 'bg-[#141414] border-[#2A2A2A]'}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Connect to Peer via IP</h3>
              <button onClick={() => setIsAddPeerOpen(false)} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddManualPeer} className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#A3A3A3]">Peer IP Address *</label>
                <input
                  type="text"
                  placeholder="192.168.1.75"
                  value={manualIp}
                  onChange={(e) => setManualIp(e.target.value)}
                  required
                  className={`w-full px-3 py-2 border rounded-lg text-xs ${isLight ? 'bg-[#F4F4F5] border-[#E4E4E7]' : 'bg-[#0A0A0A] border-[#2A2A2A]'}`}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#A3A3A3]">Port</label>
                  <input
                    type="number"
                    value={manualPort}
                    onChange={(e) => setManualPort(e.target.value)}
                    className={`w-full px-3 py-2 border rounded-lg text-xs ${isLight ? 'bg-[#F4F4F5] border-[#E4E4E7]' : 'bg-[#0A0A0A] border-[#2A2A2A]'}`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-[#A3A3A3]">Name</label>
                  <input
                    type="text"
                    placeholder="Alice"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    className={`w-full px-3 py-2 border rounded-lg text-xs ${isLight ? 'bg-[#F4F4F5] border-[#E4E4E7]' : 'bg-[#0A0A0A] border-[#2A2A2A]'}`}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddPeerOpen(false)}
                  className="px-3 py-1.5 rounded-lg border text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    backgroundColor: effectiveAccent,
                    color: isAccentLight ? '#0A0A0A' : '#FFFFFF',
                  }}
                  className="px-4 py-1.5 rounded-lg font-semibold text-xs cursor-pointer"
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
