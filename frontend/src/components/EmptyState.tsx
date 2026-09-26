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
    <div className="flex-1 h-full bg-bg flex flex-col items-center justify-center p-8 text-center select-none">
      <div className="max-w-md space-y-6">
        {/* Minimal Hero Icon */}
        <div className="w-16 h-16 rounded-2xl bg-surface border border-border mx-auto flex items-center justify-center text-fg shadow-md">
          <MessageSquare className="w-8 h-8 text-muted" />
        </div>

        {/* Copy */}
        <div className="space-y-2">
          <h2 className="text-xl font-bold tracking-tight text-fg">
            Select a Peer to Chat
          </h2>
          <p className="text-xs text-muted leading-relaxed">
            All messages are delivered peer-to-peer over direct TCP sockets within your local area network.
            No cloud relay, no third-party servers.
          </p>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-center gap-3 pt-2">
          <button
            onClick={onOpenAddPeerModal}
            style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
            className="px-4 py-2 rounded-lg font-semibold text-xs transition-opacity hover:opacity-95 cursor-pointer flex items-center gap-2 shadow-xs"
          >
            <UserPlus className="w-4 h-4" />
            <span>Connect by IP</span>
          </button>
          <button
            onClick={onRescan}
            disabled={isRescanning}
            className="px-4 py-2 rounded-lg border border-border bg-surface text-fg text-xs hover:bg-surface-hover transition-colors cursor-pointer flex items-center gap-2 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRescanning ? 'animate-spin' : ''}`} />
            <span>Rescan LAN</span>
          </button>
        </div>

        {/* Security / Architecture badge */}
        <div className="pt-6 border-t border-border grid grid-cols-2 gap-3 text-left">
          <div className="p-3 rounded-lg border border-border bg-surface space-y-1">
            <div className="flex items-center gap-1.5 text-fg text-[11px] font-semibold">
              <Zap className="w-3.5 h-3.5 text-success" />
              <span>Direct TCP Sockets</span>
            </div>
            <p className="text-[10px] text-muted">
              Ultra-low latency sub-millisecond local network delivery.
            </p>
          </div>

          <div className="p-3 rounded-lg border border-border bg-surface space-y-1">
            <div className="flex items-center gap-1.5 text-fg text-[11px] font-semibold">
              <Shield className="w-3.5 h-3.5 text-success" />
              <span>100% Local Storage</span>
            </div>
            <p className="text-[10px] text-muted">
              Zero telemetry. Data remains on your physical disk.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
