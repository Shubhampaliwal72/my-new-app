/** Type-only contract shared by Electron preload/main and the renderer. */
export interface SetupPreferences {
  version: 1;
  completed: boolean;
  displayName: string;
  lanAccess: boolean;
  notifications: boolean;
  completedAt?: string;
}
export interface SetupRequest { displayName: string; lanAccess: boolean; notifications: boolean }
export interface SetupStatus extends SetupPreferences { suggestedDisplayName?: string }
