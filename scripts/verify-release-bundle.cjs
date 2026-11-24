const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { verifyReleaseTag } = require('./release-policy.cjs');

function sha(file, algorithm, encoding = 'hex') { return crypto.createHash(algorithm).update(fs.readFileSync(file)).digest(encoding); }
function checksumEntries(text) {
  const entries = new Map();
  for (const line of text.split(/\r?\n/).filter(Boolean)) {
    const match = /^([a-f0-9]{64})  ([^\r\n]+)$/.exec(line);
    if (!match || entries.has(match[2])) throw new Error('Malformed or duplicate SHA256SUMS entry.');
    entries.set(match[2], match[1]);
  }
  return entries;
}

function verifyReleaseBundle(directory, tag) {
  const root = path.resolve(directory);
  const infoPath = path.join(root, 'build-info.json');
  const info = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
  const version = verifyReleaseTagFromBundle(tag, info.version);
  if (info.channel !== 'release' || info.dirty !== false) throw new Error('Refusing a non-release or dirty build artifact.');
  if (info.platform !== 'win' || info.arch !== 'x64' || info.target !== 'nsis') throw new Error('Stable distribution requires a Windows x64 NSIS installer.');
  if (info.authenticodeSigned !== true || typeof info.windowsPublisher !== 'string' || !info.windowsPublisher.trim()) throw new Error('Release bundle does not record verified Windows Authenticode signing.');
  const installers = fs.readdirSync(root).filter(name => /^Lymora-LAN-Setup-\d+\.\d+\.\d+-build\.\d{3}-x64\.exe$/.test(name));
  if (installers.length !== 1) throw new Error('Expected exactly one stable Windows setup EXE.');
  const installer = installers[0];
  if (!installer.startsWith(`Lymora-LAN-Setup-${version}-build.${info.buildLabel}-`)) throw new Error('Installer filename does not match release metadata.');
  const manifestText = fs.readFileSync(path.join(root, 'latest.yml'), 'utf8');
  const manifestVersion = /^version:\s*([^\s]+)\s*$/m.exec(manifestText)?.[1];
  const manifestUrl = /^\s+- url:\s*([^\s]+)\s*$/m.exec(manifestText)?.[1];
  const manifestSha512 = /^\s+sha512:\s*([^\s]+)\s*$/m.exec(manifestText)?.[1];
  const manifestSize = Number(/^\s+size:\s*(\d+)\s*$/m.exec(manifestText)?.[1]);
  const file = path.join(root, installer);
  const bytes = fs.statSync(file).size;
  if (manifestVersion !== version || manifestUrl !== installer || manifestSize !== bytes || manifestSha512 !== sha(file, 'sha512', 'base64')) throw new Error('latest.yml does not describe the exact installer bytes.');
  const expectedArtifacts = [installer, `${installer}.blockmap`, 'latest.yml', 'RELEASE_NOTES.md', 'fix-firewall.bat'];
  const checksums = checksumEntries(fs.readFileSync(path.join(root, 'SHA256SUMS.txt'), 'utf8'));
  for (const name of expectedArtifacts) {
    if (name === 'fix-firewall.bat' && !fs.existsSync(path.join(root, name))) continue;
    const filePath = path.join(root, name);
    if (!fs.existsSync(filePath) || checksums.get(name) !== sha(filePath, 'sha256')) throw new Error(`Missing or invalid release checksum for ${name}.`);
  }
  const builtRecord = info.artifacts?.find(item => item.name === installer);
  if (!builtRecord || builtRecord.bytes !== bytes || builtRecord.sha256 !== sha(file, 'sha256')) throw new Error('build-info.json does not match the installer.');
  if (!fs.existsSync(path.join(root, 'RELEASE_NOTES.md')) || !fs.readFileSync(path.join(root, 'RELEASE_NOTES.md'), 'utf8').trim()) throw new Error('Verified release notes are missing.');
  return { version, installer, bytes, sha256: sha(file, 'sha256'), sha512: manifestSha512, publisher: info.windowsPublisher };
}

function verifyReleaseTagFromBundle(tag, version) {
  if (tag !== `v${version}`) throw new Error(`Build version ${version} does not match tag ${tag}.`);
  return version;
}

if (require.main === module) {
  try { process.stdout.write(JSON.stringify(verifyReleaseBundle(process.argv[2], process.argv[3])) + '\n'); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}

module.exports = { checksumEntries, verifyReleaseBundle, verifyReleaseTagFromBundle };
