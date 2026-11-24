const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const { atomicWrite, within } = require('./build-state.cjs');
const { json, currentVersion } = require('./versioning.cjs');
const { matchesExecutable } = require('./pe-content.cjs');

function command(executable, args, cwd, env, log) {
  console.log(`\n> ${path.basename(executable)} ${args.join(' ')}`);
  const result = cp.spawnSync(executable, args, { cwd, env, windowsHide: true, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const output = (result.stdout || '') + (result.stderr || '');
  fs.appendFileSync(log, `\n> ${path.basename(executable)} ${args.join(' ')}\n${output}`);
  if (output) process.stdout.write(output);
  if (result.error || result.status !== 0) throw new Error(result.error?.message || `Command failed with exit code ${result.status}. See ${log}`);
}

function npmCli() {
  const candidate = process.env.npm_execpath || path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
  if (!fs.existsSync(candidate) || !/\.(?:c?js)$/.test(candidate)) throw new Error('npm CLI not found. Run this build with npm run build:desktop.');
  return candidate;
}

const SIGNING_ENVIRONMENT_KEYS = [
  'CSC_LINK', 'CSC_KEY_PASSWORD', 'CSC_NAME', 'CSC_INSTALLER_LINK', 'CSC_INSTALLER_KEY_PASSWORD', 'CSC_INSTALLER_NAME',
  'WIN_CSC_LINK', 'WIN_CSC_KEY_PASSWORD', 'WIN_CSC_NAME', 'WIN_CSC_INSTALLER_LINK', 'WIN_CSC_INSTALLER_KEY_PASSWORD', 'WIN_CSC_INSTALLER_NAME',
];

function buildEnvironment(base, info, context, root) {
  const env = { ...base, LYMORA_BUILD_CONTEXT: context, LYMORA_TARGET_PLATFORM: info.platform, LYMORA_TARGET_ARCH: info.arch };
  for (const name of ['CSC_LINK', 'WIN_CSC_LINK']) {
    if (env[name] && fs.existsSync(path.resolve(root, 'electron', env[name]))) env[name] = path.resolve(root, 'electron', env[name]);
  }
  if (info.channel === 'testing') {
    // Testing packages must remain unsigned even if a developer has local signing configured.
    for (const name of SIGNING_ENVIRONMENT_KEYS) delete env[name];
    env.CSC_IDENTITY_AUTO_DISCOVERY = 'false';
  }
  return env;
}

function prepareWorkspace(root, attempt, skipInstall) {
  const log = path.join(attempt, 'build.log');
  if (!skipInstall) {
    for (const name of ['frontend', 'electron']) command(process.execPath, [npmCli(), 'ci', '--prefix', name], root, process.env, log);
  }
  const workspace = path.join(attempt, 'source');
  fs.mkdirSync(workspace);
  const files = cp.execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, maxBuffer: 32 * 1024 * 1024 }).toString().split('\0').filter(Boolean);
  for (const name of new Set(files)) {
    const source = within(root, name);
    if (!fs.existsSync(source)) continue; // A deletion in the working tree is part of the snapshot.
    if (!fs.statSync(source).isFile()) throw new Error(`Unsupported source entry: ${name}`);
    const destination = within(workspace, name);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(source, destination);
  }
  // Preserve local build configuration even when Git ignores it. Never log its contents.
  for (const name of ['frontend/.env', 'frontend/.env.local', 'frontend/.env.production', 'frontend/.env.production.local', 'electron/electron-builder.env']) {
    const source = within(root, name);
    if (fs.existsSync(source)) fs.copyFileSync(source, within(workspace, name));
  }
  for (const name of ['frontend', 'electron']) {
    const dependencies = path.join(root, name, 'node_modules');
    if (!fs.existsSync(dependencies)) throw new Error(`Missing ${name} dependencies. Run without --skip-install.`);
    fs.symlinkSync(dependencies, path.join(workspace, name, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  }
  return workspace;
}

function verifyOutput(workspace, output, info, target) {
  const requireElectron = createRequire(path.join(workspace, 'electron/package.json'));
  const asar = requireElectron('@electron/asar');
  const productName = JSON.parse(fs.readFileSync(path.join(workspace, 'backend-go/app-config.json'), 'utf8')).name;
  const platform = info.platform || 'win';
  const unpacked = path.join(output, platform === 'mac' ? (info.arch === 'arm64' ? 'mac-arm64' : 'mac') : platform === 'linux' ? `linux${info.arch === 'arm64' ? '-arm64' : ''}-unpacked` : 'win-unpacked');
  const resources = platform === 'mac' ? path.join(unpacked, `${productName}.app/Contents/Resources`) : path.join(unpacked, 'resources');
  if (info.channel === 'testing' && fs.existsSync(path.join(resources, 'app-update.yml'))) throw new Error('Testing package contains a stable updater configuration.');
  const packaged = JSON.parse(asar.extractFile(path.join(resources, 'app.asar'), 'package.json').toString());
  if (packaged.version !== info.version || JSON.stringify(packaged.lymoraBuild) !== JSON.stringify(info)) {
    throw new Error('Packaged version/build metadata does not match this attempt.');
  }
  if (!fs.existsSync(path.join(resources, 'frontend/index.html'))) throw new Error('Packaged frontend is missing.');
  const expectedAppConfig = JSON.parse(fs.readFileSync(path.join(workspace, 'backend-go/app-config.json'), 'utf8'));
  const packagedAppConfig = JSON.parse(fs.readFileSync(path.join(resources, 'app-config.json'), 'utf8'));
  if (packagedAppConfig.licensePublicKey !== expectedAppConfig.licensePublicKey) throw new Error('Packaged license verification key does not match the trusted application config.');
  const binaryName = platform === 'win' ? 'messenger-backend.exe' : 'messenger-backend';
  const expectedBackend = fs.readFileSync(path.join(workspace, 'electron/resources/backend', binaryName));
  const actualBackend = fs.readFileSync(path.join(resources, 'backend', binaryName));
  if (!matchesExecutable(expectedBackend, actualBackend, platform === 'win')) throw new Error('Packaged backend code differs from the verified backend.');
  if (target !== 'dir' && platform === 'win') {
    const installers = fs.readdirSync(output).filter(name => name.endsWith('.exe'));
    if (installers.length !== 1 || !installers[0].includes(`${info.version}-build.${info.buildLabel}`)) throw new Error('Missing or incorrectly named installer.');
    // Inspect real Windows version resources without launching the executable.
    const files = [path.join(output, installers[0]), path.join(unpacked, `${productName}.exe`)];
    for (const [index, file] of files.entries()) {
      const env = { ...process.env, LYMORA_VERIFY_EXE: file };
      const expression = '[System.Diagnostics.FileVersionInfo]::GetVersionInfo($env:LYMORA_VERIFY_EXE) | Select-Object FileVersion,ProductVersion,FileDescription | ConvertTo-Json -Compress';
      const versions = JSON.parse(cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', expression], { env, encoding: 'utf8', windowsHide: true }));
      const productVersion = index === 0 ? info.version : info.windowsVersion;
      if (versions.FileVersion !== info.windowsVersion || versions.ProductVersion !== productVersion) throw new Error(`Incorrect Windows version resources in ${file}: ${JSON.stringify(versions)}`);
      if (index === 1 && versions.FileDescription !== productName) throw new Error(`Unexpected Task Manager name: ${versions.FileDescription}`);
    }
    if (info.channel === 'release') {
      if (process.env.LYMORA_WINDOWS_PUBLISHER_NAME !== info.windowsPublisher) throw new Error('The release signing publisher does not match the verified build metadata.');
      for (const file of files) {
        const env = { ...process.env, LYMORA_VERIFY_EXE: file, LYMORA_EXPECTED_PUBLISHER: info.windowsPublisher };
        const expression = '$sig=Get-AuthenticodeSignature -LiteralPath $env:LYMORA_VERIFY_EXE; if ($sig.Status -ne \'Valid\') { throw \'Authenticode signature is not valid\' }; if ($sig.SignerCertificate.Subject -ne $env:LYMORA_EXPECTED_PUBLISHER) { throw \'Unexpected Authenticode publisher\' }; [pscustomobject]@{status=$sig.Status.ToString();subject=$sig.SignerCertificate.Subject}|ConvertTo-Json -Compress';
        const signature = JSON.parse(cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', expression], { env, encoding: 'utf8', windowsHide: true }));
        if (signature.status !== 'Valid' || signature.subject !== info.windowsPublisher) throw new Error(`Untrusted Windows publisher on ${path.basename(file)}.`);
      }
    }
    if (info.channel === 'testing') {
      for (const file of files) {
        const env = { ...process.env, LYMORA_VERIFY_EXE: file };
        const expression = '$sig=Get-AuthenticodeSignature -LiteralPath $env:LYMORA_VERIFY_EXE; if ($sig.Status -ne \'NotSigned\') { throw \'Testing installer unexpectedly has an Authenticode signature\' }; [pscustomobject]@{status=$sig.Status.ToString()}|ConvertTo-Json -Compress';
        const signature = JSON.parse(cp.execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', expression], { env, encoding: 'utf8', windowsHide: true }));
        if (signature.status !== 'NotSigned') throw new Error(`Testing build must be unsigned: ${path.basename(file)}.`);
      }
    }
  }
  if (target !== 'dir' && platform !== 'win') {
    const installers = fs.readdirSync(output).filter(name => /\.(dmg|zip|AppImage|deb)$/.test(name));
    if (!installers.length || installers.some(name => !name.includes(`${info.version}-build.${info.buildLabel}`))) throw new Error('Missing or incorrectly named platform artifacts.');
  }
}

async function executePipeline({ root, attempt, info, changes, options }) {
  const hosts = { win: 'win32', mac: 'darwin', linux: 'linux' };
  if (process.platform !== hosts[info.platform]) throw new Error(`Build ${info.platform} artifacts on a ${hosts[info.platform]} host so native icon/signing tools run correctly.`);
  const workspace = prepareWorkspace(root, attempt, options.skipInstall);
  for (const change of changes) {
    const file = within(workspace, change.name);
    atomicWrite(file, change.after);
  }
  if (currentVersion(workspace) !== info.version) throw new Error('Staged package versions do not match.');
  const output = path.join(attempt, 'output');
  const context = path.join(attempt, 'context.json');
  atomicWrite(context, json({ info, output }));
  // Match electron-builder's existing env-file behavior before resolving relative certificates.
  const requireElectron = createRequire(path.join(root, 'electron/package.json'));
  await requireElectron('app-builder-lib/out/util/config/load').loadEnv(path.join(root, 'electron/electron-builder.env'));
  const env = buildEnvironment(process.env, info, context, root);
  const log = path.join(attempt, 'build.log');
  const node = (script, args = []) => command(process.execPath, [path.join(workspace, script), ...args], workspace, env, log);
  const npm = (prefix, script) => command(process.execPath, [npmCli(), '--prefix', prefix, 'run', script], workspace, env, log);
  // Icon generation also produces the favicon, so it must precede frontend hashing.
  npm('electron', 'build:icons');
  npm('frontend', 'lint');
  npm('frontend', 'build');
  node('scripts/build-backend.cjs');
  node('scripts/stage-backend.cjs');
  node('electron/node_modules/typescript/bin/tsc', ['--project', path.join(workspace, 'electron/tsconfig.json')]);
  node('electron/scripts/verify-packaging.cjs');
  const args = ['--config', path.join(workspace, 'electron/electron-builder.cjs'), `--${info.platform}`];
  if (options.target !== 'dir' && info.platform === 'win') args.push(options.target);
  args.push(`--${info.arch}`, '--publish', 'never');
  if (options.target === 'dir') args.push('--dir');
  command(process.execPath, [path.join(workspace, 'electron/node_modules/electron-builder/cli.js'), ...args], path.join(workspace, 'electron'), env, log);
  verifyOutput(workspace, output, info, options.target);
  if (info.channel === 'testing') {
    // Do not leave a stable updater configuration inside a test package.
    for (const file of [path.join(output, 'latest.yml'), path.join(output, 'win-unpacked/resources/app-update.yml')]) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
    fs.writeFileSync(path.join(output, 'TESTING-ONLY.txt'), 'UNSIGNED LYMORA TESTING BUILD\nFor private LAN testing only. Not a stable release. Do not upload to lymora.in or use as an updater release.\n');
  }
  const helper = path.join(workspace, 'fix-firewall.bat');
  if (fs.existsSync(helper) && info.platform === 'win') {
    fs.copyFileSync(helper, path.join(output, 'fix-firewall.bat'));
    fs.copyFileSync(helper, path.join(output, 'win-unpacked/fix-firewall.bat'));
  }
  if (changes.length) fs.copyFileSync(path.join(workspace, 'CHANGELOG.md'), path.join(output, 'CHANGELOG.md'));
  if (info.channel === 'release') fs.writeFileSync(path.join(output, 'RELEASE_NOTES.md'), info.releaseNotes);
  return output;
}

function recordArtifacts(output, info) {
  const artifacts = [];
  const symlinks = [];
  function walk(relative) {
    for (const entry of fs.readdirSync(path.join(output, relative), { withFileTypes: true })) {
      const name = path.posix.join(relative, entry.name);
      if (entry.isSymbolicLink()) {
        const file = path.join(output, name);
        if (!fs.realpathSync(file).startsWith(output + path.sep)) throw new Error('Artifact symlink escapes the output directory.');
        symlinks.push({ name, target: fs.readlinkSync(file) });
      } else if (entry.isDirectory()) walk(name);
      else {
        const file = path.join(output, name);
        const hash = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
        artifacts.push({ name, bytes: fs.statSync(file).size, sha256: hash });
      }
    }
  }
  walk('');
  if (!artifacts.length) throw new Error('Packaging produced no artifacts.');
  atomicWrite(path.join(output, 'build-info.json'), json({ ...info, artifacts, symlinks }));
  const shipped = artifacts.filter(item => !item.name.includes('/') && (item.name.endsWith('.exe') || item.name.endsWith('.blockmap') || item.name === 'latest.yml' || item.name === 'RELEASE_NOTES.md' || item.name === 'fix-firewall.bat' || item.name === 'TESTING-ONLY.txt'));
  if (info.channel === 'release' && info.platform === 'win' && (!shipped.some(item => item.name.endsWith('.exe')) || !shipped.some(item => item.name === 'latest.yml'))) throw new Error('Release checksum manifest requires the installer and latest.yml.');
  atomicWrite(path.join(output, 'SHA256SUMS.txt'), shipped.map(item => `${item.sha256}  ${item.name}`).join('\n') + '\n');
}

module.exports = { executePipeline, prepareWorkspace, verifyOutput, recordArtifacts, buildEnvironment };
