import React from "react";
import { CONFIG } from "../../config/env";
import { messengerApi } from "../../services/api";
import type { Peer } from "../../types/messenger";
import type { useConversations } from '../messaging/useConversations';
import type { usePreferences } from '../settings/usePreferences';
import type { usePeers } from './usePeers';

type Options = Pick<ReturnType<typeof usePreferences>, 'manualIp' | 'manualPort' | 'manualName' | 'setManualIp' | 'setManualName' | 'setIsAddPeerOpen' | 'setActiveTab'>
  & Pick<ReturnType<typeof usePeers>, 'setPeers'>
  & Pick<ReturnType<typeof useConversations>, 'setSelectedPeerId'>;

export function useManualPeer({ manualIp, manualPort, manualName, setPeers, setSelectedPeerId, setManualIp, setManualName, setIsAddPeerOpen, setActiveTab }: Options) {
  const handleAddManualPeer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanIp = manualIp.trim();
    if (!cleanIp) return;

    const port = parseInt(manualPort, 10) || CONFIG.tcpMessagePort;
    const peerId = `${cleanIp}:${port}`;
    const newPeer: Peer = {
      id: peerId,
      displayName: manualName.trim() || `Device-${cleanIp}`,
      ipAddress: cleanIp,
      tcpPort: port,
      // Manual entry records an endpoint, not a successful connection.
      status: 'OFFLINE',
      lastSeenEpochMs: 0,
      deviceType: 'laptop',
    };

    setPeers((prev) => [newPeer, ...prev.filter((p) => p.id !== peerId)]);
    setSelectedPeerId(peerId);
    setManualIp('');
    setManualName('');
    setIsAddPeerOpen(false);
    setActiveTab('chats');

    // Register on backend with fail-safe timeout
    try {
      await messengerApi.addManualPeer(cleanIp, newPeer.displayName, port);
    } catch (err) {
      console.warn('[AddManualPeer] Backend manual registration notice:', err);
    }
  };
  return { handleAddManualPeer };
}
