import { useCallback, useEffect, useRef, useState } from 'react';
import { CONFIG } from '../../config/env';
import { electronBridge } from '../../integrations/electron/bridge';
import { readAdapters, readNetworkState } from '../../types/guards';
import type { NetworkState } from '../../types/network';
import { resolveLocalIpv4 } from '../../utils/network';
import { useTimeouts } from '../../utils/useTimeouts';
import { usePeerReconnection } from './usePeerReconnection';

import { fetchBackendCandidates as multiFetch } from '../../services/backendFetch';

import type { NetworkAdapter, StationProfile } from '../../types/network';
export type { NetworkAdapter, StationProfile } from '../../types/network';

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
  const schedule = useTimeouts();
  const pollIntervalMs = options?.pollIntervalMs ?? 3000;
  const initialDisplayName = options?.initialDisplayName || '';
  const optionsRef = useRef(options);
  optionsRef.current = options;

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
   * Refreshes network state from Electron IPC, Go backend, and physical adapters.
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
        if (typeof window !== 'undefined' && electronBridge) {
          try {
            if (electronBridge.getLocalIp) {
              const ipcIp = await electronBridge.getLocalIp();
              if (ipcIp && ipcIp !== '127.0.0.1' && !ipcIp.includes('Detecting')) {
                resolvedIp = ipcIp;
                if (isMountedRef.current) {
                  setMyProfile((prev) => (prev.ipAddress !== ipcIp ? { ...prev, ipAddress: ipcIp } : prev));
                  setNetworkStatus('ACTIVE');
                }
              }
            }
            if (electronBridge.getHostname) {
              const ipcHost = await electronBridge.getHostname();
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
          } catch { }
        }

        // 2. Query physical PC adapters via Electron if available
        if (typeof window !== 'undefined' && electronBridge?.getAllAdapters) {
          try {
            const list = await electronBridge.getAllAdapters();
            if (Array.isArray(list) && list.length > 0 && isMountedRef.current) {
              setDetectedAdapters(list);
              if (!resolvedIp && list[0]?.ip) {
                resolvedIp = list[0].ip;
              }
            }
          } catch { }
        }

        // 3. Clean, cache-busting fetch to backend /api/network/refresh and /api/profile
        const timestamp = Date.now();
        let data: NetworkState | null = null;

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
            data = await res.json().then(readNetworkState).catch(() => null);
          }
        } catch { }

        // Fallback to /api/profile if /api/network/refresh was unreachable or lacked details
        if (!data || !data.hostname || !data.ipAddress) {
          try {
            const profRes = await multiFetch(`/api/profile?_t=${timestamp}`, {
              method: 'GET',
              cache: 'no-store',
            });
            if (profRes && profRes.ok) {
              const profData = await profRes.json().then(readNetworkState).catch(() => null);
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
          } catch { }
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

            return updated;
          });

          if (optionsRef.current?.onIpChange && newIp && newIp !== prevIpRef.current) {
            optionsRef.current.onIpChange(newIp, prevIpRef.current);
          }
          if (newIp) {
            prevIpRef.current = newIp;
          }

          if (newIp) {
            resolvedIp = newIp;
          }
        } else {
          // If backend was unreachable, query /api/network/adapters as fallback
          try {
            const adaptersRes = await multiFetch(`/api/network/adapters?_t=${timestamp}`);
            if (adaptersRes && adaptersRes.ok) {
              const list = await adaptersRes.json().then(readAdapters).catch(() => null);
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
          } catch { }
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
          } catch { }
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
          schedule(() => {
            if (isMountedRef.current) setNetworkRefreshToast(null);
          }, 3500);
        }
      }
    },
    [detectedAdapters.length, schedule]
  );

  /**
   * Applies a manual IP override or clears back to auto-detect.
   */
  const applyManualIp = useCallback(
    async (ipToUse: string) => {
      try {
        const response = await multiFetch('/api/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: myProfile.displayName,
            manualIpOverride: ipToUse,
          }),
        });
        if (!response?.ok) throw new Error('Could not save the network address.');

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

        schedule(() => {
          if (isMountedRef.current) setNetworkRefreshToast(null);
        }, 3500);
        return true;
      } catch {
        setNetworkRefreshToast('Could not save the network address. Please try again.');
        return false;
      }
    },
    [myProfile.displayName, refreshNetwork, schedule]
  );

  /**
   * Updates the station's display name.
   */
  const updateDisplayName = useCallback(
    async (newName: string) => {
      if (!newName.trim()) return;
      const response = await multiFetch('/api/profile', {
        method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({displayName:newName.trim(),manualIpOverride:myProfile.manualIpOverride}),
      });
      if (!response?.ok) throw new Error('Could not save your display name.');
      setMyProfile(previous=>({...previous,displayName:newName.trim()}));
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
      if (typeof window !== 'undefined' && electronBridge?.getLocalIp) {
        electronBridge
          .getLocalIp()
          .then((ipcIp: string) => {
            if (ipcIp && ipcIp !== '127.0.0.1' && !ipcIp.includes('Detecting') && isMountedRef.current) {
              setMyProfile((prev) => (prev.ipAddress !== ipcIp ? { ...prev, ipAddress: ipcIp } : prev));
            }
          })
          .catch(() => { });
      }

      // 2. Silent backend check with fail-safe timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);

      multiFetch('/api/network/refresh', {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      })
        .then((res) => (res && res.ok ? res.json().then(readNetworkState) : null))
        .then((data) => {
          clearTimeout(timeoutId);
          if (!data || !isMountedRef.current) return;

          if (Array.isArray(data.adapters) && data.adapters.length > 0) {
            setDetectedAdapters((prev) => (prev.length === 0 ? data.adapters || prev : prev));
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

    const unsubscribeReady = electronBridge.onBackendReady?.(({ isReady }) => {
      if (isReady && isMountedRef.current) void refreshNetwork(false);
    });

    return () => {
      isMountedRef.current = false;
      clearInterval(intervalId);
      unsubscribeReady?.();
    };
  }, [pollIntervalMs, refreshNetwork]);

  const reconnection = usePeerReconnection(options);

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
    ...reconnection
  };
}
