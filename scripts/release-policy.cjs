const fs = require('node:fs');
const path = require('node:path');
const { currentVersion, validateVersion } = require('./versioning.cjs');

function compareStableVersions(left, right) {
  const a = validateVersion(left).split('.').map(Number);
  const b = validateVersion(right).split('.').map(Number);
  for (let index = 0; index < 3; index++) if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
  return 0;
}

function verifyReleaseTag(root, tag) {
  if (typeof tag !== 'string' || !/^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(tag)) throw new Error('Stable releases require a vMAJOR.MINOR.PATCH tag.');
  const tagVersion = tag.slice(1);
  if (currentVersion(root) !== tagVersion) throw new Error(`Tag ${tag} must match every authoritative application version (${currentVersion(root)}).`);
  const notesPath = path.join(root, 'docs/releases', `${tagVersion}.md`);
  if (!fs.existsSync(notesPath) || !fs.readFileSync(notesPath, 'utf8').trim()) throw new Error(`Missing release notes: docs/releases/${tagVersion}.md`);
  if (!/^#{1,6}\s+known issues\s*$/im.test(fs.readFileSync(notesPath, 'utf8'))) throw new Error('Release notes must include a Known issues section; write “None” when there are no known issues.');
  const changelog = path.join(root, 'CHANGELOG.md');
  const heading = new RegExp(`^## \\[?${tagVersion.replaceAll('.', '\\.')}\\]?(?:\\s|$)`, 'm');
  if (!fs.existsSync(changelog) || !heading.test(fs.readFileSync(changelog, 'utf8'))) throw new Error(`CHANGELOG.md must contain the ${tagVersion} release entry before tagging.`);
  return tagVersion;
}

function assertNewerThanPublished(tagVersion, latestPublished) {
  const next = validateVersion(tagVersion);
  if (latestPublished && compareStableVersions(next, latestPublished) <= 0) throw new Error(`Refusing to publish ${next}; latest stable release is ${latestPublished}.`);
}

function releaseSigningConfig(info, env = process.env) {
  if (info.channel !== 'release') return {};
  const missing = [];
  if (!env.WIN_CSC_LINK && !env.CSC_LINK) missing.push('WIN_CSC_LINK');
  if (!env.WIN_CSC_KEY_PASSWORD && !env.CSC_KEY_PASSWORD) missing.push('WIN_CSC_KEY_PASSWORD');
  if (!env.LYMORA_WINDOWS_PUBLISHER_NAME?.trim()) missing.push('LYMORA_WINDOWS_PUBLISHER_NAME');
  if (missing.length) throw new Error(`Stable Windows releases require code-signing configuration (${missing.join(', ')}); unsigned release builds are blocked.`);
  return { forceCodeSigning: true, publisherName: env.LYMORA_WINDOWS_PUBLISHER_NAME.trim() };
}

module.exports = { compareStableVersions, verifyReleaseTag, assertNewerThanPublished, releaseSigningConfig };
