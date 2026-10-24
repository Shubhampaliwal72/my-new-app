import type { Peer, PooledConnectionInfo } from './messenger';
import type { NetworkAdapter } from './network';

export interface TimingPhase {
  stage: string;
  elapsedMs: number;
  durationMs?: number;
  detail?: string;
}

export interface EventTimeline {
  eventId: string;
  kind: string;
  direction: string;
  transport: string;
  phases: TimingPhase[];
}

export interface HopTiming {
  messageId: string;
  senderUiRecvToDialMs?: number;
  senderDialMs?: number;
  senderWriteMs?: number;
  senderAckMs?: number;
  senderTotalMs?: number;
  receiverReadMs?: number;
  receiverAckMs?: number;
  receiverStoreMs?: number;
  receiverBroadcastMs?: number;
  receiverTotalMs?: number;
  roundTripMs?: number;
  timestamp?: number;
}

export interface BackendDiagnostics {
  status: string;
  engine?: string;
  backendReachable?: boolean;
  activeIp?: string;
  autoDetectedIp?: string;
  manualIpOverride?: string | null;
  hostname?: string;
  osName?: string;
  osVersion?: string;
  osArch?: string;
  udpBound?: boolean;
  tcpBound?: boolean;
  bindFailed?: boolean;
  interfaceName?: string;
  ipAddress?: string;
  broadcastIP?: string;
  broadcastInterface?: string;
  packetsSent?: number;
  packetsRecv?: number;
  lastRecvTime?: string;
  lastRecvIP?: string;
  lastRecvType?: string;
  lastSentTime?: string;
  lastSentTarget?: string;
  distinctSourceIPsCount?: number;
  uptimeSeconds?: number;
  lastDiscoveryPacketSent?: string;
  lastDiscoveryPacketRecv?: string;
  allPeersCount?: number;
  onlinePeersCount?: number;
  peersFound?: number;
  appearOffline?: boolean;
  wsConnected?: boolean;
  wsConnectedClients?: number;
  lastEventReceivedTime?: string;
  lastMessageRoundTripMs?: number;
  lastHopTiming?: HopTiming | null;
  recentHopTimings?: HopTiming[];
  pooledConnectionsCount?: number;
  pooledConnections?: PooledConnectionInfo[];
  retriesPerformed?: number;
  adapters?: NetworkAdapter[];
  self?: Peer;
  eventTimelines?: EventTimeline[];
  clientObservations?: unknown[];
}
