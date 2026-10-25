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
