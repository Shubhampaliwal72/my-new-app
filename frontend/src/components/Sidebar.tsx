'use client';

import React from 'react';
import { Peer, MessagePayload } from '../types/messenger';
import { UserPlus, Wifi, Circle } from 'lucide-react';

interface SidebarProps {
  peers: Peer[];
  selectedPeer: Peer | null;
  onSelectPeer: (peer: Peer) => void;
  myProfile: Peer | null;
  onOpenAddPeerModal: () => void;
  lastMessagesByPeer: Record<string, MessagePayload>;
  searchQuery: string;
}

export default function Sidebar({
  peers,
  selectedPeer,
  onSelectPeer,
  myProfile,
  onOpenAddPeerModal,
  lastMessagesByPeer,
  searchQuery,
}: SidebarProps) {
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
    <aside className="w-80 h-full border-r border-border bg-surface flex flex-col select-none shrink-0">
      {/* Station Profile Card */}
      <div className="p-3.5 border-b border-border flex items-center justify-between bg-surface">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="relative shrink-0">
            <div
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              className="w-9 h-9 rounded-full font-bold text-xs flex items-center justify-center shadow-xs"
            >
              {getInitials(myProfile?.displayName || 'Me')}
            </div>
            <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-success ring-2 ring-surface" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-fg truncate">
              {myProfile?.displayName || 'Local Station'}
            </div>
            <div className="text-[10px] text-muted truncate flex items-center gap-1 font-mono">
              {myProfile?.hostname && (
                <>
                  <span className="text-fg/85 font-medium">{myProfile.hostname}</span>
                  <span>·</span>
                </>
              )}
              <span>{myProfile?.ipAddress || '127.0.0.1'}:{myProfile?.tcpPort || 8889}</span>
            </div>
          </div>
        </div>

        <button
          onClick={onOpenAddPeerModal}
          title="Connect by IP"
          className="p-1.5 rounded-md text-muted hover:text-fg hover:bg-surface-hover transition-colors cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
        </button>
      </div>

      {/* Peer List Subheader */}
      <div className="px-3.5 py-2 flex items-center justify-between text-[11px] font-semibold text-muted uppercase tracking-wider bg-bg/40 border-b border-border/50">
        <span>LAN Contacts ({filteredPeers.length})</span>
        <span className="flex items-center gap-1 font-mono normal-case text-[10px]">
          <span className="w-1.5 h-1.5 rounded-full bg-success" />
          <span>{filteredPeers.filter((p) => p.status === 'ONLINE').length} active</span>
        </span>
      </div>

      {/* Peer List */}
      <div className="flex-1 overflow-y-auto divide-y divide-border/30">
        {filteredPeers.length === 0 ? (
          <div className="p-6 text-center space-y-3">
            <div className="w-10 h-10 rounded-full bg-surface-hover border border-border mx-auto flex items-center justify-center text-muted">
              <Wifi className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-fg">No peers detected</p>
              <p className="text-[11px] text-muted leading-relaxed">
                Connect other devices on this LAN, or click below to connect by IP.
              </p>
            </div>
            <button
              onClick={onOpenAddPeerModal}
              className="px-3 py-1.5 rounded-md border border-border bg-surface hover:bg-surface-hover text-xs font-medium text-fg transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-xs"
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
                    ? 'bg-surface-hover border-l-2 border-fg'
                    : 'hover:bg-surface-hover/60'
                }`}
              >
                {/* Avatar with Status Dot */}
                <div className="relative shrink-0">
                  <div
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs ${
                      isSelected
                        ? 'border border-border'
                        : 'border border-border bg-surface'
                    }`}
                    style={
                      isSelected
                        ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }
                        : { color: 'var(--fg)' }
                    }
                  >
                    {getInitials(peer.displayName)}
                  </div>
                  <span
                    className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ring-surface ${
                      isOnline ? 'bg-success' : 'bg-muted'
                    }`}
                  />
                </div>

                {/* Info & Last message snippet */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-fg truncate">
                      {peer.displayName}
                    </span>
                    {lastMsg && (
                      <span className="text-[10px] text-muted shrink-0 font-mono">
                        {formatTime(lastMsg.timestamp)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-1 mt-0.5">
                    <span className="text-[11px] text-muted truncate">
                      {lastMsg
                        ? `${lastMsg.outgoing ? 'You: ' : ''}${lastMsg.body}`
                        : `${peer.hostname ? `${peer.hostname} · ` : ''}${peer.ipAddress}:${peer.tcpPort}`}
                    </span>
                    <span
                      className={`text-[9px] uppercase px-1 py-0.2 rounded font-mono shrink-0 ${
                        isOnline
                          ? 'text-success bg-success/10 border border-success/20'
                          : 'text-muted bg-surface-hover'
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
      <div className="p-3 border-t border-border bg-bg/50 flex items-center justify-between text-[11px] text-muted">
        <span className="flex items-center gap-1.5 font-medium">
          <Circle className="w-2 h-2 fill-success text-success" />
          <span>Local Engine Active</span>
        </span>
        <button
          onClick={onOpenAddPeerModal}
          className="text-fg hover:underline transition-colors cursor-pointer font-medium"
        >
          + Manual IP
        </button>
      </div>
    </aside>
  );
}
