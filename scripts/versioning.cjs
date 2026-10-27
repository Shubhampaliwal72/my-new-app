const fs = require('node:fs');
const path = require('node:path');

const packages = ['package.json', 'frontend/package.json', 'electron/package.json'];
const locks = ['frontend/package-lock.json', 'electron/package-lock.json'];
const read = (root, name) => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const json = value => JSON.stringify(value, null, 2) + '\n';

function validateVersion(version) {
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error(`Expected a stable Semantic Version (major.minor.patch), received ${version}`);
  }
  if (version.split('.').some(part => Number(part) > 65535)) throw new Error('Windows version components must be <= 65535.');
  return version;
}

function currentVersion(root) {
  const version = validateVersion(read(root, packages[0]).version);
  for (const name of packages) {
    if (read(root, name).version !== version) throw new Error(`Version drift in ${name}; expected ${version}.`);
  }
  for (const name of locks) {
    const lock = read(root, name);
    if (lock.version !== version || lock.packages?.['']?.version !== version) {
      throw new Error(`Version drift in ${name}; expected ${version}.`);
    }
  }
  return version;
}

function bump(version, kind) {
  const [major, minor, patch] = validateVersion(version).split('.').map(Number);
  const versions = { patch: `${major}.${minor}.${patch + 1}`, minor: `${major}.${minor + 1}.0`, major: `${major + 1}.0.0` };
  if (!versions[kind]) throw new Error('Release type must be patch, minor, or major.');
  return validateVersion(versions[kind]);
}

// Produce changes without touching the working tree. Used in the staging copy first.
function releaseChanges(root, version, notes, date = new Date().toISOString().slice(0, 10)) {
  validateVersion(version);
  if (!notes?.trim()) throw new Error('Release notes must contain actual changes.');
  const changes = packages.map(name => ({ name, after: json({ ...read(root, name), version }) }));
  for (const name of locks) {
    const lock = read(root, name);
    lock.version = version;
    lock.packages[''].version = version;
    changes.push({ name, after: json(lock) });
  }
  const file = path.join(root, 'CHANGELOG.md');
  const previous = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '# Changelog\n\n';
  if (new RegExp(`^## \\[?${version.replaceAll('.', '\\.')}\\]?(?:\\s|$)`, 'm').test(previous)) {
    throw new Error(`CHANGELOG.md already contains release ${version}.`);
  }
  const header = previous.match(/^# Changelog\r?\n\s*/)?.[0] || '';
  const entry = `## [${version}] - ${date}\n\n${notes.trim()}\n\n`;
  changes.push({ name: 'CHANGELOG.md', after: '# Changelog\n\n' + entry + previous.slice(header.length) });
  return changes.map(change => ({ ...change, before: fs.existsSync(path.join(root, change.name)) ? fs.readFileSync(path.join(root, change.name), 'utf8') : null }));
}

module.exports = { currentVersion, bump, releaseChanges, validateVersion, json };
