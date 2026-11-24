const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { currentVersion, bump, releaseChanges, json } = require('../scripts/versioning.cjs');
const { acquireLock, nextBuild, publish, recover, atomicWrite, within } = require('../scripts/build-state.cjs');
const { runBuild, parseOptions } = require('../scripts/build-desktop.cjs');
const { matchesExecutable } = require('../scripts/pe-content.cjs');

function fixture(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'lymora-versioning-')));
  for (const name of ['package.json', 'frontend/package.json', 'electron/package.json']) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), json({ name: name.split('/')[0], version: '1.0.0' }));
  }
  for (const name of ['frontend/package-lock.json', 'electron/package-lock.json']) {
    fs.writeFileSync(path.join(root, name), json({ version: '1.0.0', lockfileVersion: 3, packages: { '': { version: '1.0.0' }, 'node_modules/example': { version: '2.3.4' } } }));
  }
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

const defaults = { target: 'nsis', skipInstall: true, dryRun: false };
async function fakePipeline({ attempt, info, changes }) {
  // Transaction tests inject an artifact producer; real NSIS validation is checked separately.
  const output = path.join(attempt, 'output');
  fs.mkdirSync(output);
  const prefix = info.channel === 'release' ? 'Lymora-LAN-Setup' : info.channel === 'testing' ? 'Lymora-LAN-TESTING-Setup' : 'Lymora';
  const installer = `${prefix}-${info.version}-build.${info.buildLabel}-x64.exe`;
  const bytes = Buffer.from('test artifact');
  fs.writeFileSync(path.join(output, installer), bytes);
  if (info.channel === 'release') {
    const crypto = require('node:crypto');
    const sha512 = crypto.createHash('sha512').update(bytes).digest('base64');
    fs.writeFileSync(path.join(output, 'latest.yml'), `version: ${info.version}\nfiles:\n  - url: ${installer}\n    sha512: ${sha512}\n    size: ${bytes.length}\npath: ${installer}\nsha512: ${sha512}\n`);
    fs.writeFileSync(path.join(output, 'RELEASE_NOTES.md'), info.releaseNotes);
  }
  if (changes.length) fs.writeFileSync(path.join(output, 'CHANGELOG.md'), changes.find(change => change.name === 'CHANGELOG.md').after);
  return output;
}

test('stable SemVer bumps reset the correct components and reject invalid/overflow versions', () => {
  assert.equal(bump('1.2.3', 'patch'), '1.2.4');
  assert.equal(bump('1.2.3', 'minor'), '1.3.0');
  assert.equal(bump('1.2.3', 'major'), '2.0.0');
  for (const value of ['01.2.3', '1.2', '1.2.3+4', '1.2.3-beta', '65536.0.0']) assert.throws(() => bump(value, 'patch'));
  assert.throws(() => bump('1.0.0', 'automatic'));
  assert.throws(() => bump('1.0.65535', 'patch'));
});

test('unsigned testing builds are explicitly opt-in and cannot be combined with stable release options', () => {
  assert.equal(parseOptions(['--testing']).testing, true);
  assert.throws(() => parseOptions(['--testing', '--release-tag', 'v1.0.2']), /cannot use stable release options/);
  assert.throws(() => parseOptions(['--testing', '--release', 'patch', '--notes-file', 'notes.md']), /cannot use stable release options/);
  assert.throws(() => parseOptions(['--testing', '--target', 'dir']), /only the Windows NSIS installer/);
  assert.throws(() => parseOptions(['--testing', '--platform', 'linux']), /only the Windows NSIS installer/);
});

test('testing builds use an isolated unsigned channel and never touch stable release metadata', async t => {
  const root = fixture(t);
  const result = await runBuild(root, { ...defaults, testing: true }, fakePipeline);
  assert.equal(result.channel, 'testing');
  assert.equal(result.authenticodeSigned, false);
  assert.equal(result.windowsPublisher, null);
  assert.equal(path.basename(result.destination), 'build-001');
  assert.equal(result.destination.includes(`${path.sep}testing${path.sep}`), true);
  const archive = JSON.parse(fs.readFileSync(path.join(result.destination, 'build-info.json'), 'utf8'));
  assert.equal(archive.channel, 'testing');
  assert.equal(archive.authenticodeSigned, false);
  assert.equal(fs.existsSync(path.join(root, 'CHANGELOG.md')), false);
});

test('version drift is rejected in packages and both lockfile version fields', t => {
  const root = fixture(t);
  assert.equal(currentVersion(root), '1.0.0');
  const file = path.join(root, 'frontend/package-lock.json');
  const lock = JSON.parse(fs.readFileSync(file));
  lock.packages[''].version = '0.1.0';
  fs.writeFileSync(file, json(lock));
  assert.throws(() => currentVersion(root), /Version drift/);
});

test('development builds start at 001, increment, preserve artifacts and public metadata', async t => {
  const root = fixture(t);
  const before = fs.readFileSync(path.join(root, 'package.json'), 'utf8');
  const first = await runBuild(root, defaults, fakePipeline);
  const second = await runBuild(root, defaults, fakePipeline);
  assert.equal(first.buildLabel, '001');
  assert.equal(second.buildLabel, '002');
  assert.equal(currentVersion(root), '1.0.0');
  assert.equal(fs.readFileSync(path.join(root, 'package.json'), 'utf8'), before);
  assert.ok(fs.existsSync(first.destination));
  assert.ok(fs.existsSync(second.destination));
  assert.ok(!fs.existsSync(path.join(root, 'CHANGELOG.md')));
  const manifest = JSON.parse(fs.readFileSync(path.join(first.destination, 'build-info.json')));
  assert.equal(manifest.windowsVersion, '1.0.0.1');
  assert.match(manifest.artifacts[0].sha256, /^[a-f0-9]{64}$/);
  fs.unlinkSync(path.join(root, '.build/state.json'));
  assert.equal(nextBuild(root), 3, 'Archive manifests recover a missing local counter.');
});

for (const phase of ['compile', 'package', 'sign', 'validate']) {
  test(`a ${phase} failure consumes no number and changes no release metadata`, async t => {
    const root = fixture(t);
    fs.writeFileSync(path.join(root, 'notes.md'), '- A real release change.\n');
    const before = currentVersion(root);
    await assert.rejects(runBuild(root, { ...defaults, release: 'patch', notesFile: 'notes.md' }, async () => { throw new Error(`${phase} failed`); }), new RegExp(phase));
    assert.equal(nextBuild(root), 1);
    assert.equal(currentVersion(root), before);
    assert.ok(!fs.existsSync(path.join(root, 'CHANGELOG.md')));
    assert.ok(!fs.existsSync(path.join(root, '.build/lock.json')));
  });
}

test('successful releases synchronize all version fields and add only release changelog entries', async t => {
  const root = fixture(t);
  fs.writeFileSync(path.join(root, 'notes.md'), '- Shared LAN groups.\n');
  const first = await runBuild(root, { ...defaults, release: 'patch', notesFile: 'notes.md' }, fakePipeline);
  assert.equal(first.version, '1.0.1');
  assert.equal(currentVersion(root), '1.0.1');
  const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
  assert.match(changelog, /## \[1\.0\.1\] - \d{4}-\d{2}-\d{2}/);
  assert.match(changelog, /Shared LAN groups/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'electron/package-lock.json'))).packages['node_modules/example'].version, '2.3.4');
  await runBuild(root, defaults, fakePipeline);
  assert.equal(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), changelog);
  await runBuild(root, { ...defaults, release: 'minor', notesFile: 'notes.md' }, fakePipeline);
  assert.equal(currentVersion(root), '1.1.0');
  const final = await runBuild(root, { ...defaults, release: 'major', notesFile: 'notes.md' }, fakePipeline);
  assert.equal(currentVersion(root), '2.0.0');
  assert.equal(final.buildNumber, 4);
  assert.ok(fs.existsSync(first.destination));
});

test('dry-run, empty notes and duplicate changelog entries do not allocate builds', async t => {
  const root = fixture(t);
  fs.writeFileSync(path.join(root, 'notes.md'), '- Release notes.');
  const preview = await runBuild(root, { ...defaults, release: 'patch', notesFile: 'notes.md', dryRun: true }, () => assert.fail('Dry-run must not build.'));
  assert.equal(preview.version, '1.0.1');
  assert.equal(currentVersion(root), '1.0.0');
  assert.equal(nextBuild(root), 1);
  assert.throws(() => releaseChanges(root, '1.0.1', '  '), /actual changes/);
  fs.writeFileSync(path.join(root, 'CHANGELOG.md'), '# Changelog\n\n## [1.0.1] - 2026-01-01\n');
  assert.throws(() => releaseChanges(root, '1.0.1', '- Change'), /already contains/);
});

test('exclusive lock blocks a second process and releases after a failed attempt', t => {
  const root = fixture(t);
  const unlock = acquireLock(root);
  assert.throws(() => acquireLock(root), /already holds the lock/);
  unlock();
  const second = acquireLock(root);
  second();
});

function transaction(root) {
  const info = { id: 'test', version: '1.0.1', buildNumber: 1, buildLabel: '001', channel: 'release' };
  const changes = releaseChanges(root, info.version, '- Release.');
  const output = path.join(root, '.build/attempts/test/output');
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'build-info.json'), json(info));
  return { info, changes, output, destination: path.join(root, 'electron/dist-installer/release/1.0.1/build-001') };
}

test('failure after applying metadata rolls everything back before publication', t => {
  const root = fixture(t), tx = transaction(root);
  assert.throws(() => publish(root, tx.output, tx.destination, tx.info, tx.changes, () => { throw new Error('Disk error before rename'); }), /Disk error/);
  assert.equal(currentVersion(root), '1.0.0');
  assert.ok(!fs.existsSync(path.join(root, 'CHANGELOG.md')));
  assert.equal(nextBuild(root), 1);
});

test('interruption after archive publication completes the transaction without reusing the number', t => {
  const root = fixture(t), tx = transaction(root);
  publish(root, tx.output, tx.destination, tx.info, tx.changes, phase => { if (phase === 'archive') throw new Error('Interrupted'); });
  assert.equal(currentVersion(root), '1.0.1');
  assert.equal(nextBuild(root), 2);
  assert.ok(!fs.existsSync(path.join(root, '.build/transaction.json')));
});

test('an interrupted unpublished transaction recovers on the next invocation', t => {
  const root = fixture(t), tx = transaction(root);
  atomicWrite(path.join(root, '.build/transaction.json'), json({ ...tx, destination: path.relative(root, tx.destination) }));
  atomicWrite(path.join(root, 'package.json'), tx.changes[0].after);
  assert.equal(recover(root), false);
  assert.equal(currentVersion(root), '1.0.0');
  assert.equal(nextBuild(root), 1);
});

test('archive collisions and concurrent version edits are rejected without overwriting user data', t => {
  const root = fixture(t), tx = transaction(root);
  fs.mkdirSync(tx.destination, { recursive: true });
  assert.throws(() => publish(root, tx.output, tx.destination, tx.info, tx.changes), /overwrite/);
  fs.rmdirSync(tx.destination);
  atomicWrite(path.join(root, 'package.json'), '{"version":"1.9.9"}\n');
  assert.throws(() => publish(root, tx.output, tx.destination, tx.info, tx.changes), /Concurrent edit/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'))).version, '1.9.9');
});

test('path escapes and symlinked archive/state directories are rejected', t => {
  const root = fixture(t);
  assert.throws(() => within(root, '../outside'), /Unsafe/);
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'lymora-outside-'));
  t.after(() => fs.rmSync(outside, { recursive: true, force: true }));
  fs.symlinkSync(outside, path.join(root, '.build'), process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => acquireLock(root), /symlink/);
});

test('CLI rejects implicit releases and unsupported arguments', () => {
  assert.equal(parseOptions(['--target', 'portable', '--skip-install']).target, 'portable');
  assert.throws(() => parseOptions(['--release', 'patch']), /notes-file/);
  assert.throws(() => parseOptions(['--target', 'oops']), /Target/);
  assert.throws(() => parseOptions(['--whatever']), /Unknown/);
  assert.equal(parseOptions(['--platform', 'linux']).platform, 'linux');
  assert.throws(() => parseOptions(['--platform', 'other']), /Platform/);
});

test('backend verification permits an Authenticode signature but rejects changes to compiled content', () => {
  const original = Buffer.alloc(512);
  original.writeUInt32LE(64, 0x3c);
  original.write('PE\0\0', 64, 'ascii');
  const optional = 64 + 24, security = optional + 112 + 32;
  original.writeUInt16LE(0x20b, optional);
  original.write('compiled backend', 400, 'ascii');
  const signed = Buffer.concat([original, Buffer.alloc(16)]);
  signed.writeUInt32LE(123, optional + 64);
  signed.writeUInt32LE(512, security);
  signed.writeUInt32LE(16, security + 4);
  signed.writeUInt32LE(16, 512);
  signed.writeUInt16LE(0x200, 516);
  signed.writeUInt16LE(2, 518);
  assert.ok(matchesExecutable(original, signed, true));
  assert.ok(!matchesExecutable(original, signed, false));
  const tampered = Buffer.from(signed); tampered[401] ^= 1;
  assert.ok(!matchesExecutable(original, tampered, true));
  assert.ok(!matchesExecutable(original, signed.subarray(0, signed.length - 1), true));
});

test('builder retains installer identity, icons, options and injects accurate version/build names', t => {
  const root = fixture(t);
  const context = path.join(root, 'context.json');
  const version = require('../electron/package.json').version;
  const windowsVersion = `${version}.1`;
  const info = { version, buildNumber: 1, buildLabel: '001', windowsVersion };
  fs.writeFileSync(context, json({ info, output: path.join(root, 'output') }));
  const previous = process.env.LYMORA_BUILD_CONTEXT;
  process.env.LYMORA_BUILD_CONTEXT = context;
  const file = require.resolve('../electron/electron-builder.cjs');
  delete require.cache[file];
  t.after(() => { delete require.cache[file]; if (previous === undefined) delete process.env.LYMORA_BUILD_CONTEXT; else process.env.LYMORA_BUILD_CONTEXT = previous; });
  const config = require(file);
  const base = require('../electron/package.json').build;
  assert.equal(config.appId, 'in.lymora.lan');
  assert.deepEqual(config.win, base.win);
  assert.deepEqual(config.mac, base.mac);
  assert.deepEqual(config.linux, base.linux);
  for (const key of Object.keys(base.nsis)) assert.deepEqual(config.nsis[key], base.nsis[key]);
  assert.equal(config.buildVersion, windowsVersion);
  assert.equal(config.buildNumber, '1');
  assert.match(config.nsis.artifactName, /Setup-\$\{version\}-build\.001/);
  assert.deepEqual(config.extraMetadata.lymoraBuild, info);
});
