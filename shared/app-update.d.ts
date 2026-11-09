export type UpdatePhase = 'unsupported' | 'idle' | 'checking' | 'available' | 'downloading' | 'downloaded' | 'installing' | 'error';
export interface AppUpdateState {
  phase: UpdatePhase;
  currentVersion: string;
  version: string | null;
  percent: number;
  message: string;
  checkedAt: string | null;
}
