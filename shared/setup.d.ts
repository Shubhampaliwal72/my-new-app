export type AvatarId = 'initials' | 'sun' | 'leaf' | 'spark' | 'moon';
export type SetupStep = 0 | 1 | 2;
export interface QuietHours { enabled: boolean; start: string; end: string }
export interface SetupPreferences {
  version: 2;
  completed: boolean;
  displayName: string;
  team: string;
  avatarId: AvatarId;
  lanAccess: boolean;
  notifications: boolean;
  startWithWindows: boolean;
  downloadDirectory: string | null;
  mutedConversationIds: string[];
  quietHours: QuietHours;
  currentStep: SetupStep;
  completedAt?: string;
}
export interface SetupRequest {
  displayName: string;
  lanAccess: boolean;
  notifications: boolean;
  team?: string;
  avatarId?: AvatarId;
  startWithWindows?: boolean;
  downloadDirectory?: string | null;
  mutedConversationIds?: string[];
  quietHours?: QuietHours;
  currentStep?: SetupStep;
}
export interface SetupStatus extends SetupPreferences { suggestedDisplayName?: string; startupSupported?: boolean }
export type PreferenceUpdate = Partial<Pick<SetupPreferences, 'displayName' | 'team' | 'avatarId' | 'notifications' | 'startWithWindows' | 'downloadDirectory' | 'mutedConversationIds' | 'quietHours'>>;
