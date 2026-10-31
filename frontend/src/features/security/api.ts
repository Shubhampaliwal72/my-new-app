import { BackendHttpClient } from '../../services/httpClient';

export type SecurityContact = { deviceId: string; fingerprint: string; name: string; conversation: string; address: string; revoked: boolean };
export type PairSession = { id: string; deviceId: string; name: string; address: string; comparison: string; fingerprint: string; state: string; error?: string; expiresAt: number; outgoing?: boolean };
export type SecurityStatus = { deviceId: string; fingerprint: string; contacts: SecurityContact[]; sessions: PairSession[]; candidates: { id: string; displayName: string; ipAddress: string; tcpPort: number }[] };
const http = new BackendHttpClient();
export const securityStatus = () => http.request<SecurityStatus>('/api/security', {}, 1800);
export const securityAction = (action: string, values: { id?: string; target?: string; link?: string } = {}) => http.request('/api/security', { method: 'POST', body: JSON.stringify({ action, ...values }) });
export const groupSecurityAction = (id: string, action: 'secure' | 'accept') => http.request('/api/groups/' + encodeURIComponent(id) + '/' + action, { method: 'POST' });
export function openDeviceSecurity(target?: string) { window.dispatchEvent(new CustomEvent('lymora:security', { detail: target })); }
export function readableFingerprint(value: string) { return value.match(/.{1,8}/g)?.join(' ') || value; }
