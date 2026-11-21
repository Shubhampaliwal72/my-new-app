import type { PreferenceUpdate, SetupPreferences, SetupRequest, SetupStatus } from '../../shared/setup';
import { emptyPreferences, readPreferences, suggestedName, normalizeSetup, writePreferences } from './desktopPreferences';

type Effects = { startupSupported?: boolean; setStartup?: (enabled: boolean) => void };
/** Reads local state only. Draft saving never starts services or changes OS preferences. */
export class SetupController {
  private preferences: SetupPreferences;
  private pending: Promise<SetupStatus> | null = null;
  constructor(private file: string, private database: string, private start: (name: string) => Promise<void>, private effects: Effects = {}) {
    this.preferences = readPreferences(file);
    // Persist migration in the existing file without changing consent/completion.
    if (this.preferences.completed) writePreferences(file, this.preferences);
  }
  status(): SetupStatus { return { ...this.preferences, suggestedDisplayName: suggestedName(this.database) || this.preferences.displayName, startupSupported: this.effects.startupSupported === true }; }
  private save(value: SetupPreferences, applyStartup = false, forceStartup = false) {
    if (value.startWithWindows && !this.effects.startupSupported) throw new Error('Windows startup is available in the installed Windows app.');
    const previous = this.preferences;
    const changeStartup = applyStartup && (forceStartup || previous.startWithWindows !== value.startWithWindows);
    if (changeStartup) this.effects.setStartup?.(value.startWithWindows);
    try { writePreferences(this.file, value); this.preferences = value; }
    catch (error) { if (changeStartup) this.effects.setStartup?.(previous.completed ? previous.startWithWindows : false); throw error; }
    return this.status();
  }
  draft(request: SetupRequest): SetupStatus {
    if (this.preferences.completed || this.pending) throw new Error('Setup is already complete or starting.');
    return this.save(normalizeSetup(request, false));
  }
  authorize(request: SetupRequest): Promise<SetupStatus> {
    if (this.pending) return this.pending;
    const valid = normalizeSetup(request);
    if (valid.startWithWindows && !this.effects.startupSupported) throw new Error('Windows startup is unavailable.');
    // Preserve the prior OS preference until completion succeeds.
    const previousStartup = this.preferences.startWithWindows;
    this.save({ ...valid, startWithWindows: previousStartup, completed: false });
    this.pending = (async () => {
      await this.start(valid.displayName);
      return this.save({ ...valid, completed: true, currentStep: 2, completedAt: new Date().toISOString() }, true, true);
    })().finally(() => { this.pending = null; });
    return this.pending;
  }
  update(request: PreferenceUpdate): SetupStatus {
    if (!this.preferences.completed || this.pending || !request || typeof request !== 'object') throw new Error('Complete setup before changing preferences.');
    const allowed = ['displayName', 'team', 'avatarId', 'notifications', 'startWithWindows', 'downloadDirectory', 'mutedConversationIds', 'quietHours'];
    if (Object.keys(request).some(key => !allowed.includes(key))) throw new Error('Unsupported preference.');
    return this.save({ ...normalizeSetup({ ...this.preferences, ...request }), completed: true, currentStep: 2, completedAt: this.preferences.completedAt }, true);
  }
  notifications(enabled: boolean) { return this.update({ notifications: enabled }); }
  revoke() {
    this.effects.setStartup?.(false);
    return this.save({ ...this.preferences, completed: false, lanAccess: false, startWithWindows: false, currentStep: 1 });
  }
  permission(permission: string, fromApp: boolean) {
    if (!fromApp || !this.preferences.completed || !this.preferences.lanAccess) return false;
    if (permission === 'clipboard-sanitized-write') return true;
    return permission === 'notifications' && this.preferences.notifications;
  }
}
