import type { ElectronAPI } from '../../../../shared/electron-api';
import { errorMessage } from '../../types/guards';

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

// Preload runs before the renderer. An empty capability set is the browser adapter.
export const electronBridge: Partial<ElectronAPI> =
  typeof window === 'undefined' ? {} : window.electronAPI ?? {};

export type { PeerProbe, ProcessMetric, ProcessMetrics } from '../../../../shared/electron-api';

export async function readDesktopDiagnostics(timeoutMs = 3000): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(() => electronBridge.getDiagnostics?.()),
      new Promise(resolve => { timer = setTimeout(() => resolve({ error: 'Main diagnostics timed out' }), timeoutMs); }),
    ]);
  } catch (error) { return { error: errorMessage(error) }; }
  finally { if (timer) clearTimeout(timer); }
}
