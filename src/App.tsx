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
  Layers,
  Server,
  Zap,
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
  const [viewMode, setViewMode] = useState<'chat' | 'architecture'>('chat');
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
  const [searchQuery, setSearchQuery] = useState('');
  const [messages, setMessages] = useState<Record<string, Message[]>>({
    '192.168.1.42:8889': [
      {
        id: '1',
        from: 'MacBook-Pro-Alice',
        to: 'me',
        body: 'Hey! Connected over LAN.',
        timestamp: Date.now() - 1000 * 60 * 5,
        outgoing: false,
      },
      {
        id: '2',
        from: 'me',
        to: '192.168.1.42:8889',
        body: 'Awesome, direct TCP socket delivery verified.',
        timestamp: Date.now() - 1000 * 60 * 3,
        outgoing: true,
      },
    ],
  });
  const [inputText, setInputText] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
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

    setPeers((prev) => {
      const exists = prev.some((p) => p.id === peerId);
      if (exists) return prev;
      return [newPeer, ...prev];
    });

    setSelectedPeerId(peerId);
    setManualIp('');
    setManualName('');
    setIsModalOpen(false);
  };

  return (
    <div className="flex flex-col h-screen w-screen bg-[#0A0A0A] text-[#F5F5F5] font-sans selection:bg-[#F5F5F5] selection:text-[#0A0A0A]">
      {/* Top Banner */}
      <header className="h-12 border-b border-[#2A2A2A] px-5 flex items-center justify-between bg-[#141414] shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded bg-[#F5F5F5] text-[#0A0A0A] font-bold text-xs flex items-center justify-center">
            LM
          </div>
          <span className="font-semibold text-xs tracking-tight">LAN Messenger</span>
          <span className="text-[10px] px-2 py-0.5 rounded border border-[#2A2A2A] bg-[#1F1F1F] text-[#22C55E] font-mono">
            Phase 2: Core Chat UI
          </span>
        </div>

        <div className="flex items-center gap-1 bg-[#1F1F1F] p-0.5 rounded-md border border-[#2A2A2A] text-xs">
          <button
            onClick={() => setViewMode('chat')}
            className={`px-3 py-1 rounded text-xs transition-colors cursor-pointer ${
              viewMode === 'chat'
                ? 'bg-[#F5F5F5] text-[#0A0A0A] font-semibold'
                : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
            }`}
          >
            Chat Interface
          </button>
          <button
            onClick={() => setViewMode('architecture')}
            className={`px-3 py-1 rounded text-xs transition-colors cursor-pointer ${
              viewMode === 'architecture'
                ? 'bg-[#F5F5F5] text-[#0A0A0A] font-semibold'
                : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
            }`}
          >
            Architecture &amp; Endpoints
          </button>
        </div>
      </header>

      {/* Main View Area */}
      {viewMode === 'chat' ? (
        <div className="flex flex-1 overflow-hidden">
          {/* Sidebar */}
          <aside className="w-80 h-full border-r border-[#2A2A2A] bg-[#141414] flex flex-col shrink-0 select-none">
            {/* User Profile Bar */}
            <div className="p-3.5 border-b border-[#2A2A2A] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="relative">
                  <div className="w-9 h-9 rounded-full bg-[#F5F5F5] text-[#0A0A0A] font-bold text-xs flex items-center justify-center">
                    ME
                  </div>
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#22C55E] ring-2 ring-[#141414]" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-[#F5F5F5]">Local Station</div>
                  <div className="text-[10px] text-[#A3A3A3] font-mono">192.168.1.15:8889</div>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => setIsModalOpen(true)}
                  title="Connect via Peer IP"
                  className="p-1.5 rounded-md text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#1F1F1F] transition-colors cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Search */}
            <div className="p-3 border-b border-[#2A2A2A]">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Filter peers..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 bg-[#0A0A0A] border border-[#2A2A2A] rounded-md text-xs text-[#F5F5F5] placeholder-[#737373] focus:outline-none focus:border-[#F5F5F5]"
                />
              </div>
            </div>

            {/* Peer List */}
            <div className="flex-1 overflow-y-auto divide-y divide-[#1F1F1F]/40">
              {filteredPeers.map((peer) => {
                const isSelected = selectedPeerId === peer.id;
                const peerMsgs = messages[peer.id] || [];
                const lastMsg = peerMsgs[peerMsgs.length - 1];

                return (
                  <div
                    key={peer.id}
                    onClick={() => setSelectedPeerId(peer.id)}
                    className={`px-3.5 py-3 flex items-center gap-3 cursor-pointer transition-colors relative ${
                      isSelected
                        ? 'bg-[#1F1F1F] border-l-2 border-[#F5F5F5]'
                        : 'hover:bg-[#1A1A1A]'
                    }`}
                  >
                    <div className="relative shrink-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs ${
                          isSelected
                            ? 'bg-[#F5F5F5] text-[#0A0A0A]'
                            : 'bg-[#1F1F1F] border border-[#2A2A2A] text-[#F5F5F5]'
                        }`}
                      >
                        {peer.displayName.substring(0, 2).toUpperCase()}
                      </div>
                      <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#22C55E] ring-2 ring-[#141414]" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#F5F5F5] truncate">
                          {peer.displayName}
                        </span>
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

            {/* Sidebar Footer */}
            <div className="p-3 border-t border-[#2A2A2A] bg-[#0A0A0A] flex items-center justify-between text-[11px] text-[#737373]">
              <span className="flex items-center gap-1.5">
                <Circle className="w-2 h-2 fill-[#22C55E] text-[#22C55E]" />
                <span>Local Engine Ready</span>
              </span>
              <button
                onClick={() => setIsModalOpen(true)}
                className="text-[#A3A3A3] hover:text-[#F5F5F5] cursor-pointer font-medium"
              >
                + Add by IP
              </button>
            </div>
          </aside>

          {/* Chat Pane */}
          {selectedPeer ? (
            <section className="flex-1 h-full bg-[#0A0A0A] flex flex-col overflow-hidden">
              {/* Header */}
              <header className="h-14 border-b border-[#2A2A2A] px-5 flex items-center justify-between bg-[#141414] shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-[#1F1F1F] border border-[#2A2A2A] text-[#F5F5F5] font-bold text-xs flex items-center justify-center">
                    {selectedPeer.displayName.substring(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-[#F5F5F5]">
                      {selectedPeer.displayName}
                    </div>
                    <div className="text-[11px] text-[#A3A3A3] font-mono">
                      {selectedPeer.ipAddress}:{selectedPeer.tcpPort} · TCP Socket
                    </div>
                  </div>
                </div>

                <div className="px-2.5 py-1 rounded bg-[#0A0A0A] border border-[#2A2A2A] text-[11px] text-[#A3A3A3] font-mono flex items-center gap-1.5">
                  <Wifi className="w-3 h-3 text-[#22C55E]" />
                  <span>Online</span>
                </div>
              </header>

              {/* Message Stream */}
              <div className="flex-1 overflow-y-auto p-5 space-y-3">
                {(messages[selectedPeer.id] || []).map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.outgoing ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[70%] rounded-2xl px-4 py-2.5 text-xs shadow-sm break-words ${
                        msg.outgoing
                          ? 'bg-[#262626] text-[#F5F5F5] rounded-br-xs border border-[#3A3A3A]'
                          : 'bg-[#141414] text-[#F5F5F5] rounded-bl-xs border border-[#2A2A2A]'
                      }`}
                    >
                      <p className="whitespace-pre-wrap leading-relaxed">{msg.body}</p>
                      <div className="flex items-center justify-end gap-1 mt-1 text-[9px] text-[#737373] font-mono">
                        <span>{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        {msg.outgoing && <Check className="w-3 h-3 text-[#22C55E]" />}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Input Bar */}
              <footer className="p-4 border-t border-[#2A2A2A] bg-[#141414] shrink-0">
                <form onSubmit={handleSendMessage} className="flex items-end gap-2 max-w-4xl mx-auto">
                  <button
                    type="button"
                    title="File transfer (Coming in Phase 3)"
                    className="p-2 rounded-lg text-[#737373] hover:text-[#F5F5F5] hover:bg-[#1F1F1F] transition-colors cursor-pointer"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <div className="flex-1 bg-[#0A0A0A] border border-[#2A2A2A] focus-within:border-[#F5F5F5] rounded-xl px-3 py-2">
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
                      className="w-full bg-transparent text-xs text-[#F5F5F5] placeholder-[#737373] resize-none focus:outline-none max-h-32"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={!inputText.trim()}
                    className="p-2.5 rounded-xl bg-[#F5F5F5] text-[#0A0A0A] hover:bg-white transition-colors cursor-pointer disabled:opacity-30"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </footer>
            </section>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#737373]">
              <MessageSquare className="w-10 h-10 mb-2 opacity-40" />
              <p className="text-sm font-medium text-[#F5F5F5]">Select a peer to chat</p>
            </div>
          )}
        </div>
      ) : (
        /* Architecture View */
        <div className="flex-1 p-8 overflow-y-auto max-w-5xl mx-auto w-full space-y-6">
          <div className="p-6 rounded-lg border border-[#2A2A2A] bg-[#141414] space-y-3">
            <span className="text-xs uppercase tracking-wider text-[#A3A3A3] font-mono">
              Phase 2 Implementation
            </span>
            <h2 className="text-xl font-bold tracking-tight text-[#F5F5F5]">
              Core Chat UI &amp; Manual IP Connection Fallback
            </h2>
            <p className="text-xs text-[#A3A3A3] leading-relaxed">
              Full desktop single-window chat interface deployed in <code className="text-[#F5F5F5]">/frontend</code>.
              Features auto-discovery list, search filter, active presence indicators, message stream with timestamps,
              and a dedicated manual peer IP connection modal to test and debug direct TCP socket messaging.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded border border-[#2A2A2A] bg-[#141414] space-y-1">
              <strong className="text-[#F5F5F5] block">Manual Peer Addition API</strong>
              <div className="p-2 rounded bg-[#0A0A0A] font-mono text-[11px] text-[#22C55E]">
                POST /api/peers/manual
              </div>
              <p className="text-[#A3A3A3] text-[11px]">
                Accepts <code className="text-[#F5F5F5]">{`{"ipAddress":"192.168.1.75","tcpPort":8889}`}</code> and registers peer in repository.
              </p>
            </div>

            <div className="p-4 rounded border border-[#2A2A2A] bg-[#141414] space-y-1">
              <strong className="text-[#F5F5F5] block">Direct Messaging API</strong>
              <div className="p-2 rounded bg-[#0A0A0A] font-mono text-[11px] text-[#22C55E]">
                POST /api/messages
              </div>
              <p className="text-[#A3A3A3] text-[11px]">
                Accepts <code className="text-[#F5F5F5]">{`{"targetPeerId":"...","body":"..."}`}</code> and dispatches over TCP socket.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Manual Peer Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-[#141414] border border-[#2A2A2A] rounded-xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#2A2A2A]">
              <div className="flex items-center gap-2">
                <Wifi className="w-4 h-4 text-[#F5F5F5]" />
                <h3 className="text-sm font-semibold text-[#F5F5F5]">Connect to Peer via IP</h3>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded text-[#A3A3A3] hover:text-[#F5F5F5] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddManualPeer} className="p-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#A3A3A3]">Peer IP Address *</label>
                <input
                  type="text"
                  placeholder="e.g. 192.168.1.75 or 127.0.0.1"
                  value={manualIp}
                  onChange={(e) => setManualIp(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2A2A2A] rounded-lg text-xs text-[#F5F5F5] placeholder-[#737373] focus:outline-none focus:border-[#F5F5F5]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#A3A3A3]">TCP Port</label>
                  <input
                    type="number"
                    value={manualPort}
                    onChange={(e) => setManualPort(e.target.value)}
                    className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2A2A2A] rounded-lg text-xs text-[#F5F5F5]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#A3A3A3]">Display Name</label>
                  <input
                    type="text"
                    placeholder="Alice"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2A2A2A] rounded-lg text-xs text-[#F5F5F5]"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2A2A2A]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg border border-[#2A2A2A] text-xs text-[#A3A3A3] hover:text-[#F5F5F5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-[#F5F5F5] text-[#0A0A0A] font-semibold text-xs hover:bg-white flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Peer &amp; Chat</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
