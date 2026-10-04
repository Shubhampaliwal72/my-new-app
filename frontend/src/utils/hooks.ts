import { useState, useEffect, useCallback, useRef } from 'react';
import { resolveLocalIpv4 } from './network';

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

export interface UseNetworkInterfaceOptions {
  pollIntervalMs?: number;
  initialDisplayName?: string;
  onIpChange?: (newIp: string, prevIp: string) => void;
}

/**
 * useNetworkInterface: Dedicated React hook for robust, real-time local network IP detection.
 * Periodically invokes /api/network/refresh and Electron IPC, force-updating myProfile
 * with un-cached routing data without repetitive console spam or disruptive error toasts.
 */
export function useNetworkInterface(options?: UseNetworkInterfaceOptions) {
  const pollIntervalMs = options?.pollIntervalMs ?? 3000;
  const initialDisplayName = options?.initialDisplayName || 'My Station';

  const [myProfile, setMyProfile] = useState<StationProfile>({
    displayName: initialDisplayName,
    hostname: 'DESKTOP-LAN',
    ipAddress: '',
    tcpPort: 8889,
    autoDetectedIp: '',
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
   * Refreshes network state from Electron IPC and Spring Boot backend.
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
        // 1. Check native Electron kernel routing table (instant & reliable)
        if (typeof window !== 'undefined' && (window as any).electronAPI?.getLocalIp) {
          try {
            const ipcIp = await (window as any).electronAPI.getLocalIp();
            if (ipcIp && ipcIp !== '127.0.0.1' && !ipcIp.includes('Detecting')) {
              resolvedIp = ipcIp;
              if (isMountedRef.current) {
                setMyProfile((prev) => (prev.ipAddress !== ipcIp ? { ...prev, ipAddress: ipcIp } : prev));
                setNetworkStatus('ACTIVE');
              }
            }
          } catch {}
        }

        // 2. Query all physical PC adapters for selection
        if (typeof window !== 'undefined' && (window as any).electronAPI?.getAllAdapters) {
          try {
            const list = await (window as any).electronAPI.getAllAdapters();
            if (Array.isArray(list) && list.length > 0 && isMountedRef.current) {
              setDetectedAdapters(list);
            }
          } catch {}
        } else {
          try {
            const osIfaces = await resolveLocalIpv4();
            if (osIfaces.length > 0 && isMountedRef.current) {
              setDetectedAdapters((prev) => {
                if (prev.length > 0) return prev;
                return osIfaces.map((i) => ({ name: i.name, ip: i.address, isPreferred: true }));
              });
            }
          } catch {}
        }

        // 3. Perform a clean, cache-busting fetch to backend /api/network/refresh
        const timestamp = Date.now();
        const res = await fetch(`http://localhost:8080/api/network/refresh?_t=${timestamp}`, {
          method: 'POST',
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache',
            'Expires': '0',
          },
        }).catch(() => null);

        if (res && res.ok) {
          const data = await res.json().catch(() => null);
          if (data && isMountedRef.current) {
            const newIp =
              data.ipAddress && data.ipAddress !== '127.0.0.1' ? data.ipAddress : resolvedIp;
            const isEngineActive =
              data.lanEngineActive || data.status === 'ACTIVE' || (!!newIp && newIp !== '127.0.0.1');

            setNetworkStatus(isEngineActive ? 'ACTIVE' : 'SEARCHING');
            setIsManualOverride(!!data.manualIpOverride);

            setMyProfile((prev) => {
              const updated = {
                ...prev,
                displayName: data.displayName || prev.displayName,
                ipAddress: newIp || prev.ipAddress,
                hostname: data.hostname || prev.hostname,
                tcpPort: data.tcpPort || prev.tcpPort,
                autoDetectedIp: data.autoDetectedIp || prev.autoDetectedIp,
                manualIpOverride: data.manualIpOverride ?? prev.manualIpOverride,
              };

              if (options?.onIpChange && newIp && newIp !== prevIpRef.current) {
                options.onIpChange(newIp, prevIpRef.current);
              }
              prevIpRef.current = newIp || prevIpRef.current;
              return updated;
            });

            if (newIp) {
              resolvedIp = newIp;
            }
          }
        } else {
          // If backend is still booting or unreachable, keep Electron IP if present
          if (isMountedRef.current && !resolvedIp) {
            setNetworkStatus('SEARCHING');
          }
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
    [options]
  );

  /**
   * Applies a manual IP override or clears back to auto-detect.
   */
  const applyManualIp = useCallback(
    async (ipToUse: string) => {
      try {
        const res = await fetch('http://localhost:8080/api/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: myProfile.displayName,
            manualIpOverride: ipToUse,
          }),
        }).catch(() => null);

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
        await fetch('http://localhost:8080/api/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            displayName: newName.trim(),
            manualIpOverride: myProfile.manualIpOverride,
          }),
        }).catch(() => null);
      } catch {}
    },
    [myProfile.manualIpOverride]
  );

  // Background polling setup
  useEffect(() => {
    isMountedRef.current = true;

    // Initial silent refresh
    refreshNetwork(false);

    const intervalId = setInterval(() => {
      if (!isMountedRef.current) return;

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

      // 2. Silent backend check with catch
      const timestamp = Date.now();
      fetch(`http://localhost:8080/api/network/refresh?_t=${timestamp}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data || !isMountedRef.current) return;
          const ip = data.ipAddress;
          const isEngineActive =
            data.lanEngineActive || data.status === 'ACTIVE' || (!!ip && ip !== '127.0.0.1');

          setNetworkStatus(isEngineActive ? 'ACTIVE' : 'SEARCHING');
          setIsManualOverride(!!data.manualIpOverride);

          if (ip && ip !== '127.0.0.1') {
            setMyProfile((prev) => {
              if (
                prev.ipAddress !== ip ||
                prev.hostname !== data.hostname ||
                prev.displayName !== data.displayName
              ) {
                return {
                  ...prev,
                  displayName: data.displayName || prev.displayName,
                  ipAddress: ip,
                  hostname: data.hostname || prev.hostname,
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
          // Silent catch: do NOT spam console.warn or trigger error toasts in background
          if (isMountedRef.current) {
            setNetworkStatus('SEARCHING');
          }
        });
    }, pollIntervalMs);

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
  };
}
