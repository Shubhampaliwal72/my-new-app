// Real Electron safeStorage on the current OS. No installer or app build.
const { app, safeStorage } = require('electron');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const ts = require('../node_modules/typescript');
const directory = process.env.LYMORA_SECURITY_TEST_DIR;
if (!directory || !path.resolve(directory).startsWith(path.resolve(__dirname, '../../.codex-backup') + path.sep)) throw new Error('Isolated security test directory required');
fs.mkdirSync(directory, { recursive: true });
app.setPath('userData', path.join(directory, 'profile'));
app.whenReady().then(() => {
  assert.ok(safeStorage.isEncryptionAvailable(), 'OS-protected key storage unavailable');
  const module = { exports: {} };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/deviceIdentity.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function('require', 'module', 'exports', code)(require, module, module.exports);
  const userData = app.getPath('userData');
  const first = module.exports.loadDeviceIdentity(userData), second = module.exports.loadDeviceIdentity(userData);
  assert.equal(first.seed, second.seed);
  const saved = fs.readFileSync(path.join(userData, 'security/device-key-v1.json'), 'utf8');
  assert.ok(!saved.includes(first.seed));
  const previous = path.join(directory, 'expected-public-id.txt'), marker = fs.readFileSync(path.join(userData, 'security/device-id-v1.txt'), 'utf8');
  if (fs.existsSync(previous)) assert.equal(marker, fs.readFileSync(previous, 'utf8'), 'identity changed across Electron launches');
  fs.writeFileSync(previous, marker);
  console.log('PASS: real OS key encryption, decryption, stable identity and no plaintext seed on disk.');
  app.quit();
}).catch(error => { console.error(error.message); process.exitCode = 1; app.quit(); });
