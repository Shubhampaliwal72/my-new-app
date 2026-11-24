const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildEnvironment } = require('../scripts/desktop-pipeline.cjs');
const { releaseSigningConfig } = require('../scripts/release-policy.cjs');

test('testing build strips local code-signing configuration and disables identity discovery', () => {
  const input = {
    WIN_CSC_LINK: 'certificate.pfx', WIN_CSC_KEY_PASSWORD: 'secret', WIN_CSC_NAME: 'publisher',
    CSC_LINK: 'other.pfx', CSC_KEY_PASSWORD: 'secret', CSC_NAME: 'publisher',
    CSC_INSTALLER_LINK: 'installer.pfx', WIN_CSC_INSTALLER_LINK: 'installer-win.pfx',
    KEEP_ME: 'yes',
  };
  const info = { channel: 'testing', platform: 'win', arch: 'x64' };
  const env = buildEnvironment(input, info, 'context.json', 'D:\\repo');
  for (const name of ['WIN_CSC_LINK', 'WIN_CSC_KEY_PASSWORD', 'WIN_CSC_NAME', 'CSC_LINK', 'CSC_KEY_PASSWORD', 'CSC_NAME', 'CSC_INSTALLER_LINK', 'WIN_CSC_INSTALLER_LINK']) assert.equal(env[name], undefined);
  assert.equal(env.CSC_IDENTITY_AUTO_DISCOVERY, 'false');
  assert.equal(env.KEEP_ME, 'yes');
  assert.equal(input.WIN_CSC_LINK, 'certificate.pfx', 'caller environment is not mutated');
});

test('testing channel is never treated as a signed stable release', () => {
  assert.deepEqual(releaseSigningConfig({ channel: 'testing' }, {}), {});
  assert.throws(() => releaseSigningConfig({ channel: 'release' }, {}), /WIN_CSC_LINK/);
});

test('testing builds are gated out of the existing automatic updater', () => {
  const fs = require('node:fs');
  const main = fs.readFileSync(require.resolve('../electron/src/main.ts'), 'utf8');
  assert.match(main, /buildInfo\.channel === 'release'/);
});
