const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { json } = require('../scripts/versioning.cjs');
const { compareStableVersions, verifyReleaseTag, assertNewerThanPublished, releaseSigningConfig } = require('../scripts/release-policy.cjs');
const { checksumEntries, verifyReleaseBundle } = require('../scripts/verify-release-bundle.cjs');
const { spawnSync } = require('node:child_process');

function temp(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lymora-release-policy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
function write(root, name, data) {
  const file = path.join(root, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  return file;
}
function sha(file, algorithm = 'sha256', encoding = 'hex') { return crypto.createHash(algorithm).update(fs.readFileSync(file)).digest(encoding); }

test('release tags must match every version source and have versioned notes and changelog', t => {
  const root = temp(t);
  for (const name of ['package.json', 'frontend/package.json', 'electron/package.json']) write(root, name, json({ version: '2.4.0' }));
  for (const name of ['frontend/package-lock.json', 'electron/package-lock.json']) write(root, name, json({ version: '2.4.0', packages: { '': { version: '2.4.0' } } }));
  write(root, 'docs/releases/2.4.0.md', '# Release notes\n- Fixes\n\n## Known issues\n- None\n');
  write(root, 'CHANGELOG.md', '# Changelog\n\n## [2.4.0] - 2026-11-24\n');
  assert.equal(verifyReleaseTag(root, 'v2.4.0'), '2.4.0');
  assert.throws(() => verifyReleaseTag(root, 'v2.4.1'), /match every authoritative/);
  assert.throws(() => verifyReleaseTag(root, '2.4.0'), /vMAJOR/);
  fs.rmSync(path.join(root, 'docs/releases/2.4.0.md'));
  assert.throws(() => verifyReleaseTag(root, 'v2.4.0'), /Missing release notes/);
  write(root, 'docs/releases/2.4.0.md', '# Release notes\n- Fixes\n');
  assert.throws(() => verifyReleaseTag(root, 'v2.4.0'), /Known issues section/);
});

test('stable versions use numeric SemVer order and refuse publishing an old or equal version', () => {
  assert.equal(compareStableVersions('1.10.0', '1.9.9'), 1);
  assert.equal(compareStableVersions('1.2.3', '1.2.3'), 0);
  assert.equal(compareStableVersions('1.2.2', '1.2.3'), -1);
  assert.throws(() => assertNewerThanPublished('1.2.3', '1.2.3'), /Refusing to publish/);
  assert.throws(() => assertNewerThanPublished('1.2.2', '1.2.3'), /Refusing to publish/);
  assert.doesNotThrow(() => assertNewerThanPublished('1.10.0', '1.9.9'));
});

test('release workflow tag gate rejects current/older public versions', () => {
  const script = path.join(__dirname, '../scripts/check-release-version.cjs');
  assert.equal(spawnSync(process.execPath, [script, 'v1.10.0', 'v1.9.9']).status, 0);
  assert.notEqual(spawnSync(process.execPath, [script, 'v1.9.9', 'v1.10.0']).status, 0);
  assert.notEqual(spawnSync(process.execPath, [script, 'v1.10.0', 'v1.10.0']).status, 0);
});

test('stable Windows releases require signing secrets and pin the expected publisher', () => {
  assert.deepEqual(releaseSigningConfig({ channel: 'development' }, {}), {});
  assert.throws(() => releaseSigningConfig({ channel: 'release' }, {}), /WIN_CSC_LINK/);
  assert.deepEqual(releaseSigningConfig({ channel: 'release' }, { WIN_CSC_LINK: 'cert.pfx', WIN_CSC_KEY_PASSWORD: 'secret', LYMORA_WINDOWS_PUBLISHER_NAME: 'CN=Lymora' }), { forceCodeSigning: true, publisherName: 'CN=Lymora' });
});

test('release bundle validator checks tag, cleanliness, Authenticode attestation, feed, file size and exact hashes', t => {
  const root = temp(t), version = '1.2.3', installer = `Lymora-LAN-Setup-${version}-build.007-x64.exe`;
  const bytes = Buffer.from('signed installer fixture');
  const exe = write(root, installer, bytes);
  write(root, `${installer}.blockmap`, 'blockmap');
  const notes = write(root, 'RELEASE_NOTES.md', '- Verified release note.\n');
  const manifest = `version: ${version}\nfiles:\n  - url: ${installer}\n    sha512: ${sha(exe, 'sha512', 'base64')}\n    size: ${bytes.length}\npath: ${installer}\nsha512: ${sha(exe, 'sha512', 'base64')}\n`;
  const latest = write(root, 'latest.yml', manifest);
  const names = [installer, `${installer}.blockmap`, 'latest.yml', 'RELEASE_NOTES.md'];
  write(root, 'SHA256SUMS.txt', names.map(name => `${sha(path.join(root, name))}  ${name}`).join('\n') + '\n');
  write(root, 'build-info.json', json({ version, buildLabel: '007', channel: 'release', dirty: false, platform: 'win', arch: 'x64', target: 'nsis', authenticodeSigned: true, windowsPublisher: 'CN=Lymora', artifacts: [{ name: installer, bytes: bytes.length, sha256: sha(exe) }] }));
  assert.equal(fs.existsSync(notes), true);
  assert.equal(fs.existsSync(latest), true);
  assert.deepEqual(verifyReleaseBundle(root, `v${version}`), { version, installer, bytes: bytes.length, sha256: sha(exe), sha512: sha(exe, 'sha512', 'base64'), publisher: 'CN=Lymora' });
  assert.throws(() => verifyReleaseBundle(root, 'v1.2.4'), /does not match tag/);
  const info = JSON.parse(fs.readFileSync(path.join(root, 'build-info.json'))); info.dirty = true;
  fs.writeFileSync(path.join(root, 'build-info.json'), json(info));
  assert.throws(() => verifyReleaseBundle(root, `v${version}`), /dirty build/);
});

test('checksum manifest rejects malformed or duplicate names', () => {
  assert.throws(() => checksumEntries('not a checksum\n'), /Malformed/);
  assert.throws(() => checksumEntries(`${'a'.repeat(64)}  setup.exe\n${'b'.repeat(64)}  setup.exe\n`), /duplicate/);
});
