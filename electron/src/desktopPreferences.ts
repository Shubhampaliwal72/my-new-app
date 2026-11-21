import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { SetupPreferences, SetupRequest } from '../../shared/setup';

export function emptyPreferences(): SetupPreferences {
  return { version: 2, completed: false, displayName: '', team: '', avatarId: 'initials', lanAccess: false, notifications: false, startWithWindows: false, downloadDirectory: null, mutedConversationIds: [], quietHours: { enabled: false, start: '22:00', end: '07:00' }, currentStep: 0 };
}
export function normalizeSetup(request: SetupRequest, final = true): SetupPreferences {
  if (!request || typeof request.displayName !== 'string' || [...request.displayName.trim()].length > 64 || /[\x00-\x1f\x7f]/.test(request.displayName) || typeof request.lanAccess !== 'boolean' || typeof request.notifications !== 'boolean') throw new Error('Check your name and preferences.');
  if (final && (!request.displayName.trim() || !request.lanAccess)) throw new Error('Enter a display name and explicitly allow local-network access.');
  const team = request.team ?? '';
  const avatarId = request.avatarId ?? 'initials';
  const directory = request.downloadDirectory ?? null;
  if (typeof team !== 'string' || [...team.trim()].length > 64 || /[\x00-\x1f\x7f]/.test(team)) throw new Error('Use a team name of up to 64 characters.');
  if (!['initials', 'sun', 'leaf', 'spark', 'moon'].includes(avatarId)) throw new Error('Choose an available avatar.');
  if (request.startWithWindows !== undefined && typeof request.startWithWindows !== 'boolean') throw new Error('Invalid startup preference.');
  if (directory !== null && (typeof directory !== 'string' || !path.isAbsolute(directory) || directory.length > 4096 || /[\x00-\x1f]/.test(directory))) throw new Error('Choose a valid download folder.');
  const muted = request.mutedConversationIds ?? [];
  if (!Array.isArray(muted) || muted.length > 500 || muted.some(id => typeof id !== 'string' || id.length < 1 || id.length > 512 || /[\x00-\x1f\x7f]/.test(id))) throw new Error('Invalid muted conversation list.');
  const quietHours = request.quietHours ?? { enabled: false, start: '22:00', end: '07:00' };
  const validTime = (value: unknown) => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (!quietHours || typeof quietHours !== 'object' || typeof quietHours.enabled !== 'boolean' || !validTime(quietHours.start) || !validTime(quietHours.end) || (quietHours.enabled && quietHours.start === quietHours.end)) throw new Error('Invalid quiet-hours schedule.');
  const step = request.currentStep ?? 0;
  if (![0, 1, 2].includes(step)) throw new Error('Invalid setup step.');
  return { ...emptyPreferences(), displayName: request.displayName.trim(), team: team.trim(), avatarId, lanAccess: request.lanAccess, notifications: request.notifications, startWithWindows: request.startWithWindows ?? false, downloadDirectory: directory, mutedConversationIds: [...new Set(muted)], quietHours: { ...quietHours }, currentStep: step };
}
export function validateSetup(request: SetupRequest) { return normalizeSetup(request); }
export function readPreferences(file: string): SetupPreferences {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (![1, 2].includes(value.version)) return emptyPreferences();
    const valid = normalizeSetup(value, value.completed === true);
    return { ...valid, completed: value.completed === true, currentStep: value.completed === true ? 2 : valid.currentStep, completedAt: typeof value.completedAt === 'string' ? value.completedAt : undefined };
  } catch { return emptyPreferences(); }
}
export function writePreferences(file: string, value: SetupPreferences) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = file + '.' + randomUUID() + '.tmp';
  try { fs.writeFileSync(temporary, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 }); fs.renameSync(temporary, file); }
  finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
}
export function suggestedName(database: string) {
  try { const name = JSON.parse(fs.readFileSync(database, 'utf8')).profile?.displayName; return typeof name === 'string' && name.trim() && name.length <= 64 ? name.trim() : ''; } catch { return ''; }
}
