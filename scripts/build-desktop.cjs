const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const { currentVersion, bump, releaseChanges } = require('./versioning.cjs');
const { acquireLock, recover, nextBuild, archivedBuilds, publish, within } = require('./build-state.cjs');
const { executePipeline, recordArtifacts } = require('./desktop-pipeline.cjs');

function parseOptions(args) {
  const options = { platform: 'win', target: 'nsis', skipInstall: false, dryRun: false, releaseTag: null, testing: false };
  for (let index = 0; index < args.length; index++) {
    const name = args[index];
    if (name === '--skip-install') options.skipInstall = true;
    else if (name === '--dry-run') options.dryRun = true;
    else if (name === '--testing') options.testing = true;
    else if (['--release', '--release-tag', '--notes-file', '--target', '--platform'].includes(name)) {
      const value = args[++index];
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${name}.`);
      options[{ '--release': 'release', '--release-tag': 'releaseTag', '--notes-file': 'notesFile', '--target': 'target', '--platform': 'platform' }[name]] = value;
    } else if (name === '--publish' && args[++index] === 'never') { /* Old build command compatibility. */ }
    else throw new Error(`Unknown build argument: ${name}`);
  }
  if (!['nsis', 'portable', 'dir'].includes(options.target)) throw new Error('Target must be nsis, portable, or dir.');
  if (!['win', 'mac', 'linux'].includes(options.platform)) throw new Error('Platform must be win, mac, or linux.');
  if (options.platform !== 'win' && options.target === 'portable') throw new Error('Portable target requires Windows.');
  if (options.release && !options.notesFile) throw new Error('Releases require --notes-file with actual release notes.');
  if (!options.release && options.notesFile) throw new Error('--notes-file requires a release.');
  if (options.release && options.releaseTag) throw new Error('Choose either a staged release bump or a versioned release tag.');
  if (options.testing && (options.release || options.releaseTag || options.notesFile)) throw new Error('Unsigned testing builds cannot use stable release options.');
  if (options.testing && (options.platform !== 'win' || options.target !== 'nsis')) throw new Error('Unsigned testing builds support only the Windows NSIS installer.');
  return options;
}

async function runBuild(root, options, pipeline = executePipeline) {
  root = fs.realpathSync(root);
  const unlock = acquireLock(root);
  try {
    recover(root);
    const previousVersion = currentVersion(root);
    const version = options.release ? bump(previousVersion, options.release) : previousVersion;
    const isTaggedRelease = Boolean(options.releaseTag);
    if (isTaggedRelease) require('./release-policy.cjs').verifyReleaseTag(root, options.releaseTag);
    if ((options.release || isTaggedRelease) && archivedBuilds(root).some(info => info.channel === 'release' && info.version === version)) throw new Error(`Release ${version} already exists.`);
    const notes = options.release ? fs.readFileSync(path.resolve(root, options.notesFile), 'utf8') : isTaggedRelease ? fs.readFileSync(path.join(root, 'docs/releases', `${version}.md`), 'utf8') : '';
    const changes = options.release ? releaseChanges(root, version, notes) : [];
    const buildNumber = nextBuild(root);
    const buildLabel = String(buildNumber).padStart(3, '0');
    const channel = options.release || isTaggedRelease ? 'release' : options.testing ? 'testing' : 'development';
    const destination = within(root, `electron/dist-installer/${channel}/${version}/build-${buildLabel}`);
    if (fs.existsSync(destination)) throw new Error(`Refusing to overwrite ${destination}`);
    console.log(`${channel}: ${previousVersion}${version !== previousVersion ? ' → ' + version : ''} · Build ${buildLabel}\nOutput: ${destination}`);
    if (options.dryRun) {
      console.log(`Preview only. Files updated after a successful release: ${changes.map(change => change.name).join(', ') || 'none'}`);
      return { version, buildNumber, destination, dryRun: true };
    }
    const id = crypto.randomUUID();
    const attempt = within(root, `.build/attempts/${id}`);
    fs.mkdirSync(attempt, { recursive: true });
    let commit = null, dirty = true;
    try {
      commit = cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      dirty = Boolean(cp.execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim());
    } catch { /* Tests/exports may have no Git repository; no invented commit. */ }
    const platform = options.platform || 'win';
    const arch = platform === 'win' ? 'x64' : process.arch;
    const info = { id, version, buildNumber, buildLabel, channel, releaseNotes: notes, windowsPublisher: channel === 'release' ? process.env.LYMORA_WINDOWS_PUBLISHER_NAME?.trim() : null, authenticodeSigned: channel === 'release' && platform === 'win', windowsVersion: `${version}.${buildNumber}`, builtAt: new Date().toISOString(), commit, dirty, target: options.target, platform, arch };
    try {
      const output = await pipeline({ root, attempt, info, changes, options });
      recordArtifacts(output, info);
      publish(root, output, destination, info, changes);
      console.log(`\nBUILD SUCCESSFUL: ${destination}\nVersion ${version} · Build ${buildLabel}`);
      return { ...info, destination };
    } catch (error) {
      console.error(fs.existsSync(destination) ? `Verified archive is published; finalization needs recovery. Attempt: ${attempt}` : `Build failed. No new number allocated. Attempt files/logs: ${attempt}`);
      throw error;
    }
  } finally { unlock(); }
}

if (require.main === module) {
  Promise.resolve().then(() => runBuild(path.resolve(__dirname, '..'), parseOptions(process.argv.slice(2)))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
module.exports = { parseOptions, runBuild };
