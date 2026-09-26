'use client';

import React from 'react';
import { Search, Settings, RefreshCw, UserPlus, Wifi, Shield } from 'lucide-react';
import { Peer } from '../types/messenger';

interface TopBarProps {
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenSettings: () => void;
  onOpenAddPeerModal: () => void;
  onRescan: () => void;
  isRescanning: boolean;
  onlineCount: number;
  myProfile: Peer | null;
}

export default function TopBar({
  searchQuery,
  onSearchChange,
  onOpenSettings,
  onOpenAddPeerModal,
  onRescan,
  isRescanning,
  onlineCount,
  myProfile,
}: TopBarProps) {
  return (
    <header className="h-14 border-b border-border bg-surface px-5 flex items-center justify-between shrink-0 select-none z-20">
      {/* Left: App Logo & Title */}
      <div className="flex items-center gap-3 w-72 shrink-0">
        <div
          style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
          className="w-8 h-8 rounded-lg font-bold text-xs flex items-center justify-center tracking-wider shadow-sm"
        >
          LM
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm tracking-tight text-fg">LAN Messenger</span>
            <span className="w-2 h-2 rounded-full bg-success animate-pulse" title="Engine Active" />
          </div>
          <div className="text-[10px] text-muted font-mono flex items-center gap-1.5">
            <span>P2P Direct Sockets</span>
            <span>·</span>
            <span>{onlineCount} Peer(s) Online</span>
          </div>
        </div>
      </div>

      {/* Center: Global Search Bar */}
      <div className="flex-1 max-w-md mx-4">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-muted absolute left-3 pointer-events-none" />
          <input
            type="text"
            placeholder="Search peers by name, IP, or port..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 bg-bg border border-border rounded-lg text-xs text-fg placeholder-muted focus:outline-none focus:border-fg transition-colors"
          />
        </div>
      </div>

      {/* Right: Actions (Rescan, Add Peer, Settings) */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Rescan Button */}
        <button
          onClick={onRescan}
          disabled={isRescanning}
          title="Broadcast UDP Presence to Subnet"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs text-fg transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRescanning ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Rescan</span>
        </button>

        {/* Connect via IP Button */}
        <button
          onClick={onOpenAddPeerModal}
          title="Direct IP Connection Fallback"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-xs text-fg transition-colors cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Connect IP</span>
        </button>

        {/* Settings Button */}
        <button
          onClick={onOpenSettings}
          title="Preferences & Theme Settings"
          className="p-1.5 rounded-lg border border-border bg-surface hover:bg-surface-hover text-fg transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
}
