import { app } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';

export const startupSupported = process.platform === 'win32' && app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE;
export function setWindowsStartup(enabled: boolean) {
  if (!startupSupported) { if (enabled) throw new Error('Windows startup is available after installing Lymora.'); return; }
  app.setLoginItemSettings({ openAtLogin: enabled, path: process.execPath, args: [] });
  if (app.getLoginItemSettings({ path: process.execPath, args: [] }).openAtLogin !== enabled) throw new Error('Windows could not update startup. Try again in Settings.');
}
export function downloadDefault(directory: string | null, filename: string) {
  let folder = directory || app.getPath('downloads');
  try { fs.accessSync(folder, fs.constants.W_OK); if (!fs.statSync(folder).isDirectory()) throw new Error(); }
  catch { folder = app.getPath('downloads'); }
  const safe = path.basename(filename.replaceAll('\\', '/')).replace(/[<>:"|?*\x00-\x1f]/g, '_');
  return path.join(folder, safe && safe !== '.' && safe !== '..' ? safe : 'download');
}
