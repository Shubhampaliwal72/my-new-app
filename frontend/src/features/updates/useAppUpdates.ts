import { useSyncExternalStore } from 'react';
import type { AppUpdateState } from '../../../../shared/app-update';
import { electronBridge } from '../../integrations/electron/bridge';
import metadata from '../../../package.json';

let state: AppUpdateState = {phase: 'unsupported', currentVersion: metadata.version, version: null, releaseNotes: [], percent: 0, checkedAt: null, message: 'Updates are available in the installed Windows release.'};
const listeners = new Set<() => void>();
let disconnect: (() => void) | undefined;
let revision = 0;
function receive(next: AppUpdateState) { revision++; state = next; for (const listener of listeners) listener(); }
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    const start = revision;
    disconnect = electronBridge.onUpdateState?.(receive);
    void electronBridge.getUpdateState?.().then(next => { if (revision === start) receive(next); }).catch(() => {});
  }
  return () => { listeners.delete(listener); if (!listeners.size) { disconnect?.(); disconnect = undefined; } };
}
export function useAppUpdates() { return useSyncExternalStore(subscribe, () => state, () => state); }
export async function updateAction(action: 'check' | 'download' | 'install') {
  const method = action === 'check' ? electronBridge.checkForUpdates : action === 'download' ? electronBridge.downloadUpdate : electronBridge.installUpdate;
  const start = revision;
  try { const next = await method?.(); if (next && revision === start) receive(next); }
  catch { receive({...state, phase: 'error', message: 'Could not contact the update service. Try again; your LAN chats can continue.'}); }
}
