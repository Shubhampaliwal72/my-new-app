const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
for (const relative of ['frontend/dist', 'electron/dist']) {
  const target = path.resolve(root, relative);
  if (!target.startsWith(root + path.sep)) throw new Error('Invalid build path');
  fs.rmSync(target, {recursive:true, force:true});
}
