import { useState, useEffect, useCallback, useRef } from 'react';
import { resolveLocalIpv4 } from './network';
import { CONFIG } from '../config/env';
import { messengerApi } from '../services/api';

async function multiFetch(path: string, options: RequestInit = {}): Promise<Response | null> {
  const candidates = [
    CONFIG.backendUrl ? `${CONFIG.backendUrl}${path}` : '',
    path,
    `http://127.0.0.1:8085${path}`,
  ].filter(Boolean);

  for (const url of candidates) {
    try {
      const res = await fetch(url, options);
      if (res && res.ok) return res;
    } catch {}
  }
  return null;
}

export interface StationProfile {
  displayName: string;
  hostname: string;
  ipAddress: string;
  tcpPort: number;
  autoDetectedIp?: string;
  manualIpOverride?: string | null;
}

export interface NetworkAdapter {
  name: string;
  ip: string;
  hasGateway?: boolean;
  isPreferred?: boolean;
}

export interface ReconnectingPeerInfo {
  id: string;
  ipAddress: string;
  tcpPort?: number;
  displayName?: string;
  status?: 'ONLINE' | 'AWAY' | 'OFFLINE';
  lastSeenEpochMs?: number;
  hostname?: string;
}

export interface ReconnectionStats {
  totalPingAttempts: number;
  successfulReconnections: number;
  lastAttemptEpochMs: number;
  activeOfflineTargets: number;
}

export interface UseNetworkInterfaceOptions {
  pollIntervalMs?: number;
  initialDisplayName?: string;
  onIpChange?: (newIp: string, prevIp: string) => void;
  /** Active or known peer list to monitor for OFFLINE transitions */
  peers?: ReconnectingPeerInfo[];
  /** Enable automated periodic re-pinging of offline peers (default: true) */
  autoReconnectOfflinePeers?: boolean;
  /** Interval in milliseconds between re-ping sweeps of offline peers (default: 8000ms, min: 3000ms) */
  reconnectIntervalMs?: number;
  /** Callback fired when an offline peer is successfully reconnected and verified ONLINE */
  onPeerReconnected?: (peer: { id: string; ipAddress: string; displayName?: string; tcpPort?: number }) => void;
  /** Callback fired on each individual peer ping attempt */
  onPeerPingAttempt?: (peerId: string, reachable: boolean) => void;
}

/**
 * useNetworkInterface: Dedicated React hook for robust, real-time local network IP detection,
 * routing state maintenance, and automated peer reconnection utility.
 */
export function useNetworkInterface(options?: UseNetworkInterfaceOptions) {
  const pollIntervalMs = options?.pollIntervalMs ?? 3000;
  const initialDisplayName = options?.initialDisplayName || '';
  const autoReconnectOfflinePeers = options?.autoReconnectOfflinePeers ?? true;
  const reconnectIntervalMs = Math.max(options?.reconnectIntervalMs ?? 8000, 3000);

  const getInitialHost = () => {
    if (typeof window !== 'undefined' && window.location?.hostname) {
      const h = window.location.hostname;
      if (h && h !== 'localhost' && h !== '127.0.0.1' && !/^[0-9.:]+$/.test(h) && !h.includes('.run.app') && !h.includes('webcontainer') && !h.includes('.dev')) {
        return h;
      }
    }
    return 'DESKTOP-LAN';
  };

  const getInitialIp = () => {
    if (typeof window !== 'undefined' && window.location?.hostname) {
      const h = window.location.hostname;
      if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) {
        return h;
      }
    }
    return '';
  };

  const [myProfile, setMyProfile] = useState<StationProfile>({
    displayName: initialDisplayName || getInitialHost(),
    hostname: getInitialHost(),
    ipAddress: getInitialIp(),
    tcpPort: CONFIG.tcpMessagePort,
    autoDetectedIp: getInitialIp(),
    manualIpOverride: null,
  });

  const [networkStatus, setNetworkStatus] = useState<'ACTIVE' | 'SEARCHING'>('ACTIVE');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [networkRefreshToast, setNetworkRefreshToast] = useState<string | null>(null);
  const [detectedAdapters, setDetectedAdapters] = useState<NetworkAdapter[]>([]);
  const [isManualOverride, setIsManualOverride] = useState(false);

  const prevIpRef = useRef<string>('');
  const isMountedRef = useRef<boolean>(true);

  /**
   * Refreshes network state from Electron IPC, Spring Boot backend, and physical adapters.
   * @param isManual true if triggered by user button click (shows toast feedback)
   */
  const refreshNetwork = useCallback(
    async (isManual: boolean = false) => {
      if (isManual) {
        setIsRefreshing(true);
        setNetworkRefreshToast(null);
      }

      let resolvedIp = '';

      try {
        // 1. Check native Electron kernel routing table and hostname
        if (typeof window !== 'undefined' && (window as any).electronAPI) {
          try {
            if ((window as any).electronAPI.getLocalIp) {
              const ipcIp = await (window as any).electronAPI.getLocalIp();
              if (ipcIp && ipcIp !== '127.0.0.1' && !ipcIp.includes('Detecting')) {
                resolvedIp = ipcIp;
                if (isMountedRef.current) {
                  setMyProfile((prev) => (prev.ipAddress !== ipcIp ? { ...prev, ipAddress: ipcIp } : prev));
                  setNetworkStatus('ACTIVE');
                }
              }
            }
            if ((window as any).electronAPI.getHostname) {
              const ipcHost = await (window as any).electronAPI.getHostname();
              if (ipcHost && !/^\d+$/.test(ipcHost) && !/^[0-9.:]+$/.test(ipcHost) && isMountedRef.current) {
                setMyProfile((prev) => {
                  const shouldAdoptHost = !prev.displayName || prev.displayName === 'My Station' || prev.displayName.startsWith('User-');
                  return {
                    ...prev,
                    hostname: ipcHost,
                    displayName: shouldAdoptHost ? ipcHost : prev.displayName,
                  };
                });
              }
            }
          } catch {}
        }

        // 2. Query physical PC adapters via Electron if available
        if (typeof window !== 'undefined' && (window as any).electronAPI?.getAllAdapters) {
          try {
            const list = await (window as any).electronAPI.getAllAdapters();
            if (Array.isArray(list) && list.length > 0 && isMountedRef.current) {
              setDetectedAdapters(list);
              if (!resolvedIp && list[0]?.ip) {
                resolvedIp = list[0].ip;
              }
            }
          } catch {}
        }

        // 3. Clean, cache-busting fetch to backend /api/network/refresh and /api/profile
        const timestamp = Date.now();
        let data: any = null;

        try {
          const res = await multiFetch(`/api/network/refresh?_t=${timestamp}`, {
            method: 'GET',
            cache: 'no-store',
            headers: {
              'Cache-Control': 'no-cache, no-store, must-revalidate',
              'Pragma': 'no-cache',
            },
          });
          if (res && res.ok) {
            data = await res.json().catch(() => null);
          }
        } catch {}

        // Fallback to /api/profile if /api/network/refresh was unreachable or lacked details
        if (!data || !data.hostname || !data.ipAddress) {
          try {
            const profRes = await multiFetch(`/api/profile?_t=${timestamp}`, {
              method: 'GET',
              cache: 'no-store',
            });
            if (profRes && profRes.ok) {
              const profData = await profRes.json().catch(() => null);
              if (profData) {
                data = {
                  ...profData,
                  ...data,
                  hostname: profData.hostname || data?.hostname,
                  ipAddress: profData.ipAddress || data?.ipAddress,
                  displayName: profData.displayName || data?.displayName,
                };
              }
            }
          } catch {}
        }

        if (data && isMountedRef.current) {
          // Update physical adapters list if provided by backend
          if (Array.isArray(data.adapters) && data.adapters.length > 0) {
            setDetectedAdapters(data.adapters);
            if (!resolvedIp && (!data.ipAddress || data.ipAddress === '127.0.0.1')) {
              resolvedIp = data.adapters[0].ip;
            }
          }

          const backendIp = data.ipAddress;
          const newIp =
            (backendIp && backendIp !== '127.0.0.1')
              ? backendIp
              : (resolvedIp || backendIp || prevIpRef.current);

          const isEngineActive =
            data.lanEngineActive ||
            data.status === 'ACTIVE' ||
            (!!newIp && newIp !== '127.0.0.1' && newIp !== '');

          setNetworkStatus(isEngineActive ? 'ACTIVE' : 'SEARCHING');
          setIsManualOverride(!!data.manualIpOverride);

          const resolvedHost = (data.hostname && !/^\d+$/.test(data.hostname) && !/^[0-9.:]+$/.test(data.hostname))
            ? data.hostname
            : (data.hostname || undefined);

          const resolvedName = (data.displayName && data.displayName !== 'My Station' && !data.displayName.startsWith('User-'))
            ? data.displayName
            : (resolvedHost || undefined);

          setMyProfile((prev) => {
            const effectiveHost = resolvedHost || data.hostname || prev.hostname;
            const effectiveName = resolvedName || data.displayName || prev.displayName || effectiveHost || 'DESKTOP-LAN';
            const updated = {
              ...prev,
              displayName: effectiveName,
              ipAddress: newIp || prev.ipAddress,
              hostname: effectiveHost,
              tcpPort: data.tcpPort || prev.tcpPort,
              autoDetectedIp: data.autoDetectedIp || newIp || prev.autoDetectedIp,
              manualIpOverride: data.manualIpOverride ?? prev.manualIpOverride,
            };

            if (options?.onIpChange && newIp && newIp !== prevIpRef.current) {
              options.onIpChange(newIp, prevIpRef.current);
            }
            if (newIp) {
              prevIpRef.current = newIp;
            }
            return updated;
          });

          if (newIp) {
            resolvedIp = newIp;
          }
        } else {
          // If backend was unreachable, query /api/network/adapters as fallback
          try {
            const adaptersRes = await multiFetch(`/api/network/adapters?_t=${timestamp}`);
            if (adaptersRes && adaptersRes.ok) {
              const list = await adaptersRes.json().catch(() => null);
              if (Array.isArray(list) && list.length > 0 && isMountedRef.current) {
                setDetectedAdapters(list);
                const bestIp = list[0].ip;
                if (bestIp && !resolvedIp) {
                  resolvedIp = bestIp;
                  setMyProfile((prev) => ({ ...prev, ipAddress: bestIp }));
                  setNetworkStatus('ACTIVE');
                }
              }
            }
          } catch {}
        }

        // 4. Fallback to network.ts if adapters are still empty
        if (isMountedRef.current && detectedAdapters.length === 0) {
          try {
            const osIfaces = await resolveLocalIpv4();
            if (osIfaces.length > 0 && isMountedRef.current) {
              setDetectedAdapters(osIfaces.map((i) => ({ name: i.name, ip: i.address, isPreferred: true })));
              if (!resolvedIp && osIfaces[0]?.address) {
                resolvedIp = osIfaces[0].address;
                setMyProfile((prev) => ({ ...prev, ipAddress: resolvedIp }));
                setNetworkStatus('ACTIVE');
              }
            }
          } catch {}
        }

        if (isManual && isMountedRef.current) {
          setNetworkRefreshToast(
            resolvedIp ? `Active IP: ${resolvedIp}` : 'Network routing re-scanned'
          );
        }
      } catch {
        if (isManual && isMountedRef.current) {
          setNetworkRefreshToast('Network refreshed');
        }
      } finally {
        if (isManual && isMountedRef.current) {
          setIsRefreshing(false);
          setTimeout(() => {
            if (isMountedRef.current) setNetworkRefreshToast(null);
          }, 3500);
        }
      }
    },
    [options, detectedAdapters.length]
  );

  /**
   * Applies a manual IP override or clears back to auto-detect.
   */
  const applyManualIp = useCallback(
    async (ipToUse: string) => {
      try {
        await multiFetch('/api/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: myProfile.displayName,
            manualIpOverride: ipToUse,
          }),
        });

        const isAuto = ipToUse === 'auto' || ipToUse === 'clear';
        setIsManualOverride(!isAuto);
        setNetworkRefreshToast(isAuto ? 'Reverted to auto-detect' : `Station IP set to ${ipToUse}`);

        if (!isAuto) {
          setMyProfile((prev) => ({
            ...prev,
            ipAddress: ipToUse,
            manualIpOverride: ipToUse,
          }));
        } else {
          refreshNetwork(true);
        }

        setTimeout(() => {
          if (isMountedRef.current) setNetworkRefreshToast(null);
        }, 3500);
      } catch {
        setNetworkRefreshToast('IP updated locally');
      }
    },
    [myProfile.displayName, refreshNetwork]
  );

  /**
   * Updates the station's display name.
   */
  const updateDisplayName = useCallback(
    async (newName: string) => {
      if (!newName.trim()) return;
      try {
        setMyProfile((prev) => ({ ...prev, displayName: newName }));
        await multiFetch('/api/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: newName.trim(),
            manualIpOverride: myProfile.manualIpOverride,
          }),
        });
      } catch {}
    },
    [myProfile.manualIpOverride]
  );

  // Background polling setup
  useEffect(() => {
    isMountedRef.current = true;
    let inFlight = false;

    // Initial silent refresh
    refreshNetwork(false);

    const intervalId = setInterval(() => {
      if (!isMountedRef.current || inFlight) return;
      inFlight = true;

      // 1. Quick Electron IPC check
      if (typeof window !== 'undefined' && (window as any).electronAPI?.getLocalIp) {
        (window as any).electronAPI
          .getLocalIp()
          .then((ipcIp: string) => {
            if (ipcIp && ipcIp !== '127.0.0.1' && !ipcIp.includes('Detecting') && isMountedRef.current) {
              setMyProfile((prev) => (prev.ipAddress !== ipcIp ? { ...prev, ipAddress: ipcIp } : prev));
            }
          })
          .catch(() => {});
      }

      // 2. Silent backend check with fail-safe timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);

      multiFetch('/api/network/refresh', {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      })
        .then((res) => (res && res.ok ? res.json() : null))
        .then((data) => {
          clearTimeout(timeoutId);
          if (!data || !isMountedRef.current) return;

          if (Array.isArray(data.adapters) && data.adapters.length > 0) {
            setDetectedAdapters((prev) => (prev.length === 0 ? data.adapters : prev));
          }

          const ip =
            data.ipAddress && data.ipAddress !== '127.0.0.1'
              ? data.ipAddress
              : (data.adapters?.[0]?.ip || data.ipAddress);

          const isEngineActive =
            data.lanEngineActive || data.status === 'ACTIVE' || (!!ip && ip !== '127.0.0.1');

          setNetworkStatus(isEngineActive ? 'ACTIVE' : 'SEARCHING');
          setIsManualOverride(!!data.manualIpOverride);

          if (ip || data.hostname || data.displayName) {
            setMyProfile((prev) => {
              const effectiveHost = data.hostname || prev.hostname;
              const effectiveName = data.displayName || data.hostname || prev.displayName;
              const effectiveIp = ip || prev.ipAddress;
              if (
                prev.ipAddress !== effectiveIp ||
                prev.hostname !== effectiveHost ||
                prev.displayName !== effectiveName
              ) {
                return {
                  ...prev,
                  displayName: effectiveName,
                  ipAddress: effectiveIp,
                  hostname: effectiveHost,
                  tcpPort: data.tcpPort || prev.tcpPort,
                  autoDetectedIp: data.autoDetectedIp || prev.autoDetectedIp,
                  manualIpOverride: data.manualIpOverride ?? prev.manualIpOverride,
                };
              }
              return prev;
            });
          }
        })
        .catch(() => {
          clearTimeout(timeoutId);
          if (isMountedRef.current) {
            setNetworkStatus('SEARCHING');
          }
        })
        .finally(() => {
          clearTimeout(timeoutId);
          inFlight = false;
        });
    }, Math.max(pollIntervalMs, 4000));

    // Listen to Electron backend-ready notification
    if (typeof window !== 'undefined' && (window as any).electronAPI?.onBackendReady) {
      (window as any).electronAPI.onBackendReady(({ isReady }: { isReady: boolean }) => {
        if (isReady && isMountedRef.current) {
          refreshNetwork(false);
        }
      });
    }

    return () => {
      isMountedRef.current = false;
      clearInterval(intervalId);
    };
  }, [pollIntervalMs, refreshNetwork]);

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
      if (inFlightReconnectionRef.current && !force) {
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
        } catch {}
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

  return {
    myProfile,
    setMyProfile,
    networkStatus,
    isRefreshingNetwork: isRefreshing,
    networkRefreshToast,
    detectedAdapters,
    isManualOverride,
    refreshNetwork: () => refreshNetwork(true),
    applyManualIp,
    updateDisplayName,

    // Automated offline peer reconnection utility
    offlinePeers,
    offlinePeersCount: offlinePeers.length,
    isReconnectingPeers,
    reconnectOfflinePeers,
    reconnectPeer,
    lastReconnectedPeer,
    reconnectionStats,
  };
}
