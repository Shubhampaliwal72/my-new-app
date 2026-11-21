import { createPublicKey, randomUUID, verify as verifySignature } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';

export type LicenseClaims = {
  version: 1;
  product: 'lymora-lan';
  licenseId: string;
  organizationId: string;
  organizationName: string;
  deviceId: string;
  issuedAt: number;
  expiresAt: number | null;
};
export type LicenseStatus = { active: boolean; organizationName?: string; expiresAt?: number | null };
type SafeStorage = { isEncryptionAvailable(): boolean; encryptString(value: string): Buffer; decryptString(value: Buffer): string };
type LicenseDependencies = {
  file: string;
  deviceId: string;
  publicKeyPem: string;
  safeStorage: SafeStorage;
  fetcher?: typeof fetch;
  now?: () => number;
};

const API_URL = 'https://lymora.in/api/license/activate';
const CODE_PATTERN = /^[A-Z0-9-]{8,64}$/;
const MAX_TOKEN_LENGTH = 16_384;

function decodeBase64Url(input: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) throw new Error('Invalid license response.');
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - input.length % 4) % 4), 'base64');
}

export function verifyLicenseToken(token: string, publicKeyPem: string, deviceId: string, now = Date.now()): LicenseClaims {
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) throw new Error('The license response is invalid.');
  const parts = token.split('.');
  if (parts.length !== 2 || !publicKeyPem.trim()) throw new Error('Lymora license verification is not configured.');
  const payloadBytes = decodeBase64Url(parts[0]);
  const signature = decodeBase64Url(parts[1]);
  const publicKey = createPublicKey(publicKeyPem);
  if (!verifySignature(null, payloadBytes, publicKey, signature)) throw new Error('The license signature could not be verified.');
  const value = JSON.parse(payloadBytes.toString('utf8')) as Partial<LicenseClaims>;
  if (value.version !== 1 || value.product !== 'lymora-lan' || typeof value.licenseId !== 'string' || !/^[A-Za-z0-9_-]{8,128}$/.test(value.licenseId) || typeof value.organizationId !== 'string' || !/^[A-Za-z0-9_-]{3,128}$/.test(value.organizationId) || typeof value.organizationName !== 'string' || value.organizationName.trim().length < 1 || value.organizationName.length > 120 || /[\x00-\x1f\x7f]/.test(value.organizationName) || value.deviceId !== deviceId || !Number.isSafeInteger(value.issuedAt) || (value.expiresAt !== null && !Number.isSafeInteger(value.expiresAt))) throw new Error('This license is not valid for this Lymora installation.');
  if ((value.issuedAt as number) > now + 5 * 60_000 || (value.expiresAt !== null && ((value.expiresAt as number) <= now || (value.expiresAt as number) <= (value.issuedAt as number)))) throw new Error('This license has expired or has an invalid date.');
  return value as LicenseClaims;
}

export function createInstallId(file: string): string {
  try {
    const saved = fs.readFileSync(file, 'utf8').trim();
    if (/^[0-9a-f-]{36}$/i.test(saved)) return saved;
    throw new Error('Installation identifier is malformed.');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const id = randomUUID();
  let fd: number;
  try { fd = fs.openSync(file, 'wx', 0o600); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      const winner = fs.readFileSync(file, 'utf8').trim();
      if (/^[0-9a-f-]{36}$/i.test(winner)) return winner;
      throw new Error('Installation identifier is malformed.');
    }
    throw error;
  }
  try { fs.writeFileSync(fd, id + '\n'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  return id;
}

/** Main-process only. Renderer receives claims, never the signed token or storage key. */
export class LicenseController {
  private readonly fetcher: typeof fetch;
  private readonly now: () => number;
  constructor(private readonly dependencies: LicenseDependencies) {
    this.fetcher = dependencies.fetcher ?? fetch;
    this.now = dependencies.now ?? Date.now;
  }

  status(): LicenseStatus {
    const token = this.readToken();
    if (!token) return { active: false };
    try {
      const claims = verifyLicenseToken(token, this.dependencies.publicKeyPem, this.dependencies.deviceId, this.now());
      return { active: true, organizationName: claims.organizationName, expiresAt: claims.expiresAt };
    } catch { return { active: false }; }
  }

  async activate(rawCode: unknown): Promise<LicenseStatus> {
    if (typeof rawCode !== 'string') throw new Error('Enter the organization license code.');
    const code = rawCode.trim().toUpperCase();
    if (!CODE_PATTERN.test(code)) throw new Error('Enter a valid organization license code.');
    if (!this.dependencies.publicKeyPem.trim()) throw new Error('License activation is not configured yet.');
    if (!this.dependencies.safeStorage.isEncryptionAvailable()) throw new Error('Secure local license storage is unavailable. Unlock your system key store and try again.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await this.fetcher(API_URL, { method: 'POST', redirect: 'error', signal: controller.signal, headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ code, deviceId: this.dependencies.deviceId }) });
      if (!response.ok) throw new Error(response.status === 409 || response.status === 410 ? 'That license code is invalid, expired, or has no device seats available.' : response.status === 404 ? 'The Lymora license service is not available yet.' : 'Could not activate the license. Check your connection and try again.');
      const body = await response.json() as { license?: unknown };
      if (typeof body?.license !== 'string') throw new Error('The activation service returned an invalid response.');
      const claims = verifyLicenseToken(body.license, this.dependencies.publicKeyPem, this.dependencies.deviceId, this.now());
      this.writeToken(body.license);
      return { active: true, organizationName: claims.organizationName, expiresAt: claims.expiresAt };
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') throw new Error('License activation timed out. Check your connection and try again.');
      throw error;
    } finally { clearTimeout(timeout); }
  }

  private readToken(): string | null {
    try {
      const record = JSON.parse(fs.readFileSync(this.dependencies.file, 'utf8')) as { version?: unknown; encryptedToken?: unknown };
      if (record.version !== 1 || typeof record.encryptedToken !== 'string' || record.encryptedToken.length > MAX_TOKEN_LENGTH * 2) return null;
      return this.dependencies.safeStorage.decryptString(Buffer.from(record.encryptedToken, 'base64'));
    } catch { return null; }
  }

  private writeToken(token: string) {
    fs.mkdirSync(path.dirname(this.dependencies.file), { recursive: true, mode: 0o700 });
    const encryptedToken = this.dependencies.safeStorage.encryptString(token).toString('base64');
    const temporary = this.dependencies.file + '.' + randomUUID() + '.tmp';
    try {
      const fd = fs.openSync(temporary, 'wx', 0o600);
      try { fs.writeFileSync(fd, JSON.stringify({ version: 1, encryptedToken }) + '\n'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(temporary, this.dependencies.file);
    } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  }
}
