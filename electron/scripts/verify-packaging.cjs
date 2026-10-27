/**
 * Pre-build Packaging Guard
 * Ensures packaging can NEVER proceed or produce an empty / blank application installer.
 */
const fs = require('fs');
const path = require('path');

const frontendDistPath = path.resolve(__dirname, '../../frontend/dist/index.html');
const binaryName = process.env.LYMORA_TARGET_PLATFORM && process.env.LYMORA_TARGET_PLATFORM !== 'win' ? 'messenger-backend' : 'messenger-backend.exe';
const backendExePath = path.resolve(__dirname, '../resources/backend', binaryName);

console.log('====================================================');
console.log('  Lymora LAN Desktop - Pre-Build Packaging Guard   ');
console.log('====================================================');

let hasErrors = false;
for (const name of ['icon.png','icon.ico','tray-icon.png','tray-icon@2x.png','tray-icon.ico']) {
 const file=path.resolve(__dirname,'../resources',name);
 if(!fs.existsSync(file)||fs.statSync(file).size===0){console.error('[FATAL ERROR] Missing brand asset: '+file);hasErrors=true;}
}
const {inputs,binaryHash}=require('../../scripts/build-inputs.cjs');
try {
 if(fs.existsSync(path.resolve(__dirname,'../../src')))throw new Error('Duplicate root src/ exists; only frontend/src/ is supported.');
 const frontend=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../frontend/dist/build-manifest.json'),'utf8'));
 const backend=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../resources/backend/build-manifest.json'),'utf8'));
 if(frontend.sourceHash!==inputs('frontend'))throw new Error('Frontend bundle is stale. Run npm run build from root.');
 if(backend.sourceHash!==inputs('backend')||backend.binaryHash!==binaryHash(backendExePath))throw new Error('Staged backend is stale. Run npm run build:backend then npm run stage:backend.');
 console.log('[PASS] Frontend and backend source/binary hashes match current source inputs.');
} catch(e) {console.error('[FATAL ERROR] '+e.message);hasErrors=true;}

// 1. Verify frontend production bundle
if (!fs.existsSync(frontendDistPath)) {
  console.error('\n[FATAL ERROR] Frontend bundle is MISSING!');
  console.error(`  Expected file: ${frontendDistPath}`);
  console.error('  To fix this:');
  console.error('    1. Open CMD at the project root or /frontend folder');
  console.error('    2. Run: cd frontend && npm install && npm run build');
  console.error('    (or from root run: npm run build)\n');
  hasErrors = true;
} else {
  const stats = fs.statSync(frontendDistPath);
  if (stats.size === 0) {
    console.error(`\n[FATAL ERROR] Frontend index.html exists but is empty (0 bytes)! (${frontendDistPath})\n`);
    hasErrors = true;
  } else {
    console.log(`[PASS] Frontend bundle verified: ${frontendDistPath} (${stats.size} bytes)`);
  }
}

// 2. Verify native Go backend Windows executable
if (!fs.existsSync(backendExePath)) {
  console.error('\n[FATAL ERROR] Go backend executable is MISSING!');
  console.error(`  Expected file: ${backendExePath}`);
  console.error('  To fix this:');
  console.error('    1. Open CMD at the project root');
  console.error('    2. Compile Go backend:');
  console.error('       cd backend-go && set GOOS=windows&& set GOARCH=amd64&& go build -o messenger-backend.exe ./cmd/messenger');
  console.error('    3. Copy to electron resources:');
  console.error('       mkdir electron\\resources\\backend 2>nul');
  console.error('       copy /y backend-go\\messenger-backend.exe electron\\resources\\backend\\messenger-backend.exe');
  console.error('    (Or simply run build-exe.bat from the project root)\n');
  hasErrors = true;
} else {
  const stats = fs.statSync(backendExePath);
  if (stats.size < 1000) {
    console.error(`\n[FATAL ERROR] Go backend executable appears corrupt or too small (${stats.size} bytes)! (${backendExePath})\n`);
    hasErrors = true;
  } else {
    console.log(`[PASS] Go backend executable verified: ${backendExePath} (${(stats.size / (1024 * 1024)).toFixed(2)} MB)`);
  }
}

if (hasErrors) {
  console.error('====================================================');
  console.error('  PACKAGING ABORTED: Fix the above missing items!   ');
  console.error('====================================================\n');
  process.exit(1);
}

console.log('====================================================');
console.log('  All packaging pre-requisites PASSED! Proceeding.  ');
console.log('====================================================\n');
process.exit(0);
