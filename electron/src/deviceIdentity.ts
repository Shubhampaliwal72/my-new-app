import { safeStorage } from 'electron';
import { generateKeyPairSync, createPrivateKey, createPublicKey, createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

/** Main process only. Never return the seed through IPC, logs, env or argv. */
export function loadDeviceIdentity(userData: string): { version: 1; seed: string; deviceId: string } {
  if (!safeStorage.isEncryptionAvailable() || (process.platform === 'linux' && ['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend()))) {
    throw new Error('Secure device-key storage is unavailable. Unlock your system key store and restart Lymora.');
  }
  const directory = path.join(userData, 'security');
  const filename = path.join(directory, 'device-key-v1.json');
  const marker = path.join(directory, 'device-id-v1.txt');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  let seed: Buffer;
  let created = false;
  if (fs.existsSync(filename)) {
    try {
      const file = JSON.parse(fs.readFileSync(filename, 'utf8')) as { version: number; encryptedSeed: string };
      if (file.version !== 1 || typeof file.encryptedSeed !== 'string' || file.encryptedSeed.length > 16384) throw new Error();
      seed = Buffer.from(safeStorage.decryptString(Buffer.from(file.encryptedSeed, 'base64')), 'base64');
      if (seed.length !== 32) throw new Error();
    } catch { throw new Error('Lymora could not unlock its device identity. Restore the original security files; contacts have not been reset.'); }
  } else {
    if (fs.existsSync(marker) || fs.existsSync(path.join(userData, 'data', 'trust-v1.json'))) {
      throw new Error('Lymora device key is missing. Restore your original security files; a replacement requires pairing again.');
    }
    const key = generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' });
    seed = Buffer.from(key.subarray(key.length - 32));
    key.fill(0);
    created = true;
  }
  try {
    const privateDer = Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), seed]);
    const privateKey = createPrivateKey({ key: privateDer, format: 'der', type: 'pkcs8' });
    privateDer.fill(0);
    const publicDer = createPublicKey(privateKey).export({ format: 'der', type: 'spki' });
    const id = 'device-v1-' + createHash('sha256').update('lymora-device-v1\0').update(publicDer.subarray(publicDer.length - 32)).digest('hex');
    if (fs.existsSync(marker) && fs.readFileSync(marker, 'utf8').trim() !== id) throw new Error('Device identity does not match its marker. Restore the original security files.');
    if (created) {
      const payload = JSON.stringify({ version: 1, encryptedSeed: safeStorage.encryptString(seed.toString('base64')).toString('base64') });
      const fd = fs.openSync(filename, 'wx', 0o600);
      try { fs.writeFileSync(fd, payload); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    }
    if (!fs.existsSync(marker)) fs.writeFileSync(marker, id + '\n', { flag: 'wx', mode: 0o600 });
    return { version: 1, seed: seed.toString('base64'), deviceId: id };
  } finally { seed.fill(0); }
}
