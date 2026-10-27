const { spawnSync } = require('node:child_process');
const path = require('node:path');
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
const result = spawnSync(require('../electron/node_modules/electron'), [path.join(__dirname, '../electron/tests/local-access-native.cjs')], {
  cwd: path.resolve(__dirname, '..'), env, windowsHide: true, stdio: 'inherit', timeout: 40000,
});
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
