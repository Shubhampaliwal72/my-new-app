'use client';

import React, { useState } from 'react';
import { X, Plus, Server, Wifi } from 'lucide-react';
import { messengerApi } from '../services/api';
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
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanIp = ipAddress.trim();
    if (!cleanIp) {
      setError('IP address is required');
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
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to add peer. Ensure backend is running.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      <div className="bg-[#141414] border border-[#2A2A2A] rounded-xl w-full max-w-md overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#2A2A2A]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#1F1F1F] border border-[#2A2A2A] flex items-center justify-center text-[#F5F5F5]">
              <Wifi className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#F5F5F5]">Connect to Peer via IP</h3>
              <p className="text-[11px] text-[#A3A3A3]">Direct TCP fallback for manual LAN connection</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#1F1F1F] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded bg-red-950/40 border border-red-800/50 text-red-300 text-xs">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[#A3A3A3]">Peer IP Address *</label>
            <input
              type="text"
              placeholder="e.g. 192.168.1.75 or 127.0.0.1"
              value={ipAddress}
              onChange={(e) => setIpAddress(e.target.value)}
              required
              className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2A2A2A] rounded-lg text-xs text-[#F5F5F5] placeholder-[#737373] focus:outline-none focus:border-[#F5F5F5] transition-colors"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#A3A3A3]">TCP Port</label>
              <input
                type="number"
                placeholder="8889"
                value={tcpPort}
                onChange={(e) => setTcpPort(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2A2A2A] rounded-lg text-xs text-[#F5F5F5] placeholder-[#737373] focus:outline-none focus:border-[#F5F5F5] transition-colors"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#A3A3A3]">Display Name (Optional)</label>
              <input
                type="text"
                placeholder="e.g. Alice Laptop"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 bg-[#0A0A0A] border border-[#2A2A2A] rounded-lg text-xs text-[#F5F5F5] placeholder-[#737373] focus:outline-none focus:border-[#F5F5F5] transition-colors"
              />
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#0A0A0A] border border-[#2A2A2A] text-[11px] text-[#A3A3A3] space-y-1">
            <div className="flex items-center gap-1.5 text-[#F5F5F5] font-medium">
              <Server className="w-3.5 h-3.5" />
              <span>Direct Socket Fallback</span>
            </div>
            <p>
              Useful when UDP broadcast discovery is blocked by router isolation or firewall.
              Messages are sent directly over TCP socket.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2A2A2A]">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg border border-[#2A2A2A] text-xs text-[#A3A3A3] hover:text-[#F5F5F5] hover:bg-[#1F1F1F] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-1.5 rounded-lg bg-[#F5F5F5] text-[#0A0A0A] font-semibold text-xs hover:bg-white transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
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
