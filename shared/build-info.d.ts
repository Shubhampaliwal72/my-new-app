export interface AppBuildInfo {
  version: string;
  buildNumber: number | null;
  buildLabel: string | null;
  channel: 'development' | 'testing' | 'release' | 'unpackaged';
  builtAt: string | null;
  commit: string | null;
}
