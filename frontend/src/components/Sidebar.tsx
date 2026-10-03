'use client';

import React from 'react';
import { Peer, MessagePayload } from '../types/messenger';
import { UserPlus, Wifi, Circle } from 'lucide-react';
import IdentityCard from './IdentityCard';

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
      <IdentityCard
        displayName={myProfile?.displayName || 'This Device'}
        hostname={myProfile?.hostname}
        ipAddress={myProfile?.ipAddress || '127.0.0.1'}
        tcpPort={myProfile?.tcpPort || 8889}
        status="ONLINE"
        isSelf
        rightAction={
          <button
            onClick={onOpenAddPeerModal}
            title="Add Device by IP"
            className="p-1.5 rounded-lg text-muted hover:text-fg hover:bg-surface-hover transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
          </button>
        }
        className="p-3 border-b border-border bg-surface"
      />

      {/* Peer List Subheader */}
      <div className="px-3.5 py-2.5 flex items-center justify-between text-[11px] font-semibold text-muted uppercase tracking-wider bg-bg/40 border-b border-border/50">
        <span>Connected Devices ({filteredPeers.length})</span>
        <span className="flex items-center gap-1.5 font-mono normal-case text-[10px] text-success">
          <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
          <span>{filteredPeers.filter((p) => p.status === 'ONLINE').length} active</span>
        </span>
      </div>

      {/* Peer List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {filteredPeers.length === 0 ? (
          <div className="p-6 text-center space-y-3">
            <div className="w-10 h-10 rounded-xl bg-surface-hover border border-border mx-auto flex items-center justify-center text-muted">
              <Wifi className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-xs font-medium text-fg">No devices detected</p>
              <p className="text-[11px] text-muted leading-relaxed">
                Make sure other devices on this Wi-Fi or Ethernet are running Lymora LAN.
              </p>
            </div>
            <button
              onClick={onOpenAddPeerModal}
              className="px-3 py-1.5 rounded-xl border border-border bg-surface hover:bg-surface-hover text-xs font-medium text-fg transition-colors cursor-pointer inline-flex items-center gap-1.5 shadow-xs"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Device by IP</span>
            </button>
          </div>
        ) : (
          filteredPeers.map((peer) => {
            const isSelected = selectedPeer?.id === peer.id;
            const lastMsg = lastMessagesByPeer[peer.id];

            return (
              <IdentityCard
                key={peer.id}
                displayName={peer.displayName}
                hostname={peer.hostname}
                ipAddress={peer.ipAddress}
                tcpPort={peer.tcpPort}
                status={peer.status}
                isSelected={isSelected}
                subtitle={lastMsg ? `${lastMsg.outgoing ? 'You: ' : ''}${lastMsg.body}` : undefined}
                rightAction={
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    {lastMsg && (
                      <span className="text-[10px] text-muted font-mono">
                        {formatTime(lastMsg.timestamp)}
                      </span>
                    )}
                    <span
                      className={`text-[9px] uppercase px-1 py-0.2 rounded font-mono ${
                        peer.status === 'ONLINE'
                          ? 'text-success bg-success/10 border border-success/20'
                          : 'text-muted bg-surface-hover'
                      }`}
                    >
                      {peer.status}
                    </span>
                  </div>
                }
                onClick={() => onSelectPeer(peer)}
                className="px-3.5 py-3 cursor-pointer"
              />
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
