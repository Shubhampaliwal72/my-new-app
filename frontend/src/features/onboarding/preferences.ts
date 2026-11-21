import { electronBridge } from '../../integrations/electron/bridge';
import { messengerApi } from '../../services/api';
import { configureDesktopBackend } from '../../integrations/electron/backendEndpoint';
import type { PreferenceUpdate, SetupPreferences, SetupRequest, SetupStatus } from '../../../../shared/setup';
export type { SetupStatus, SetupRequest } from '../../../../shared/setup';
const key = 'lymora_setup_v1'; // Keep the existing key so installed/browser users migrate in place.
export const emptyPreferences = (): SetupPreferences => ({ version: 2, completed: false, displayName: '', team: '', avatarId: 'initials', lanAccess: false, notifications: false, startWithWindows: false, downloadDirectory: null, mutedConversationIds: [], quietHours: { enabled: false, start: '22:00', end: '07:00' }, currentStep: 0 });
export function migratePreferences(value: Omit<Partial<SetupStatus>, 'version'> & { version?: number }): SetupStatus {
  const saved = { ...emptyPreferences(), ...value, version: 2 as const };
  if (value.version !== 1 && value.version !== 2) return emptyPreferences();
  if (typeof saved.displayName !== 'string' || !['initials','sun','leaf','spark','moon'].includes(saved.avatarId)) return emptyPreferences();
  if (!Array.isArray(saved.mutedConversationIds) || saved.mutedConversationIds.length > 500 || saved.mutedConversationIds.some(id => typeof id !== 'string' || !id || id.length > 512 || /[\x00-\x1f\x7f]/.test(id))) saved.mutedConversationIds = [];
  saved.mutedConversationIds = [...new Set(saved.mutedConversationIds)];
  const quiet = saved.quietHours as unknown;
  if (!quiet || typeof quiet !== 'object' || typeof (quiet as {enabled?:unknown}).enabled !== 'boolean' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String((quiet as {start?:unknown}).start)) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String((quiet as {end?:unknown}).end)) || ((quiet as {enabled:boolean;start:string;end:string}).enabled && (quiet as {start:string}).start === (quiet as {end:string}).end)) saved.quietHours = { enabled: false, start: '22:00', end: '07:00' };
  saved.completed = value.completed === true && value.lanAccess === true && !!saved.displayName.trim();
  saved.currentStep = saved.completed ? 2 : [0,1,2].includes(saved.currentStep) ? saved.currentStep : 0;
  return saved;
}
function changed() { if (typeof window !== 'undefined') window.dispatchEvent(new Event('lymora-preferences-changed')); }
function saveBrowser(value: SetupStatus) { localStorage.setItem(key, JSON.stringify(value)); changed(); return value; }
export async function setupStatus(): Promise<SetupStatus> {
  if (electronBridge.getSetupStatus) return migratePreferences(await electronBridge.getSetupStatus());
  try { const saved = migratePreferences(JSON.parse(localStorage.getItem(key) || 'null') || {}); return { ...saved, notifications: false, startWithWindows: false, downloadDirectory: null, startupSupported: false }; }
  catch { return emptyPreferences(); }
}
export async function saveSetupDraft(request: SetupRequest): Promise<SetupStatus> {
  if (electronBridge.saveSetupDraft) return electronBridge.saveSetupDraft(request);
  return saveBrowser({ ...emptyPreferences(), ...request, completed: false, version: 2 });
}
export async function finishSetup(request: SetupRequest): Promise<SetupStatus> {
  if (!request.displayName.trim() || request.displayName.trim().length > 64 || !request.lanAccess) throw new Error('Enter your name and allow local-network messaging.');
  if (electronBridge.completeSetup) { const value = await electronBridge.completeSetup(request); await configureDesktopBackend(); changed(); return value; }
  await messengerApi.updateProfile(request.displayName.trim());
  return saveBrowser({ ...emptyPreferences(), ...request, displayName: request.displayName.trim(), notifications: false, startWithWindows: false, downloadDirectory: null, version: 2, completed: true, currentStep: 2, completedAt: new Date().toISOString() });
}
export async function updatePreferences(request: PreferenceUpdate) {
  if (electronBridge.updateLocalPreferences) { const saved = await electronBridge.updateLocalPreferences(request); changed(); return saved; }
  return saveBrowser({ ...await setupStatus(), ...request });
}
export async function notificationPreference(enabled: boolean) {
  if (!electronBridge.setNotificationPreference) throw new Error('Notifications are managed by the desktop app.');
  const saved = await electronBridge.setNotificationPreference(enabled); changed(); return saved;
}
export async function revokeNetwork() {
  if (electronBridge.revokeNetworkAccess) return electronBridge.revokeNetworkAccess();
  const saved = await setupStatus(); saveBrowser({ ...saved, completed: false, lanAccess: false, currentStep: 1 }); window.location.reload();
}
