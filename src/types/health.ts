export interface SystemDetails {
  osName: string;
  osArch: string;
  availableProcessors: number;
  maxMemoryMb: number;
  totalMemoryMb: number;
  freeMemoryMb: number;
  database: string;
  transports: {
    rest: string;
    websocket: string;
  };
}

export interface HealthResponse {
  status: 'UP' | 'DOWN' | 'STARTING' | 'ERROR';
  appName: string;
  version: string;
  uptimeSeconds: number;
  port: number;
  javaVersion: string;
  details: SystemDetails;
}
