// Installer archives are permanent. Only attempt workspaces are disposable.
const fs = require('node:fs');
const path = require('node:path');
const { acquireLock, recover, within } = require('./build-state.cjs');
const root = fs.realpathSync(path.resolve(__dirname, '..'));
const unlock = acquireLock(root);
try {
  recover(root);
  const target = within(root, '.build/attempts');
  if (fs.existsSync(target)) fs.rmSync(target, { recursive: true });
  console.log('Temporary build attempts cleared. Installer archives and build counter preserved.');
} finally { unlock(); }
