const fs = require('fs');
const path = require('path');
const root = fs.realpathSync(path.resolve(__dirname, '..'));
const target = path.resolve(root, 'electron', 'dist-installer');
if (target !== path.join(root, 'electron', 'dist-installer')) throw new Error('Unexpected installer output path');
if (fs.existsSync(target)) {
  if (fs.lstatSync(target).isSymbolicLink()) throw new Error('Installer output must not be a symlink or junction');
  const resolved = fs.realpathSync(target);
  if (resolved !== target) throw new Error('Installer output resolves outside the expected directory');
  fs.rmSync(target, {recursive: true, force: true});
}
console.log('Installer output cleared:', target);
