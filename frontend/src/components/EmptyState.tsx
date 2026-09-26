'use client';

import React from 'react';
import { MessageSquare, UserPlus, RefreshCw, Shield, Zap } from 'lucide-react';

interface EmptyStateProps {
  onOpenAddPeerModal: () => void;
  onRescan: () => void;
  isRescanning: boolean;
}

export default function EmptyState({
  onOpenAddPeerModal,
  onRescan,
  isRescanning,
}: EmptyStateProps) {
  return (
    <div className="flex-1 h-full bg-[#0A0A0A] flex flex-col items-center justify-center p-8 text-center select-none">
      <div className="max-w-md space-y-6">
        {/* Minimal Hero Icon */}
        <div className="w-16 h-16 rounded-2xl bg-[#141414] border border-[#2A2A2A] mx-auto flex items-center justify-center text-[#F5F5F5] shadow-lg">
          <MessageSquare className="w-8 h-8 text-[#A3A3A3]" />
        </div>

        {/* Copy */}
        <div className="space-y-2">
          <h2 className="text-xl font-bold tracking-tight text-[#F5F5F5]">
            Select a Peer to Chat
          </h2>
          <p className="text-xs text-[#A3A3A3] leading-relaxed">
            All messages are delivered peer-to-peer over direct TCP sockets within your local area network.
            No cloud relay, no third-party servers.
          </p>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={onOpenAddPeerModal}
            className="px-4 py-2 rounded-lg bg-[#F5F5F5] text-[#0A0A0A] font-semibold text-xs hover:bg-white transition-colors cursor-pointer flex items-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>Connect by IP</span>
          </button>
          <button
            onClick={onRescan}
            disabled={isRescanning}
            className="px-4 py-2 rounded-lg border border-[#2A2A2A] bg-[#141414] text-[#F5F5F5] text-xs hover:bg-[#1F1F1F] transition-colors cursor-pointer flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRescanning ? 'animate-spin' : ''}`} />
            <span>Rescan LAN</span>
          </button>
        </div>

        {/* Security / Architecture badge */}
        <div className="pt-6 border-t border-[#1F1F1F] grid grid-cols-2 gap-3 text-left">
          <div className="p-3 rounded-lg border border-[#1F1F1F] bg-[#141414]/50 space-y-1">
            <div className="flex items-center gap-1.5 text-[#F5F5F5] text-[11px] font-semibold">
              <Zap className="w-3.5 h-3.5 text-[#22C55E]" />
              <span>Direct TCP Sockets</span>
            </div>
            <p className="text-[10px] text-[#737373]">
              Ultra-low latency sub-millisecond local network delivery.
            </p>
          </div>

          <div className="p-3 rounded-lg border border-[#1F1F1F] bg-[#141414]/50 space-y-1">
            <div className="flex items-center gap-1.5 text-[#F5F5F5] text-[11px] font-semibold">
              <Shield className="w-3.5 h-3.5 text-[#22C55E]" />
              <span>100% Local Storage</span>
            </div>
            <p className="text-[10px] text-[#737373]">
              Zero telemetry. Data remains on your physical disk.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
