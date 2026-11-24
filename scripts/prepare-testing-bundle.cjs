const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function hash(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'); }
function prepareTestingBundle(source, destination) {
  const root = path.resolve(source), output = path.resolve(destination);
  if (output === root || output.startsWith(root + path.sep) || root.startsWith(output + path.sep)) throw new Error('Testing bundle paths must be separate directories.');
  if (fs.existsSync(output)) throw new Error('Testing artifact destination already exists; choose a new empty path.');
  const info = JSON.parse(fs.readFileSync(path.join(root, 'build-info.json'), 'utf8'));
  if (info.channel !== 'testing' || info.authenticodeSigned !== false || info.windowsPublisher !== null) throw new Error('Refusing a non-testing or signed build.');
  if (info.platform !== 'win' || info.arch !== 'x64' || info.target !== 'nsis' || info.dirty !== false) throw new Error('Testing distribution requires a clean Windows x64 NSIS build.');
  const installerPattern = new RegExp(`^Lymora-LAN-TESTING-Setup-${info.version.replaceAll('.', '\\.')}-build\\.${info.buildLabel}-x64\\.exe$`);
  const installers = fs.readdirSync(root).filter(name => installerPattern.test(name));
  if (installers.length !== 1) throw new Error('Expected exactly one clearly named unsigned testing installer.');
  if (fs.existsSync(path.join(root, 'latest.yml'))) throw new Error('Testing bundles must not contain an updater feed.');
  const marker = path.join(root, 'TESTING-ONLY.txt');
  if (!fs.existsSync(marker) || !/UNSIGNED LYMORA TESTING BUILD/.test(fs.readFileSync(marker, 'utf8'))) throw new Error('Testing-only warning marker is missing.');
  const installer = installers[0], installerFile = path.join(root, installer);
  const record = info.artifacts?.find(item => item.name === installer);
  if (!record || record.bytes !== fs.statSync(installerFile).size || record.sha256 !== hash(installerFile)) throw new Error('Installer bytes do not match build-info.json.');
  const oldChecksums = new Map();
  for (const line of fs.readFileSync(path.join(root, 'SHA256SUMS.txt'), 'utf8').split(/\r?\n/).filter(Boolean)) {
    const match = /^([a-f0-9]{64})  ([^\r\n]+)$/.exec(line);
    if (!match || oldChecksums.has(match[2])) throw new Error('Malformed or duplicate source SHA256SUMS entry.');
    oldChecksums.set(match[2], match[1]);
  }
  if (oldChecksums.get(installer) !== hash(installerFile)) throw new Error('Installer SHA-256 checksum verification failed.');
  fs.mkdirSync(output, { recursive: true });
  for (const name of [installer, 'build-info.json', 'TESTING-ONLY.txt']) fs.copyFileSync(path.join(root, name), path.join(output, name));
  const names = [installer, 'build-info.json', 'TESTING-ONLY.txt'];
  fs.writeFileSync(path.join(output, 'SHA256SUMS.txt'), names.map(name => `${hash(path.join(output, name))}  ${name}`).join('\n') + '\n');
  return { installer, sha256: hash(path.join(output, installer)), output };
}

if (require.main === module) {
  try { process.stdout.write(JSON.stringify(prepareTestingBundle(process.argv[2], process.argv[3])) + '\n'); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { prepareTestingBundle };
