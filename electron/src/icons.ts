import { nativeImage } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';

function load(roots: string[], names: string[]) {
  for (const root of roots) for (const name of names) {
    const file = path.join(root, name);
    if (!fs.existsSync(file)) continue;
    const image = nativeImage.createFromPath(file);
    if (!image.isEmpty()) return image;
  }
  return nativeImage.createEmpty();
}
export function appIcon(roots: string[]) {
  return load(roots, process.platform === 'win32' ? ['icon.ico', 'icon.png'] : ['icon.png']);
}
export function trayIcon(roots: string[]) {
  // PNG preserves the supplied 32 px / @2x 64 px representations. Windows
  // NativeImage's ICO loader can otherwise inflate a small tray ICO to 256 px.
  const image = load(roots, process.platform === 'win32' ? ['tray-icon.png', 'tray-icon.ico'] : ['tray-icon.png']);
  return image.isEmpty() ? appIcon(roots).resize({ width: 32, height: 32, quality: 'best' }) : image;
}
