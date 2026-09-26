'use client';

import React, { useState } from 'react';
import { Peer, MessagePayload } from '../types/messenger';
import { Search, UserPlus, RefreshCw, Wifi, Circle } from 'lucide-react';

interface SidebarProps {
  peers: Peer[];
  selectedPeer: Peer | null;
  onSelectPeer: (peer: Peer) => void;
  myProfile: Peer | null;
  onOpenAddPeerModal: () => void;
  onRescan: () => void;
  isRescanning: boolean;
  lastMessagesByPeer: Record<string, MessagePayload>;
}

export default function Sidebar({
  peers,
  selectedPeer,
  onSelectPeer,
  myProfile,
  onOpenAddPeerModal,
  onRescan,
  isRescanning,
  lastMessagesByPeer,
}: SidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredPeers = peers.filter((p) => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return true;
    return (
      p.displayName.toLowerCase().includes(q) ||
      p.ipAddress.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q)
    );
  });

  const getInitials = (name: string) => {
    if (!name) return '??';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  const formatTime = (epochMs: number) => {
    if (!epochMs) return '';
    const date = new Date(epochMs);
    const now = new Date();
    if (date.toDateString() === now.toDateString()) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  return (
    <aside className="w-80 h-full border-r border-[#2A2A2A] bg-[#141414] flex flex-col select-none shrink-0">
      {/* User Header */}
      <div className="p-3.5 border-b border-[#2A2A2A] flex items-center justify-between bg-[#141414]">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="relative shrink-0">
            <div className="w-9 h-9 rounded-full bg-[#F5F5F5] text-[#0A0A0A] font-bold text-xs flex items-center justify-center">
              {getInitials(myProfile?.displayName || 'Me')}
            </div>
            <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#22C55E] ring-2 ring-[#141414]" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#F5F5F5] truncate">
              {myProfile?.displayName || 'Local User'}
            </div>
            <div className="text-[10px] text-[#A3A3A3] truncate flex items-center gap-1 font-mono">
              <span>{myProfile?.ipAddress || '127.0.0.1'}:{myProfile?.tcpPort || 8889}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={onRescan}
            disabled={isRescanning}
            title="Rescan LAN (UDP Broadcast)"
            className="p-1.5 rounded-md text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#1F1F1F] transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRescanning ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={onOpenAddPeerModal}
            title="Connect via Peer IP"
            className="p-1.5 rounded-md text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#1F1F1F] transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Search Input */}
      <div className="p-3 border-b border-[#2A2A2A]">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-[#737373] absolute left-3 pointer-events-none" />
          <input
            type="text"
            placeholder="Search by name or IP..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 bg-[#0A0A0A] border border-[#2A2A2A] rounded-md text-xs text-[#F5F5F5] placeholder-[#737373] focus:outline-none focus:border-[#F5F5F5] transition-colors"
          />
        </div>
      </div>

      {/* Peer List Header */}
      <div className="px-3.5 py-2 flex items-center justify-between text-[11px] font-medium text-[#737373] uppercase tracking-wider">
        <span>Peers ({filteredPeers.length})</span>
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-[#22C55E]" />
          <span>{filteredPeers.filter(p => p.status === 'ONLINE').length} online</span>
        </span>
      </div>

      {/* Peer List */}
      <div className="flex-1 overflow-y-auto divide-y divide-[#1F1F1F]/40">
        {filteredPeers.length === 0 ? (
          <div className="p-6 text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-[#1F1F1F] border border-[#2A2A2A] mx-auto flex items-center justify-center text-[#737373]">
              <Wifi className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#F5F5F5]">No peers detected</p>
              <p className="text-[11px] text-[#737373] leading-relaxed">
                Connect other devices to this Wi-Fi, or connect directly by typing an IP.
              </p>
            </div>
            <button
              onClick={onOpenAddPeerModal}
              className="px-3 py-1.5 rounded-md border border-[#2A2A2A] bg-[#0A0A0A] hover:bg-[#1F1F1F] text-xs font-medium text-[#F5F5F5] transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Connect by IP</span>
            </button>
          </div>
        ) : (
          filteredPeers.map((peer) => {
            const isSelected = selectedPeer?.id === peer.id;
            const isOnline = peer.status === 'ONLINE';
            const lastMsg = lastMessagesByPeer[peer.id];

            return (
              <div
                key={peer.id}
                onClick={() => onSelectPeer(peer)}
                className={`px-3.5 py-3 flex items-center gap-3 cursor-pointer transition-colors relative ${
                  isSelected
                    ? 'bg-[#1F1F1F] border-l-2 border-[#F5F5F5]'
                    : 'hover:bg-[#1A1A1A]'
                }`}
              >
                {/* Avatar with Status Dot */}
                <div className="relative shrink-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs ${
                      isSelected
                        ? 'bg-[#F5F5F5] text-[#0A0A0A]'
                        : 'bg-[#1F1F1F] border border-[#2A2A2A] text-[#F5F5F5]'
                    }`}
                  >
                    {getInitials(peer.displayName)}
                  </div>
                  <span
                    className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-[#141414] ${
                      isOnline ? 'bg-[#22C55E]' : 'bg-[#737373]'
                    }`}
                  />
                </div>

                {/* Info & Last message snippet */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-[#F5F5F5] truncate">
                      {peer.displayName}
                    </span>
                    {lastMsg && (
                      <span className="text-[10px] text-[#737373] shrink-0 font-mono">
                        {formatTime(lastMsg.timestamp)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-1 mt-0.5">
                    <span className="text-[11px] text-[#A3A3A3] truncate">
                      {lastMsg
                        ? `${lastMsg.outgoing ? 'You: ' : ''}${lastMsg.body}`
                        : `${peer.ipAddress}:${peer.tcpPort}`}
                    </span>
                    <span
                      className={`text-[9px] uppercase px-1 py-0.2 rounded font-mono shrink-0 ${
                        isOnline
                          ? 'text-[#22C55E] bg-[#22C55E]/10'
                          : 'text-[#737373] bg-[#2A2A2A]/50'
                      }`}
                    >
                      {peer.status}
                    </span>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Sidebar Footer */}
      <div className="p-3 border-t border-[#2A2A2A] bg-[#0A0A0A] flex items-center justify-between text-[11px] text-[#737373]">
        <span className="flex items-center gap-1.5">
          <Circle className="w-2 h-2 fill-[#22C55E] text-[#22C55E]" />
          <span>Local Engine Active</span>
        </span>
        <button
          onClick={onOpenAddPeerModal}
          className="text-[#A3A3A3] hover:text-[#F5F5F5] transition-colors cursor-pointer font-medium"
        >
          + Manual IP
        </button>
      </div>
    </aside>
  );
}
