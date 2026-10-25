import { useEffect, useState } from "react";
import { electronBridge } from "../../integrations/electron/bridge";
import { messengerApi } from "../../services/api";
import { fetchBackendCandidates } from '../../services/backendFetch';
import { messengerSocket } from "../../services/stomp";
import type { BackendDiagnostics, HopTiming } from '../../types/diagnostics';
import type { usePeers } from '../contacts/usePeers';
import type { usePreferences } from '../settings/usePreferences';

type Options = Pick<ReturnType<typeof usePeers>, 'myProfile' | 'peers'>
  & Pick<ReturnType<typeof usePreferences>, 'activeTab'>;

export function useBackendDiagnostics({ myProfile, peers, activeTab }: Options) {
  const [diagInfo, setDiagInfo] = useState<{
    backendReachable: boolean;
    udpBound: boolean;
    tcpBound: boolean;
    bindFailed: boolean;
    interfaceName: string;
    ipAddress: string;
    broadcastIP: string;
    broadcastInterface: string;
    packetsSent: number;
    packetsRecv: number;
    lastRecvTime: string;
    lastRecvIP: string;
    lastRecvType: string;
    lastSentTime: string;
    lastSentTarget: string;
    distinctSourceIPsCount: number;
    uptimeSeconds: number;
    lastDiscoveryPacketSent: string;
    lastDiscoveryPacketRecv: string;
    peersFound: number;
    appearOffline: boolean;
    wsConnected: boolean;
    wsConnectedClients: number;
    lastEventReceivedTime: string;
    lastMessageRoundTripMs: number;
    lastHopTiming: HopTiming | null;
    recentHopTimings: HopTiming[];
  }>({
    backendReachable: false,
    udpBound: false,
    tcpBound: false,
    bindFailed: false,
    interfaceName: '',
    ipAddress: '',
    broadcastIP: '',
    broadcastInterface: '',
    packetsSent: 0,
    packetsRecv: 0,
    lastRecvTime: 'Never',
    lastRecvIP: 'None',
    lastRecvType: 'None',
    lastSentTime: 'Never',
    lastSentTarget: '255.255.255.255:8888',
    distinctSourceIPsCount: 0,
    uptimeSeconds: 0,
    lastDiscoveryPacketSent: 'Not measured',
    lastDiscoveryPacketRecv: 'Not measured',
    peersFound: 0,
    appearOffline: false,
    wsConnected: false,
    wsConnectedClients: 0,
    lastEventReceivedTime: 'Waiting...',
    lastMessageRoundTripMs: 0,
    lastHopTiming: null,
    recentHopTimings: []
  });

  const [timingSnapshot, setTimingSnapshot] = useState<BackendDiagnostics | null>(null);

  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);

  const [isAppearOffline, setIsAppearOffline] = useState(false);

  useEffect(() => {
    let mounted = true;
    const fetchDiag = async () => {
      try {
        let data: BackendDiagnostics | null = null;
        try {
          data = await messengerApi.getDiagnostics();
        } catch {
          // Direct fetch fallback across candidates
          const res = await fetchBackendCandidates('/api/diagnostics');
          if (res) data = await res.json();
        }

        if (data && mounted) {
          setTimingSnapshot(data);
          setDiagInfo({
            backendReachable: true,
            udpBound: data.udpBound ?? false,
            tcpBound: data.tcpBound ?? false,
            bindFailed: data.bindFailed ?? false,
            interfaceName: data.interfaceName || data.hostname || myProfile.hostname || 'LAN Adapter',
            ipAddress: data.ipAddress || data.activeIp || data.autoDetectedIp || myProfile.ipAddress || '127.0.0.1',
            broadcastIP: data.broadcastIP || data.ipAddress || myProfile.ipAddress || '127.0.0.1',
            broadcastInterface: data.broadcastInterface || data.interfaceName || myProfile.hostname || 'Ethernet/Wi-Fi',
            packetsSent: data.packetsSent ?? 0,
            packetsRecv: data.packetsRecv ?? 0,
            lastRecvTime: data.lastRecvTime || data.lastDiscoveryPacketRecv || 'Never',
            lastRecvIP: data.lastRecvIP || 'None',
            lastRecvType: data.lastRecvType || 'None',
            lastSentTime: data.lastSentTime || data.lastDiscoveryPacketSent || 'Never',
            lastSentTarget: data.lastSentTarget || '255.255.255.255:8888',
            distinctSourceIPsCount: data.distinctSourceIPsCount ?? 0,
            uptimeSeconds: data.uptimeSeconds ?? 0,
            lastDiscoveryPacketSent: data.lastDiscoveryPacketSent || data.lastSentTime || 'Active',
            lastDiscoveryPacketRecv: data.lastDiscoveryPacketRecv || data.lastRecvTime || 'Listening',
            peersFound: data.peersFound ?? data.allPeersCount ?? peers.length,
            appearOffline: data.appearOffline ?? false,
            wsConnected: data.wsConnected ?? messengerSocket.getConnected(),
            wsConnectedClients: data.wsConnectedClients ?? (messengerSocket.getConnected() ? 1 : 0),
            lastEventReceivedTime: data.lastEventReceivedTime || (messengerSocket.getLastEventTime() > 0 ? new Date(messengerSocket.getLastEventTime()).toLocaleTimeString() : data.lastRecvTime || 'Waiting...'),
            lastMessageRoundTripMs: data.lastMessageRoundTripMs ?? 0,
            lastHopTiming: data.lastHopTiming || null,
            recentHopTimings: data.recentHopTimings || []
          });
          if (data.appearOffline !== undefined) {
            setIsAppearOffline(data.appearOffline);
          }
          return;
        }

        // Check if Electron IPC reports backend process running or ping healthy
        if (typeof window !== 'undefined') {
          if (electronBridge?.pingBackend) {
            const ping = await electronBridge.pingBackend().catch(() => null);
            if (ping?.ok && mounted) {
              setDiagInfo((prev) => ({ ...prev, backendReachable: true }));
              return;
            }
          }
          if (electronBridge?.getBackendStatus) {
            const status = await electronBridge.getBackendStatus().catch(() => null);
            if (status?.isProcessRunning && mounted) {
              setDiagInfo((prev) => ({ ...prev, backendReachable: true }));
              return;
            }
          }
        }
        if (mounted) {
          setDiagInfo((prev) => ({ ...prev, backendReachable: false }));
        }
      } catch {
        if (typeof window !== 'undefined') {
          if (electronBridge?.pingBackend) {
            const ping = await electronBridge.pingBackend().catch(() => null);
            if (ping?.ok && mounted) {
              setDiagInfo((prev) => ({ ...prev, backendReachable: true }));
              return;
            }
          }
          if (electronBridge?.getBackendStatus) {
            const status = await electronBridge.getBackendStatus().catch(() => null);
            if (status?.isProcessRunning && mounted) {
              setDiagInfo((prev) => ({ ...prev, backendReachable: true }));
              return;
            }
          }
        }
        if (mounted) {
          setDiagInfo((prev) => ({ ...prev, backendReachable: false }));
        }
      }
    };
    if (activeTab === 'diagnostics') fetchDiag();

    // Only periodically poll diagnostics if the user is actively viewing the diagnostics tab
    let interval: ReturnType<typeof setInterval> | null = null;
    if (activeTab === 'diagnostics') {
      interval = setInterval(() => {
        if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
          fetchDiag();
        }
      }, 5000);
    }

    return () => {
      mounted = false;
      if (interval) clearInterval(interval);
    };
  }, [activeTab]);

  useEffect(() => { let mounted=true; void messengerApi.getAppearOffline().then(value=>{if(mounted)setIsAppearOffline(value)}).catch(()=>{});return()=>{mounted=false}; },[]);
  const toggleAppearOffline = async () => {
    const nextVal = !isAppearOffline;
    setIsAppearOffline(nextVal);
    setDiagInfo((prev) => ({ ...prev, appearOffline: nextVal }));
    try {
      await messengerApi.setAppearOffline(nextVal);
    } catch { }
  };
  return { diagInfo, timingSnapshot, copiedCmd, setCopiedCmd, isAppearOffline, toggleAppearOffline };
}
