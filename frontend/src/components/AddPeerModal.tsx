'use client';

import React, { useState } from 'react';
import { X, Plus, Server, Wifi, AlertTriangle } from 'lucide-react';
import { messengerApi, ApiError } from '../services/api';
import { Peer } from '../types/messenger';

interface AddPeerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPeerAdded: (peer: Peer) => void;
}

export default function AddPeerModal({ isOpen, onClose, onPeerAdded }: AddPeerModalProps) {
  const [ipAddress, setIpAddress] = useState('');
  const [tcpPort, setTcpPort] = useState('8889');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; details?: string } | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanIp = ipAddress.trim();
    if (!cleanIp) {
      setError({ message: 'IP address is required' });
      return;
    }

    const portNum = parseInt(tcpPort.trim(), 10) || 8889;
    setLoading(true);
    setError(null);

    try {
      const peer = await messengerApi.addManualPeer(cleanIp, displayName.trim() || undefined, portNum);
      onPeerAdded(peer);
      setIpAddress('');
      setDisplayName('');
      setError(null);
      onClose();
    } catch (err: any) {
      console.error('[AddPeerModal] Connect peer failed:', err);
      if (err instanceof ApiError) {
        setError({
          message: err.message,
          details: err.status ? `Backend HTTP Status: ${err.status}` : undefined,
        });
      } else {
        setError({
          message: err?.message || 'Failed to add peer. Verify backend connectivity.',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="bg-surface border border-border rounded-xl w-full max-w-md overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-surface">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-surface-hover border border-border flex items-center justify-center text-fg">
              <Wifi className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-fg">Add Device by IP</h3>
              <p className="text-[11px] text-muted">Connect directly to another device running Lymora LAN</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-muted hover:text-fg hover:bg-surface-hover transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-error/10 border border-error/30 text-error space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-xs">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>Connection Error</span>
              </div>
              <p className="text-[11px] leading-relaxed select-text font-sans">
                {error.message}
              </p>
              {error.details && (
                <p className="text-[10px] text-muted font-mono">{error.details}</p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-fg">Peer IP Address *</label>
            <input
              type="text"
              placeholder="e.g. 192.168.1.75, 172.20.10.x, or 127.0.0.1"
              value={ipAddress}
              onChange={(e) => setIpAddress(e.target.value)}
              required
              className="w-full px-3 py-2 bg-bg border border-border rounded-lg text-xs text-fg placeholder-muted focus:outline-none focus:border-fg transition-colors font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-fg">TCP Port</label>
              <input
                type="number"
                placeholder="8889"
                value={tcpPort}
                onChange={(e) => setTcpPort(e.target.value)}
                className="w-full px-3 py-2 bg-bg border border-border rounded-lg text-xs text-fg placeholder-muted focus:outline-none focus:border-fg transition-colors font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-fg">Display Name (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Alice Laptop"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 bg-bg border border-border rounded-lg text-xs text-fg placeholder-muted focus:outline-none focus:border-fg transition-colors"
              />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-bg/50 border border-border text-[11px] text-muted space-y-1">
            <div className="flex items-center gap-1.5 text-fg font-medium">
              <Server className="w-3.5 h-3.5 text-success" />
              <span>Direct Socket Fallback</span>
            </div>
            <p>
              Bypasses UDP discovery and opens a direct point-to-point TCP socket connection.
              Works over mobile hotspots, cross-subnet Wi-Fi, and firewalled routers.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-border text-xs text-muted hover:text-fg hover:bg-surface-hover transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              style={{ backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }}
              className="px-4 py-1.5 rounded-lg font-semibold text-xs hover:opacity-90 transition-opacity cursor-pointer flex items-center gap-1.5 disabled:opacity-50 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{loading ? 'Adding...' : 'Add Peer & Chat'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
