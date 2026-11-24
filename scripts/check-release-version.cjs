const { assertNewerThanPublished } = require('./release-policy.cjs');
try {
  const [, , tag, published = ''] = process.argv;
  if (!tag) throw new Error('Usage: node scripts/check-release-version.cjs vMAJOR.MINOR.PATCH [latestPublishedTag]');
  const version = tag.slice(1);
  if (!tag.startsWith('v')) throw new Error('Release tags must start with v.');
  assertNewerThanPublished(version, published ? published.replace(/^v/, '') : null);
  process.stdout.write(`${version} is newer than the current stable release.\n`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
