// Run with Electron; no window is created and source PNGs are never overwritten.
const { app, nativeImage } = require('electron');
const fs = require('node:fs'), path = require('node:path');
const root = path.resolve(__dirname, '../..'), resources = path.join(root, 'electron/resources');
const helperData=path.join(root,'.codex-backup/icon-builder');fs.mkdirSync(helperData,{recursive:true});app.setPath('userData',helperData);
function ico(entries) {
  const header = Buffer.alloc(6 + entries.length * 16); header.writeUInt16LE(1, 2); header.writeUInt16LE(entries.length, 4);
  let offset = header.length;
  entries.forEach(({ size, png }, index) => { const at = 6 + index * 16; header[at] = size === 256 ? 0 : size; header[at + 1] = header[at]; header.writeUInt16LE(1, at + 4); header.writeUInt16LE(32, at + 6); header.writeUInt32LE(png.length, at + 8); header.writeUInt32LE(offset, at + 12); offset += png.length; });
  return Buffer.concat([header, ...entries.map(entry => entry.png)]);
}
function derive(name, sizes, source) {
  const entries = sizes.map(size => { const image = nativeImage.createFromPath(path.join(resources, source(size))); if (image.isEmpty()) throw new Error('Invalid icon source'); return { size, png: image.resize({ width: size, height: size, quality: 'best' }).toPNG() }; });
  const data = ico(entries); fs.writeFileSync(path.join(resources, name), data); return data;
}
app.whenReady().then(()=>{
const application = derive('icon.ico', [16, 20, 24, 32, 48, 64, 128, 256], () => 'icon.png');
derive('tray-icon.ico', [16, 20, 24, 32, 40, 48, 64], size => size > 32 ? 'tray-icon@2x.png' : 'tray-icon.png');
const publicDir = path.join(root, 'frontend/public'); fs.mkdirSync(publicDir, { recursive: true }); fs.writeFileSync(path.join(publicDir, 'favicon.ico'), application);
console.log('Derived app/tray ICO variants and favicon from the supplied PNGs.');
app.exit(0);
}).catch(error=>{console.error(error);app.exit(1)});
