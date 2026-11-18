import { BackendHttpClient } from '../../services/httpClient';

export type SecurityContact = { deviceId: string; fingerprint: string; name: string; conversation: string; address: string; revoked: boolean; verification?: 'legacy-unverified'|'pending'|'paired'|'reset'; approvedAt?:number };
export type PairingSession = { id:string; deviceId?:string; name?:string; address:string; fingerprint?:string; comparison?:string; expiresAt:number; state:string; error?:string; outgoing:boolean };
export type SecurityStatus = { contacts: SecurityContact[]; deviceId?:string; fingerprint?:string; sessions?:PairingSession[]; candidates?:{id:string;displayName:string;deviceId?:string}[] };
export const isPaired = (contact?:SecurityContact) => !!contact && !contact.revoked && contact.verification==='paired' && (contact.approvedAt||0)>0;
const http = new BackendHttpClient();
export const securityStatus = () => http.request<SecurityStatus>('/api/security', {}, 1800);
export const securityAction = async (action: string, values: { id?: string; target?: string; link?: string } = {}) => {
 const result=await http.request('/api/security', { method: 'POST', body: JSON.stringify({ action, ...values }) });
 window.dispatchEvent(new CustomEvent('lymora:security-refresh',{detail:{changed:true}}));return result;
};
export const groupSecurityAction = (id: string, action: 'secure' | 'accept') => http.request('/api/groups/' + encodeURIComponent(id) + '/' + action, { method: 'POST' });
export function openDeviceSecurity(target?: string, reset=false) { window.dispatchEvent(new CustomEvent('lymora:security', { detail: {target,reset} })); }
