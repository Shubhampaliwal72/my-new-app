'use strict';
// Read-only archive of the last schema-4 source; disposable profiles only.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const revision = '792cc1f906f20adbe81484a21c3159fb0010338e';
const target = fs.mkdtempSync(path.join(root, '.build', 'm02-compat-'));
const archive = path.join(target, 'source.tar');
execFileSync('git', ['archive', '--format=tar', `--output=${archive}`, revision, 'backend-go'], { cwd: root });
execFileSync('tar', ['-xf', archive, '-C', target]);
fs.copyFileSync(path.join(root, 'test/fixtures/m02-archived-reader_test.go.txt'), path.join(target, 'backend-go/internal/integration/m02_archived_test.go'));
execFileSync('go', ['test', './internal/integration', '-run', '^TestM02Archived', '-count=1', '-v'], { cwd: path.join(target, 'backend-go'), stdio: 'inherit' });
console.log(`M02 archived source verified: ${revision}. Disposable evidence: ${target}`);
