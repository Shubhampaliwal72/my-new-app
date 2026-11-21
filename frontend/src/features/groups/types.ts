import { isRecord, isMessageStatus, readMessage, readLocalEdit, readSharedEdit, readSharedDelete } from '../../types/guards';
import type { MessageStatus, FileAttachment, LocalMessageEdit,SharedMessageDelete,MessageReaction,SharedPin } from '../../types/messenger';
import {latestSharedDelete,latestSharedEdit} from '../messaging/sharedEdits';
import {latestLocalEdit} from '../messaging/localMessages';

export interface GroupMember { id: string; displayName: string; hostname?: string; deviceId?: string }
export type GroupState='active'|'invited'|'expired'|'left'|'removed'|'closed';
export interface Group { revision?:number;state?:GroupState;updates?:Record<string,MessageStatus>; securityVersion?: number; pendingApproval?: boolean;invitationExpiresAt?:number;pendingTransfer?:{previousOwnerId:string;successorId:string;revision:number};transferAcceptancePending?:boolean; id: string; name: string; ownerId: string; createdAt: number; selfId: string; members: GroupMember[]; unread: number; invitations: Record<string, MessageStatus> }
export type GroupAction='rename'|'add'|'remove'|'leave'|'close'|'delete'|'retry'|'transfer'|'accept-transfer'|'cancel-transfer'|'decline-transfer';
export interface GroupChange {action:GroupAction;revision:number;name?:string;memberId?:string;members?:string[];successorId?:string}
export const groupState=(group:Group):GroupState=>group.state||(group.pendingApproval?'invited':'active');
export const groupStateLabel=(group:Group)=>({active:'',invited:'Invitation',expired:'Invitation expired',left:'You left',removed:'Removed',closed:'Closed'})[groupState(group)];
export interface GroupMessage { kind?:'announcement';sharedDelete?:SharedMessageDelete;sharedEdit?:import('../../types/messenger').SharedMessageEdit; localEdit?:LocalMessageEdit;deletedAt?:number;fileAttachment?:FileAttachment; replyToMessageId?:string;editedAt?:number; reactions?:MessageReaction[];reactionEligible?:boolean;sharedPin?:SharedPin;pinEligible?:boolean; id: string; groupId: string; senderId: string; senderName: string; body: string; timestamp: number; outgoing: boolean; read: boolean; status: MessageStatus; deliveries: Record<string, MessageStatus>; errorMessage?: string }
function statuses(value: unknown): Record<string, MessageStatus> {
  return isRecord(value) ? Object.fromEntries(Object.entries(value).filter((entry): entry is [string, MessageStatus] => isMessageStatus(entry[1]))) : {};
}
export function readGroup(value: unknown): Group | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !/^[a-f0-9]{32}$/.test(value.id) || typeof value.name !== 'string' || !value.name.trim() || value.name.length > 160 || typeof value.ownerId !== 'string' || typeof value.selfId !== 'string' || typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt) || !Array.isArray(value.members) || value.members.length < 1 || value.members.length > 32) return null;
  const state=value.state??(value.pendingApproval?'invited':'active');
  if(!['active','invited','expired','left','removed','closed'].includes(String(state)))return null;
  if(value.revision!==undefined&&(typeof value.revision!=='number'||!Number.isSafeInteger(value.revision)||value.revision<0))return null;
  const members: GroupMember[] = [];
  for (const member of value.members) {
    if (!isRecord(member) || typeof member.id !== 'string' || typeof member.displayName !== 'string') return null;
    members.push({ deviceId:typeof member.deviceId==='string'?member.deviceId:undefined,id: member.id, displayName: member.displayName, hostname: typeof member.hostname === 'string' ? member.hostname : undefined });
  }
  if (new Set(members.map(member => member.id)).size !== members.length || (state==='active'||state==='invited'||state==='expired')&&!members.some(member => member.id === value.selfId) || !members.some(member => member.id === value.ownerId)) return null;
  const pendingTransfer=isRecord(value.pendingTransfer)&&typeof value.pendingTransfer.previousOwnerId==='string'&&!!value.pendingTransfer.previousOwnerId&&typeof value.pendingTransfer.successorId==='string'&&!!value.pendingTransfer.successorId&&typeof value.pendingTransfer.revision==='number'&&Number.isSafeInteger(value.pendingTransfer.revision)&&value.pendingTransfer.revision>0?{previousOwnerId:value.pendingTransfer.previousOwnerId,successorId:value.pendingTransfer.successorId,revision:value.pendingTransfer.revision}:undefined;
  const invitationExpiresAt=typeof value.invitationExpiresAt==='number'&&Number.isSafeInteger(value.invitationExpiresAt)&&value.invitationExpiresAt>0?value.invitationExpiresAt:undefined;
  return { revision:typeof value.revision==='number'?value.revision:0,state:state as GroupState,updates:statuses(value.updates),securityVersion:typeof value.securityVersion==='number'?value.securityVersion:0,pendingApproval:value.pendingApproval===true,invitationExpiresAt,pendingTransfer,transferAcceptancePending:value.transferAcceptancePending===true,id: value.id, name: value.name, ownerId: value.ownerId, selfId: value.selfId, members, createdAt: value.createdAt, unread: typeof value.unread === 'number' && Number.isSafeInteger(value.unread) && value.unread > 0 ? value.unread : 0, invitations: statuses(value.invitations) };
}
export function readGroupMessage(value: unknown): GroupMessage | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.groupId !== 'string' || typeof value.senderId !== 'string' || typeof value.senderName !== 'string' || typeof value.body !== 'string' || typeof value.timestamp !== 'number' || !Number.isFinite(value.timestamp) || typeof value.outgoing !== 'boolean' || !isMessageStatus(value.status)) return null;
  const localView=readMessage({...value,from:value.senderName,to:value.groupId});
  if(value.kind!==undefined&&value.kind!=='announcement')return null;
  if(value.kind==='announcement'&&(value.fileAttachment!==undefined||value.body.length>2000))return null;
  return { kind:value.kind==='announcement'?'announcement':undefined,sharedDelete:readSharedDelete(value.sharedDelete),sharedEdit:value.deletedAt?undefined:readSharedEdit(value.sharedEdit),localEdit:readLocalEdit(value.localEdit),deletedAt:typeof value.deletedAt==='number'&&Number.isFinite(value.deletedAt)&&value.deletedAt>0?value.deletedAt:undefined,fileAttachment:localView?.fileAttachment,replyToMessageId:typeof value.replyToMessageId==='string'&&value.replyToMessageId.length<=200?value.replyToMessageId:undefined,editedAt:typeof value.editedAt==='number'?value.editedAt:undefined,reactions:localView?.reactions,reactionEligible:value.reactionEligible===true?true:undefined,sharedPin:localView?.sharedPin,pinEligible:value.pinEligible===true?true:undefined,id: value.id, groupId: value.groupId, senderId: value.senderId, senderName: value.senderName, body: value.body, timestamp: value.timestamp, outgoing: value.outgoing, read: value.read === true, status: value.status, deliveries: statuses(value.deliveries) };
}

export function mergeGroupMessage(list: GroupMessage[], message: GroupMessage) {
  const old = list.find(row => row.id === message.id);
  if (old) {
    const deliveries = { ...message.deliveries };
    for (const [id, status] of Object.entries(old.deliveries)) if (status === 'DELIVERED' || status === 'READ') deliveries[id] = status;
    const status = old.status === 'DELIVERED' || old.status === 'READ' ? old.status : message.status;
    message = { ...message, sharedDelete:latestSharedDelete(old.sharedDelete,message.sharedDelete),sharedEdit:latestSharedEdit(old.sharedEdit,message.sharedEdit),localEdit:latestLocalEdit(old.localEdit,message.localEdit),reactions:message.reactions??old.reactions,reactionEligible:message.reactionEligible??old.reactionEligible,sharedPin:message.sharedPin??old.sharedPin,pinEligible:message.pinEligible??old.pinEligible,deliveries, status, read: old.read || message.read };
    if(old.sharedDelete?.terminal||message.sharedDelete?.terminal)message={...message,body:'',fileAttachment:undefined,sharedEdit:undefined,localEdit:undefined};
    if(old.deletedAt||message.deletedAt)message={...message,deletedAt:Math.max(old.deletedAt||0,message.deletedAt||0),body:'',fileAttachment:undefined,sharedEdit:undefined,localEdit:undefined};
  }
  return [...list.filter(row => row.id !== message.id), message].sort((a, b) => a.timestamp - b.timestamp || a.id.localeCompare(b.id));
}
