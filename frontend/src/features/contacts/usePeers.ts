import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CONFIG } from "../../config/env";
import { messengerApi } from "../../services/api";
import type { Peer } from "../../types/messenger";
import { useTimeouts } from '../../utils/useTimeouts';
import { useNetworkInterface } from "../device-discovery/useNetworkInterface";

export function usePeers() {
  const schedule = useTimeouts();
  const [myDisplayName, setMyDisplayName] = useState('');

  const [copiedIp, setCopiedIp] = useState(false);

  const [isRefreshing, setIsRefreshing] = useState(false);

  const [peers, setPeers] = useState<Peer[]>([]);

  const {
    myProfile,
    networkStatus,
    isRefreshingNetwork,
    detectedAdapters,
    refreshNetwork: handleRefreshNetwork,
    applyManualIp,
    updateDisplayName,
    offlinePeersCount,
    isReconnectingPeers,
    reconnectOfflinePeers,
    reconnectPeer,
    lastReconnectedPeer,
    reconnectionStats
  } = useNetworkInterface({
    peers,
    autoReconnectOfflinePeers: true,
    reconnectIntervalMs: 8000,
    initialDisplayName: '',
    onIpChange: (newIp) => {
      console.log(`[LAN Messenger] Active network IP changed to: ${newIp}`);
    },
    onPeerReconnected: (reconnectedPeer) => {
      setPeers((prev) =>
        prev.map((p) =>
          p.id === reconnectedPeer.id || p.ipAddress === reconnectedPeer.ipAddress
            ? { ...p, status: 'ONLINE', lastSeenEpochMs: Date.now() }
            : p
        )
      );
    },
  });

  useEffect(() => {
    const target = myProfile.displayName || myProfile.hostname;
    if (target && target !== myDisplayName) {
      if (!myDisplayName || myDisplayName === 'My Station' || myDisplayName.startsWith('User-')) {
        setMyDisplayName(target);
      }
    }
  }, [myProfile.displayName, myProfile.hostname, myDisplayName]);

  useEffect(() => {
    let isSubscribed = true;
    let inFlight = false;

    const syncPeers = async () => {
      if (inFlight) return; // Prevent stacked requests from exhausting Chromium socket pool
      inFlight = true;
      try {
        const remotePeers = await messengerApi.getAllPeers();
        if (isSubscribed && Array.isArray(remotePeers)) {
          setPeers((prev) => {
            const map = new Map<string, Peer>();
            prev.forEach((p) => map.set(p.id, p));
            remotePeers.forEach((p) => map.set(p.id, p));
            return Array.from(map.values());
          });
        }
      } catch { } finally {
        inFlight = false;
      }
    };

    syncPeers();
    // Gentle 15-second background sync since WebSocket pushes real-time peer updates
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        syncPeers();
      }
    }, 15000);
    return () => {
      isSubscribed = false;
      clearInterval(interval);
    };
  }, []);

  const selfPeer: Peer = useMemo(() => ({
    id: 'self-station',
    displayName: myDisplayName || myProfile.hostname || 'My Device',
    hostname: myProfile.hostname || 'DESKTOP-LAN',
    ipAddress: myProfile.ipAddress || '127.0.0.1',
    tcpPort: myProfile.tcpPort || CONFIG.tcpMessagePort,
    status: 'ONLINE',
    lastSeenEpochMs: Date.now(),
    deviceType: 'desktop',
  }), [myDisplayName, myProfile.hostname, myProfile.ipAddress, myProfile.tcpPort]);

  const isActuallyConnected =
    (myProfile.ipAddress && myProfile.ipAddress !== '127.0.0.1') || networkStatus === 'ACTIVE';

  const isPeerSelf = useCallback(
    (p: Peer) => {
      if (p.id === 'self-station') return true;
      if (myProfile.ipAddress && p.ipAddress === myProfile.ipAddress) return true;
      if (myProfile.hostname && p.hostname === myProfile.hostname && p.ipAddress === myProfile.ipAddress) return true;
      if (p.ipAddress === '127.0.0.1' || p.ipAddress === 'localhost') return true;
      return false;
    },
    [myProfile.ipAddress, myProfile.hostname]
  );

  const onlineRemotePeersCount = useMemo(() => {
    return peers.filter((p) => p.status === 'ONLINE' && !isPeerSelf(p)).length;
  }, [peers, isPeerSelf]);

  const handleCopyIp = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const cleanIp = myProfile.ipAddress || '127.0.0.1';
    const port = myProfile.tcpPort || CONFIG.tcpMessagePort;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(`${cleanIp}:${port}`);
    }
    setCopiedIp(true);
    schedule(() => setCopiedIp(false), 2000);
  };

  const handleRefreshDiscovery = async () => {
    setIsRefreshing(true);
    try {
      await messengerApi.rescanPeers();
    } catch (err) {
      console.warn('[RefreshDiscovery] Rescan notice:', err);
    }
    handleRefreshNetwork();
    schedule(() => {
      setIsRefreshing(false);
    }, 800);
  };
  return {
    myDisplayName,
    setMyDisplayName,
    copiedIp,
    isRefreshing,
    peers,
    setPeers,
    myProfile,
    isRefreshingNetwork,
    detectedAdapters,
    handleRefreshNetwork,
    applyManualIp,
    updateDisplayName,
    offlinePeersCount,
    isReconnectingPeers,
    reconnectOfflinePeers,
    reconnectPeer,
    lastReconnectedPeer,
    reconnectionStats,
    selfPeer,
    isActuallyConnected,
    isPeerSelf,
    onlineRemotePeersCount,
    handleCopyIp,
    handleRefreshDiscovery
  };
}
