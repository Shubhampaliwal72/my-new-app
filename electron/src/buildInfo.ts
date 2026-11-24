import * as fs from 'node:fs';
import * as path from 'node:path';
import type { AppBuildInfo } from '../../shared/build-info';

// Read the packaged package.json, never a mutable counter or source-tree version.
export function readBuildInfo(appPath: string, version: string, packaged: boolean): AppBuildInfo {
  const fallback: AppBuildInfo = { version, buildNumber: null, buildLabel: null, channel: 'unpackaged', builtAt: null, commit: null };
  if (!packaged) return fallback;
  const metadata = JSON.parse(fs.readFileSync(path.join(appPath, 'package.json'), 'utf8'));
  const info = metadata.lymoraBuild;
  if (!info || info.version !== version || !Number.isInteger(info.buildNumber) || info.buildNumber < 1 ||
      info.buildLabel !== String(info.buildNumber).padStart(3, '0') || !['development', 'testing', 'release'].includes(info.channel)) {
    throw new Error('Packaged application has missing or inconsistent build metadata.');
  }
  return { version, buildNumber: info.buildNumber, buildLabel: info.buildLabel, channel: info.channel, builtAt: info.builtAt ?? null, commit: info.commit ?? null };
}
