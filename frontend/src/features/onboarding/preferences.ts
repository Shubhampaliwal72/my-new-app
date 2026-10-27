import { electronBridge } from '../../integrations/electron/bridge';
import { messengerApi } from '../../services/api';
import type { SetupPreferences, SetupRequest, SetupStatus } from '../../../../shared/setup';
export type { SetupStatus, SetupRequest } from '../../../../shared/setup';
const key='lymora_setup_v1';
const empty=():SetupPreferences=>({version:1,completed:false,displayName:'',lanAccess:false,notifications:false});
export async function setupStatus():Promise<SetupStatus> {
  if (electronBridge.getSetupStatus) return electronBridge.getSetupStatus();
  try { const saved=JSON.parse(localStorage.getItem(key)||'null'); if (saved?.version===1&&saved.completed===true&&saved.lanAccess===true&&typeof saved.displayName==='string'&&saved.displayName.trim()) return {...saved,notifications:false}; } catch { /* Show setup if storage is unavailable or invalid. */ }
  return empty();
}
export async function finishSetup(request:SetupRequest):Promise<SetupStatus> {
  if (!request.displayName.trim()||request.displayName.trim().length>64||!request.lanAccess) throw new Error('Enter your name and allow local-network messaging.');
  if (electronBridge.completeSetup) return electronBridge.completeSetup(request);
  // Browser development uses a separately started backend; the browser cannot
  // stop that server. This gate delays renderer requests until the user agrees.
  await messengerApi.updateProfile(request.displayName.trim());
  const saved:SetupPreferences={...request,displayName:request.displayName.trim(),notifications:false,version:1,completed:true,completedAt:new Date().toISOString()};
  localStorage.setItem(key,JSON.stringify(saved)); return saved;
}
export async function notificationPreference(enabled:boolean) {
  if (!electronBridge.setNotificationPreference) throw new Error('Desktop notifications are managed by the desktop app.');
  return electronBridge.setNotificationPreference(enabled);
}
export async function revokeNetwork() {
  if (electronBridge.revokeNetworkAccess) return electronBridge.revokeNetworkAccess();
  localStorage.removeItem(key); window.location.reload();
}
