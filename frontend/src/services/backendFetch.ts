import { CONFIG } from '../config/env';
import type { BackendDiagnostics } from '../types/diagnostics';
import { errorMessage } from '../types/guards';

export function backendAddress(path: string, base = CONFIG.backendUrl): string {
  return `${base.replace(/\/$/, '')}${path}`;
}

export function backendCandidates(path: string): string[] {
  return [...new Set([backendAddress(path), path, backendAddress(path, CONFIG.loopbackBackendUrl)])];
}

export async function fetchBackendCandidates(path: string, options: RequestInit = {}): Promise<Response | null> {
  for (const address of backendCandidates(path)) {
    try {
      const response = await fetch(address, options);
      if (response.ok) return response;
    } catch {
      if (options.signal?.aborted) return null;
    }
  }
  return null;
}

async function independentSnapshot(path: string): Promise<BackendDiagnostics | { error: string; measurement: string }> {
  try {
    const response = await fetch(backendAddress(path), { signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    return { error: errorMessage(error), measurement: 'NOT VERIFIED' };
  }
}

// Bypass IPC's shared HTTP pool so a stalled send cannot prevent diagnostic capture.
export async function readIndependentDiagnostics() {
  const [backend, timings] = await Promise.all([
    independentSnapshot('/api/diagnostics'), independentSnapshot('/api/diagnostics/timings'),
  ]);
  return { backend, timings };
}
