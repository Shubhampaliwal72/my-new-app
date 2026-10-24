import { useCallback, useEffect, useRef, useState } from 'react';
import { CONFIG } from '../../config/env';
import { messengerApi } from '../../services/api';
import type { ReconnectingPeerInfo, ReconnectionStats, UseNetworkInterfaceOptions } from './useNetworkInterface';

export function usePeerReconnection(options?: UseNetworkInterfaceOptions) {
  const autoReconnectOfflinePeers = options?.autoReconnectOfflinePeers ?? true;
  const reconnectIntervalMs = Math.max(options?.reconnectIntervalMs ?? 8000, 3000);
  const isMountedRef = useRef(true);
  useEffect(() => { isMountedRef.current = true; return () => { isMountedRef.current = false } }, []);
  // =========================================================================
  // Automated Reconnection Utility for Offline Peers
  // =========================================================================

  const [offlinePeers, setOfflinePeers] = useState<ReconnectingPeerInfo[]>([]);
  const [isReconnectingPeers, setIsReconnectingPeers] = useState(false);
  const [lastReconnectedPeer, setLastReconnectedPeer] = useState<{
    id: string;
    ipAddress: string;
    displayName?: string;
    timestamp: number;
  } | null>(null);
  const [reconnectionStats, setReconnectionStats] = useState<ReconnectionStats>({
    totalPingAttempts: 0,
    successfulReconnections: 0,
    lastAttemptEpochMs: 0,
    activeOfflineTargets: 0,
  });

  // Track status transitions: peerId -> previous status ('ONLINE' | 'OFFLINE' | ...)
  const prevPeerStatusesRef = useRef<Map<string, string>>(new Map());

  // Track retry metadata per peer: peerId -> { transitionedAt, retryCount, lastPingAt, isPinging }
  const peerRetryMetadataRef = useRef<
    Map<string, { transitionedAt: number; retryCount: number; lastPingAt: number; isPinging: boolean }>
  >(new Map());

  const inFlightReconnectionRef = useRef<boolean>(false);
  const onPeerReconnectedRef = useRef(options?.onPeerReconnected);
  onPeerReconnectedRef.current = options?.onPeerReconnected;
  const onPeerPingAttemptRef = useRef(options?.onPeerPingAttempt);
  onPeerPingAttemptRef.current = options?.onPeerPingAttempt;

  // Detect and track peers transitioning to 'OFFLINE'
  useEffect(() => {
    if (!options?.peers) return;

    const currentMap = new Map<string, string>();
    const offlineList: ReconnectingPeerInfo[] = [];

    options.peers.forEach((peer) => {
      currentMap.set(peer.id, peer.status || 'ONLINE');
      const prevStatus = prevPeerStatusesRef.current.get(peer.id);

      if (peer.status === 'OFFLINE') {
        offlineList.push(peer);
        if (prevStatus && prevStatus !== 'OFFLINE') {
          // Explicit transition from ONLINE/AWAY to OFFLINE
          peerRetryMetadataRef.current.set(peer.id, {
            transitionedAt: Date.now(),
            retryCount: 0,
            lastPingAt: 0,
            isPinging: false,
          });
        } else if (!peerRetryMetadataRef.current.has(peer.id)) {
          peerRetryMetadataRef.current.set(peer.id, {
            transitionedAt: Date.now(),
            retryCount: 0,
            lastPingAt: 0,
            isPinging: false,
          });
        }
      } else if (peer.status === 'ONLINE') {
        if (prevStatus === 'OFFLINE') {
          peerRetryMetadataRef.current.delete(peer.id);
        }
      }
    });

    prevPeerStatusesRef.current = currentMap;
    setOfflinePeers(offlineList);
    setReconnectionStats((prev) => ({
      ...prev,
      activeOfflineTargets: offlineList.length,
    }));
  }, [options?.peers]);

  /**
   * Attempts an immediate re-ping on a specific offline peer.
   */
  const reconnectPeer = useCallback(
    async (peer: { id?: string; ipAddress: string; tcpPort?: number; displayName?: string }): Promise<boolean> => {
      if (!peer.ipAddress) return false;
      const peerId = peer.id || `${peer.ipAddress}:${peer.tcpPort || CONFIG.tcpMessagePort}`;

      const meta = peerRetryMetadataRef.current.get(peerId) || {
        transitionedAt: Date.now(),
        retryCount: 0,
        lastPingAt: 0,
        isPinging: false,
      };
      if (meta.isPinging) return false;
      meta.isPinging = true;
      meta.lastPingAt = Date.now();
      meta.retryCount += 1;
      peerRetryMetadataRef.current.set(peerId, meta);

      try {
        setReconnectionStats((prev) => ({
          ...prev,
          totalPingAttempts: prev.totalPingAttempts + 1,
          lastAttemptEpochMs: Date.now(),
        }));

        const result = await messengerApi.pingPeer(
          peer.ipAddress,
          peer.tcpPort || CONFIG.tcpMessagePort,
          peerId
        );

        const isOnline = !!(result.reachable || result.status === 'ONLINE');
        onPeerPingAttemptRef.current?.(peerId, isOnline);

        if (isOnline) {
          peerRetryMetadataRef.current.delete(peerId);
          if (isMountedRef.current) {
            setLastReconnectedPeer({
              id: peerId,
              ipAddress: peer.ipAddress,
              displayName: peer.displayName,
              timestamp: Date.now(),
            });
            setReconnectionStats((prev) => ({
              ...prev,
              successfulReconnections: prev.successfulReconnections + 1,
              activeOfflineTargets: Math.max(0, prev.activeOfflineTargets - 1),
            }));
            setOfflinePeers((prev) => prev.filter((p) => p.id !== peerId && p.ipAddress !== peer.ipAddress));
          }
          onPeerReconnectedRef.current?.({
            id: peerId,
            ipAddress: peer.ipAddress,
            displayName: peer.displayName,
            tcpPort: peer.tcpPort || CONFIG.tcpMessagePort,
          });
          return true;
        }
        return false;
      } catch {
        onPeerPingAttemptRef.current?.(peerId, false);
        return false;
      } finally {
        meta.isPinging = false;
        peerRetryMetadataRef.current.set(peerId, meta);
      }
    },
    []
  );

  /**
   * Sweeps and periodically re-pings peers in OFFLINE status.
   */
  const reconnectOfflinePeers = useCallback(
    async (force: boolean = false): Promise<{ attempted: number; reconnected: number }> => {
      if (inFlightReconnectionRef.current) {
        return { attempted: 0, reconnected: 0 };
      }
      inFlightReconnectionRef.current = true;
      if (isMountedRef.current) setIsReconnectingPeers(true);

      let targets = offlinePeers;

      // If no offline peers found in current state, attempt to fetch from backend
      if (targets.length === 0) {
        try {
          const allPeers = await messengerApi.getAllPeers();
          if (Array.isArray(allPeers)) {
            targets = allPeers.filter((p) => p.status === 'OFFLINE');
            if (isMountedRef.current && targets.length > 0) {
              setOfflinePeers(targets);
            }
          }
        } catch { }
      }

      let attempted = 0;
      let reconnected = 0;

      try {
        const now = Date.now();
        for (const peer of targets) {
          if (!isMountedRef.current) break;
          const meta = peerRetryMetadataRef.current.get(peer.id);

          // Rate-limiting: don't re-ping if pinged in the last 4s unless forced
          if (!force && meta && meta.lastPingAt && now - meta.lastPingAt < 4000) {
            continue;
          }

          // Exponential backoff for repeatedly unreachable peers
          if (!force && meta && meta.retryCount > 3) {
            const backoffMs = Math.min(30000, 4000 * Math.pow(1.5, Math.min(meta.retryCount - 3, 5)));
            if (now - meta.lastPingAt < backoffMs) {
              continue;
            }
          }

          attempted++;
          const success = await reconnectPeer(peer);
          if (success) {
            reconnected++;
          }
        }
      } finally {
        inFlightReconnectionRef.current = false;
        if (isMountedRef.current) setIsReconnectingPeers(false);
      }

      return { attempted, reconnected };
    },
    [offlinePeers, reconnectPeer]
  );

  // Background automated periodic reconnection loop
  useEffect(() => {
    if (!autoReconnectOfflinePeers) return;

    // Run first reconnection sweep shortly after mount
    const initialTimer = setTimeout(() => {
      if (isMountedRef.current) {
        reconnectOfflinePeers(false);
      }
    }, 2500);

    const intervalId = setInterval(() => {
      if (!isMountedRef.current) return;
      reconnectOfflinePeers(false);
    }, reconnectIntervalMs);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(intervalId);
    };
  }, [autoReconnectOfflinePeers, reconnectIntervalMs, reconnectOfflinePeers]);

  return { offlinePeers, offlinePeersCount: offlinePeers.length, isReconnectingPeers, reconnectOfflinePeers, reconnectPeer, lastReconnectedPeer, reconnectionStats };
}
