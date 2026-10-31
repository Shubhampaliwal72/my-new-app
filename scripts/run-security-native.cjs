const { spawnSync } = require('node:child_process');
const path = require('node:path');
const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
env.LYMORA_SECURITY_TEST_DIR = path.resolve(__dirname, '../.codex-backup/security-native-' + Date.now());
for (let launch = 0; launch < 2; launch++) {
  const result = spawnSync(require('../electron/node_modules/electron'), [path.resolve(__dirname, '../electron/tests/security-native.cjs')], { env, windowsHide: true, stdio: 'inherit', timeout: 20000 });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
