const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
const ts = require('../node_modules/typescript');
function fixture(t, available = true) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lymora-security-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const key = crypto.randomBytes(32);
  const storage = {
    isEncryptionAvailable: () => available,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString(text) { const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key, iv); const encrypted = Buffer.concat([cipher.update(text), cipher.final()]); return Buffer.concat([iv, encrypted, cipher.getAuthTag()]); },
    decryptString(data) { const decipher = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(0, 12)); decipher.setAuthTag(data.subarray(-16)); return Buffer.concat([decipher.update(data.subarray(12, -16)), decipher.final()]).toString(); },
  };
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/deviceIdentity.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const reload = () => {
    const module = { exports: {} };
    new Function('require', 'module', 'exports', code)(name => name === 'electron' ? { safeStorage: storage } : require(name), module, module.exports);
    return module.exports.loadDeviceIdentity;
  };
  return { directory, storage, load: reload(), reload };
}
test('protected identity is stable and private seed never appears in persisted files', t => {
  const { directory, load } = fixture(t), first = load(directory), second = load(directory);
  assert.equal(first.version, 1); assert.equal(Buffer.from(first.seed, 'base64').length, 32); assert.equal(first.seed, second.seed);
  for (const name of fs.readdirSync(path.join(directory, 'security'))) assert.ok(!fs.readFileSync(path.join(directory, 'security', name), 'utf8').includes(first.seed));
  assert.match(fs.readFileSync(path.join(directory, 'security/device-id-v1.txt'), 'utf8'), /^device-v1-[a-f0-9]{64}\n$/);
});
test('missing secure OS storage fails closed without creating a plaintext identity', t => {
  const { directory, load } = fixture(t, false);
  assert.throws(() => load(directory), /Secure device-key storage is unavailable/);
  assert.ok(!fs.existsSync(path.join(directory, 'security')));
});
test('lost or corrupted key is not silently regenerated', t => {
  const { directory, load } = fixture(t); load(directory);
  const filename = path.join(directory, 'security/device-key-v1.json'), bytes = fs.readFileSync(filename);
  fs.unlinkSync(filename); assert.throws(() => load(directory), /key is missing/);
  fs.writeFileSync(filename, '{"version":1,"encryptedSeed":"corrupt"}'); assert.throws(() => load(directory), /could not unlock/);
  fs.writeFileSync(filename, bytes); assert.doesNotThrow(() => load(directory));
});
test('different identity marker and trust store prevent silent replacement', t => {
  const { directory, load } = fixture(t); load(directory);
  fs.writeFileSync(path.join(directory, 'security/device-id-v1.txt'), 'another-device');
  assert.throws(() => load(directory), /does not match/);
  fs.unlinkSync(path.join(directory, 'security/device-id-v1.txt')); fs.unlinkSync(path.join(directory, 'security/device-key-v1.json'));
  fs.mkdirSync(path.join(directory, 'data')); fs.writeFileSync(path.join(directory, 'data/trust-v1.json'), '{}');
  assert.throws(() => load(directory), /key is missing/);
});
test('Electron identity derivation matches the Go startup interoperability vector', t => {
  const { directory, storage, load } = fixture(t);
  fs.mkdirSync(path.join(directory, 'security'));
  const encryptedSeed = storage.encryptString(Buffer.alloc(32).toString('base64')).toString('base64');
  fs.writeFileSync(path.join(directory, 'security/device-key-v1.json'), JSON.stringify({ version: 1, encryptedSeed }));
  assert.equal(load(directory).deviceId, 'device-v1-60533dac8bad0176a6a226b1bfdc8eb3796960c9cc3819efa936764d543a8b18');
});

test('fresh identity modules reuse the retained profile without changing key, marker, trust or history', t => {
  const { directory, load, reload } = fixture(t);
  const first = load(directory);
  fs.mkdirSync(path.join(directory, 'data'));
  fs.writeFileSync(path.join(directory, 'data/trust-v1.json'), JSON.stringify({ version: 1, deviceId: first.deviceId, contacts: {} }));
  fs.writeFileSync(path.join(directory, 'data/messengerdb.json'), '{"schemaVersion":3,"messages":{"peer":[{"id":"keep","body":"saved"}]}}');
  const names = ['security/device-key-v1.json', 'security/device-id-v1.txt', 'data/trust-v1.json', 'data/messengerdb.json'];
  const originals = names.map(name => fs.readFileSync(path.join(directory, name)));
  for (let restart = 0; restart < 3; restart++) {
    const reopened = reload()(directory);
    assert.equal(reopened.deviceId, first.deviceId);
    assert.equal(reopened.seed, first.seed);
    names.forEach((name, index) => assert.deepEqual(fs.readFileSync(path.join(directory, name)), originals[index]));
  }
});

test('invalid and future identity files fail closed with exact bytes preserved and recover after explicit restore', t => {
  const { directory, storage, load } = fixture(t);
  const first = load(directory);
  const filename = path.join(directory, 'security/device-key-v1.json');
  const marker = path.join(directory, 'security/device-id-v1.txt');
  const original = fs.readFileSync(filename), markerBytes = fs.readFileSync(marker);
  const shortSeed = storage.encryptString(Buffer.alloc(31).toString('base64')).toString('base64');
  for (const invalid of ['{broken', 'null', '{"version":99,"futureOnly":"preserve"}', '{"version":1}', JSON.stringify({ version: 1, encryptedSeed: shortSeed })]) {
    fs.writeFileSync(filename, invalid);
    for (let restart = 0; restart < 2; restart++) {
      assert.throws(() => load(directory), /could not unlock/);
      assert.equal(fs.readFileSync(filename, 'utf8'), invalid);
      assert.deepEqual(fs.readFileSync(marker), markerBytes);
    }
  }
  // Deliberate restoration of this fixture's original encrypted key, not reset.
  fs.writeFileSync(filename, original);
  assert.equal(load(directory).deviceId, first.deviceId);
});

test('locked OS storage preserves an existing identity and missing marker is recovered from the same key', t => {
  const { directory, storage, load } = fixture(t);
  const first = load(directory);
  const filename = path.join(directory, 'security/device-key-v1.json');
  const marker = path.join(directory, 'security/device-id-v1.txt');
  const original = fs.readFileSync(filename), markerBytes = fs.readFileSync(marker);
  storage.isEncryptionAvailable = () => false;
  assert.throws(() => load(directory), /Secure device-key storage is unavailable/);
  assert.deepEqual(fs.readFileSync(filename), original);
  assert.deepEqual(fs.readFileSync(marker), markerBytes);
  storage.isEncryptionAvailable = () => true;
  fs.unlinkSync(marker);
  assert.equal(load(directory).deviceId, first.deviceId);
  assert.deepEqual(fs.readFileSync(filename), original);
  assert.deepEqual(fs.readFileSync(marker), markerBytes);
});
