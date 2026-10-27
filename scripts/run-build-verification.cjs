const cp = require('node:child_process');
const path = require('node:path');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const result = cp.spawnSync(require('../electron/node_modules/electron'), [path.join(__dirname, '../electron/tests/build-version.cjs')], {
  cwd: path.resolve(__dirname, '..'), env, stdio: 'inherit', windowsHide: true, timeout: 45000,
});
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
