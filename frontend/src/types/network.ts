export type { NetworkAdapter } from '../../../shared/electron-api';
import type { NetworkAdapter } from '../../../shared/electron-api';

export interface NetworkState extends Partial<StationProfile> {
  adapters?: NetworkAdapter[];
  status?: string;
  lanEngineActive?: boolean;
}

export interface StationProfile {
  displayName: string;
  hostname: string;
  ipAddress: string;
  tcpPort: number;
  autoDetectedIp?: string;
  manualIpOverride?: string | null;
}
