const path = require('node:path');
const { parseOptions, runBuild } = require('./build-desktop.cjs');
Promise.resolve().then(() => {
  const [kind, ...args] = process.argv.slice(2);
  if (!['patch', 'minor', 'major'].includes(kind)) throw new Error('Usage: npm run release -- patch|minor|major --notes-file <file> [--dry-run]');
  return runBuild(path.resolve(__dirname, '..'), parseOptions(['--release', kind, ...args]));
}).catch(error => { console.error(error.message); process.exitCode = 1; });
