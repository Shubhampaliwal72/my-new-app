import type { AppUpdater } from 'electron-updater';
import type { AppUpdateState } from '../../shared/app-update';

/** Main-process owner of updates. The renderer never supplies URLs or file paths. */
export class UpdateController {
  private state: AppUpdateState;
  private checkTask: Promise<AppUpdateState> | null = null;
  private downloadTask: Promise<AppUpdateState> | null = null;
  private installTask: Promise<AppUpdateState> | null = null;
  private lastCheck = 0;
  private notified = new Set<string>();
  private listeners = new Set<(state: AppUpdateState) => void>();
  constructor(private updater: AppUpdater, currentVersion: string, private supported: boolean,
    private notify: (version: string) => void, private prepareInstall: () => Promise<void>) {
    this.state = {phase: supported ? 'idle' : 'unsupported', currentVersion, version: null, releaseNotes: [], percent: 0,
      message: supported ? 'Check for a newer version of Lymora.' : 'Updates are available in the installed Windows release.', checkedAt: null};
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.allowPrerelease = false;
    updater.allowDowngrade = false;
    updater.on('checking-for-update', () => this.set({phase: 'checking', message: 'Checking for updates...'}));
    updater.on('update-available', info => {
      this.set({phase: 'available', version: info.version, releaseNotes: this.notes(info.releaseNotes), percent: 0, checkedAt: new Date().toISOString(), message: 'A newer version is available.'});
      if (!this.notified.has(info.version)) { this.notified.add(info.version); try { this.notify(info.version); } catch { /* In-app state remains usable when Windows suppresses a banner. */ } }
    });
    updater.on('update-not-available', () => this.set({phase: 'idle', version: null, releaseNotes: [], percent: 0, checkedAt: new Date().toISOString(), message: 'You are using the latest version.'}));
    updater.on('download-progress', progress => this.set({phase: 'downloading', percent: Math.max(0, Math.min(100, progress.percent)), message: 'Downloading the update...'}));
    updater.on('update-downloaded', info => this.set({phase: 'downloaded', version: info.version, releaseNotes: this.notes(info.releaseNotes), percent: 100, message: 'Your update is ready. Restart when convenient.'}));
    updater.on('error', () => this.fail());
  }
  snapshot = (): AppUpdateState => ({...this.state});
  subscribe(listener: (state: AppUpdateState) => void) { this.listeners.add(listener); return () => this.listeners.delete(listener); }
  private set(change: Partial<AppUpdateState>) { this.state = {...this.state, ...change}; for (const listener of this.listeners) listener(this.snapshot()); }
  private notes(value: unknown): string[] {
    const entries = Array.isArray(value) ? value.map(item => {
      if (typeof item === 'string') return item;
      if (!item || typeof item !== 'object') return '';
      const record = item as { version?: unknown; note?: unknown };
      const note = typeof record.note === 'string' ? record.note : '';
      return typeof record.version === 'string' && note ? `${record.version}: ${note}` : note;
    }) : typeof value === 'string' ? [value] : [];
    return entries.map(note => note.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, 1200)).filter(Boolean).slice(0, 8);
  }
  private fail() { this.set({phase: 'error', message: 'The update could not complete. Check your internet connection and try again. LAN messaging is still available.'}); }
  check(): Promise<AppUpdateState> {
    if (!this.supported || ['downloading', 'downloaded', 'installing'].includes(this.state.phase)) return Promise.resolve(this.snapshot());
    if (this.checkTask) return this.checkTask;
    if (Date.now() - this.lastCheck < 30000) return Promise.resolve(this.snapshot());
    this.lastCheck = Date.now();
    this.set({phase: 'checking', message: 'Checking for updates...'});
    this.checkTask = Promise.resolve().then(() => this.updater.checkForUpdates()).then(() => this.snapshot()).catch(() => { this.fail(); return this.snapshot(); }).finally(() => { this.checkTask = null; });
    return this.checkTask;
  }
  download(): Promise<AppUpdateState> {
    if (this.downloadTask) return this.downloadTask;
    if (!this.supported || !this.state.version || !['available', 'error'].includes(this.state.phase)) return Promise.resolve(this.snapshot());
    this.set({phase: 'downloading', percent: 0, message: 'Downloading the update...'});
    this.downloadTask = Promise.resolve().then(() => this.updater.downloadUpdate()).then(() => this.snapshot()).catch(() => { this.fail(); return this.snapshot(); }).finally(() => { this.downloadTask = null; });
    return this.downloadTask;
  }
  install(): Promise<AppUpdateState> {
    if (this.installTask) return this.installTask;
    if (!this.supported || this.state.phase !== 'downloaded') return Promise.resolve(this.snapshot());
    this.set({phase: 'installing', message: 'Restarting to install the update...'});
    this.installTask = Promise.resolve().then(() => this.prepareInstall()).then(() => {
      this.updater.quitAndInstall(false, true);
      return this.snapshot();
    }).catch(() => { this.fail(); return this.snapshot(); }).finally(() => { this.installTask = null; });
    return this.installTask;
  }
}
