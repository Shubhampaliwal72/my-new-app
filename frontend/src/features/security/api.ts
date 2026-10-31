import { BackendHttpClient } from '../../services/httpClient';

export type SecurityContact = { deviceId: string; fingerprint: string; name: string; conversation: string; address: string; revoked: boolean };
export type SecurityStatus = { contacts: SecurityContact[] };
const http = new BackendHttpClient();
export const securityStatus = () => http.request<SecurityStatus>('/api/security', {}, 1800);
export const securityAction = (action: string, values: { id?: string; target?: string; link?: string } = {}) => http.request('/api/security', { method: 'POST', body: JSON.stringify({ action, ...values }) });
export const groupSecurityAction = (id: string, action: 'secure' | 'accept') => http.request('/api/groups/' + encodeURIComponent(id) + '/' + action, { method: 'POST' });
export function openDeviceSecurity(target?: string) { window.dispatchEvent(new CustomEvent('lymora:security', { detail: target })); }
