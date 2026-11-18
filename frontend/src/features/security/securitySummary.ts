import {isPaired, type SecurityContact, type SecurityStatus} from './api';

export type SecuritySummary = {
  state: 'self'|'checking'|'unavailable'|'unknown'|'pending'|'expired'|'failed'|'legacy'|'reset'|'blocked'|'changed'|'paired';
  label: string;
  description: string;
};
export type SecurityModel = {status: SecurityStatus|null; error: string}|null;

/** Saved approval only. Presence/discovery cannot establish an authenticated session. */
export function deviceSecuritySummary(model: SecurityModel, target: string, now = Date.now(), expectedDeviceId?: string): SecuritySummary {
  if (target === 'self-station') return {state:'self',label:'Local notes',description:'These notes stay on this PC. No peer connection is involved.'};
  if (!model?.status || model.error) return model?.error
    ? {state:'unavailable',label:'Status unavailable',description:'Device pairing cannot be checked. Review again when the local service is available; saved history stays here.'}
    : {state:'checking',label:'Checking pairing',description:'Checking saved device approval. This does not indicate an active encrypted connection.'};
  const {status} = model;
  // An exact key is mandatory for signed group members. A replacement at the
  // same address must never inherit the previous member's badge.
  const contact = expectedDeviceId
    ? status.contacts.find(c => c.deviceId === expectedDeviceId)
    : status.contacts.find(c => c.conversation === target || c.deviceId === target);
  if (contact?.verification === 'reset') return {state:'reset',label:'Pair again',description:'The saved key was reset and remains blocked. Compare codes with the replacement device, then retry messages explicitly. History is preserved.'};
  if (contact?.revoked) return {state:'blocked',label:'Device blocked',description:'This saved device key is blocked. Review Device privacy before changing access. History is preserved.'};
  if (isPaired(contact) && (!expectedDeviceId || contact?.conversation === target)) return {state:'paired',label:'Paired key',description:'Codes were confirmed on both PCs for this saved key. Messages and files require an authenticated encrypted connection; this badge does not report a live connection. Local history is not encrypted on disk.'};
  if (expectedDeviceId && status.contacts.some(c => c.conversation === target && c.deviceId !== expectedDeviceId)) return {state:'changed',label:'Different saved key',description:'The key saved for this conversation differs from the signed group member. Review the member identity; pairing a replacement does not change this group membership.'};
  const sessions = (status.sessions || []).filter(s => (s.address === target || !!contact && s.deviceId === contact.deviceId) && (!expectedDeviceId || s.deviceId === expectedDeviceId));
  const pending = sessions.find(s => ['compare','confirming','waiting'].includes(s.state) && s.expiresAt > now);
  if (pending) return {state:'pending',label:'Pairing pending',description:'Compare the current code and approve on both PCs. A request or one-sided approval does not grant messaging permission.'};
  const issue = [...sessions].sort((a,b) => b.expiresAt-a.expiresAt).find(s => s.state === 'failed' || s.state === 'expired' || ['compare','confirming','waiting'].includes(s.state) && s.expiresAt <= now);
  if (issue) return issue.state === 'failed'
    ? {state:'failed',label:'Pairing not confirmed',description:'Pairing did not complete. Review the request and try again when both PCs are ready. History is preserved.'}
    : {state:'expired',label:'Pairing expired',description:'This pairing request expired. Start a new request and compare the new code on both PCs.'};
  const saved = contact || (!expectedDeviceId ? status.contacts.find(c => c.address === target && (c.revoked || c.verification === 'reset')) : undefined);
  if (saved && saved !== contact) return deviceSecuritySummary({status:{...status,contacts:[saved]},error:''},saved.deviceId,now);
  if (saved) return {state:'legacy',label:'Needs verification',description:'This saved key has no current mutual approval. Compare codes on both updated PCs before sharing messages or files. Existing chats stay here.'};
  return {state:'unknown',label:'Not paired',description:'Pair this device before messaging. Compare its code through a trusted channel; a name or network address is not a verified identity.'};
}

export function contactMatchesTarget(contact: SecurityContact, target: string) {
  return contact.conversation === target || contact.address === target || contact.deviceId === target;
}
