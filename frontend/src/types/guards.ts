import type { SharedMessageDelete,SharedMessageEdit,LocalMessageEdit, MessagePayload, MessageStatus, Peer } from './messenger';
import type { NetworkAdapter, NetworkState } from './network';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function errorMessage(error: unknown, fallback = 'Request failed'): string {
  if (error instanceof Error) return error.message.replace(/^Error invoking remote method '[^']+':\s*/, '').replace(/^Error:\s*/, '');
  if (isRecord(error)) {
    for (const key of ['errorMessage', 'message', 'error']) {
      if (typeof error[key] === 'string') return error[key];
    }
  }
  return fallback;
}

export function isMessageStatus(value: unknown): value is MessageStatus {
  return value === 'SENDING' || value === 'SENT' || value === 'DELIVERED' ||
    value === 'READ' || value === 'FAILED';
}

const optionalString = (value: unknown) => typeof value === 'string' ? value : undefined;
const optionalNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined;

export function readLocalEdit(value:unknown):LocalMessageEdit|undefined {
  return isRecord(value)&&typeof value.body==='string'&&value.body.length<=80000&&typeof value.revision==='number'&&Number.isSafeInteger(value.revision)&&value.revision>0&&typeof value.editedAt==='number'&&Number.isFinite(value.editedAt)&&value.editedAt>0?{body:value.body,revision:value.revision,editedAt:value.editedAt}:undefined;
}

export function readSharedEdit(value:unknown):SharedMessageEdit|undefined {
 if(!isRecord(value)||typeof value.original!=='string'||!/^[a-f0-9]{64}$/.test(value.original)||typeof value.revision!=='string'||!/^(0|[1-9][0-9]{0,19})$/.test(value.revision)||BigInt(value.revision)>18446744073709551615n||typeof value.body!=='string'||value.body.length>80000||typeof value.eligible!=='boolean'||typeof value.editedAt!=='number'||!Number.isFinite(value.editedAt))return;
 if(!['original','received','pending','confirmed','not-confirmed','paused'].includes(String(value.state)))return;
 const counts=[value.confirmed,value.intended,value.excluded];if(!counts.every(n=>typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<=31)||Number(value.confirmed)>Number(value.intended))return;
 return {original:value.original,revision:value.revision,body:value.body,eligible:value.eligible,editedAt:value.editedAt,confirmed:Number(value.confirmed),intended:Number(value.intended),excluded:Number(value.excluded),state:value.state as SharedMessageEdit['state']};
}

export function readSharedDelete(value:unknown):SharedMessageDelete|undefined {
 if(!isRecord(value)||typeof value.original!=='string'||!/^[a-f0-9]{64}$/.test(value.original)||typeof value.eligible!=='boolean'||typeof value.terminal!=='boolean')return;
 if(!['original','received','pending','confirmed','not-confirmed','paused'].includes(String(value.state)))return;
 const counts=[value.confirmed,value.intended,value.excluded];if(!counts.every(n=>typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<=31)||Number(value.confirmed)>Number(value.intended))return;
 if(value.outcome!==undefined&&!['applied','already-applied','unavailable','scope-changed','unsupported','rejected','not-confirmed','approval-changed'].includes(String(value.outcome)))return;
 return {original:value.original,eligible:value.eligible,terminal:value.terminal,state:value.state as SharedMessageDelete['state'],outcome:typeof value.outcome==='string'?value.outcome:undefined,confirmed:Number(value.confirmed),intended:Number(value.intended),excluded:Number(value.excluded)};
}

export function readMessage(value: unknown): MessagePayload | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id ||
    typeof value.body !== 'string' || typeof value.from !== 'string' ||
    typeof value.to !== 'string' || typeof value.outgoing !== 'boolean' ||
    typeof value.timestamp !== 'number' || !Number.isFinite(value.timestamp)) return null;
  if (typeof value.type === 'string' && ['CLEAR_CHAT','TYPING','PING','PONG','PROBE','ACK','READ_RECEIPT'].includes(value.type.toUpperCase())) return null;
  return {
    id: value.id,
    reactions:Array.isArray(value.reactions)?readMessageReactions(value.reactions):undefined,
    reactionEligible:value.reactionEligible===true?true:undefined,
    sharedPin:readSharedPin(value.sharedPin),
    pinEligible:value.pinEligible===true?true:undefined,
 historyInstance:typeof value.historyInstance==='string'&&/^[a-f0-9]{32}-[1-9][0-9]{0,19}$/.test(value.historyInstance)?value.historyInstance:undefined,
    localEdit:readLocalEdit(value.localEdit),
    sharedEdit:value.deletedAt?undefined:readSharedEdit(value.sharedEdit),
    sharedDelete:readSharedDelete(value.sharedDelete),
    replyToMessageId:typeof value.replyToMessageId==='string'&&value.replyToMessageId.length<=200?value.replyToMessageId:undefined,
    editedAt:optionalNumber(value.editedAt),
    deletedAt:optionalNumber(value.deletedAt),
    groupId: optionalString(value.groupId),
    groupName: optionalString(value.groupName),
    body: value.body,
    from: value.from,
    to: value.to,
    outgoing: value.outgoing,
    timestamp: value.timestamp,
    type: optionalString(value.type) ?? 'text',
    status: isMessageStatus(value.status) ? value.status : value.status === 'PENDING' ? 'SENDING' : undefined,
    seq: optionalNumber(value.seq),
    localReceiveTimestamp: optionalNumber(value.localReceiveTimestamp),
    senderPeerId: optionalString(value.senderPeerId),
    targetPeerId: optionalString(value.targetPeerId),
    diagnosticId: optionalString(value.diagnosticId),
    errorMessage: optionalString(value.errorMessage),
    errorCode: optionalString(value.errorCode),
    transport: optionalString(value.transport),
    fileAttachment: isRecord(value.fileAttachment) && typeof value.fileAttachment.id==='string' && /^[a-f0-9]{32}$/.test(value.fileAttachment.id) && typeof value.fileAttachment.name === 'string' &&
      typeof value.fileAttachment.size === 'number' && Number.isSafeInteger(value.fileAttachment.size) && value.fileAttachment.size>=0 && typeof value.fileAttachment.type === 'string' && typeof value.fileAttachment.sha256==='string'&&/^[a-f0-9]{64}$/.test(value.fileAttachment.sha256)
      ? { id:value.fileAttachment.id,name: value.fileAttachment.name, size: value.fileAttachment.size, type: value.fileAttachment.type,sha256:value.fileAttachment.sha256 } : undefined
  };
}

export function readSharedPin(value:unknown):import('./messenger').SharedPin|undefined {
  if(!isRecord(value)||typeof value.pinned!=='boolean'||typeof value.pinnedByMe!=='boolean'||typeof value.count!=='number'||!Number.isSafeInteger(value.count)||value.count<0||value.count>32||!['none','received','pending','confirmed','not-confirmed'].includes(String(value.state))||typeof value.confirmed!=='number'||!Number.isSafeInteger(value.confirmed)||typeof value.intended!=='number'||!Number.isSafeInteger(value.intended)||value.confirmed<0||value.confirmed>value.intended||value.intended>32)return;
  if(value.pinned!==(value.count>0)||value.pinnedByMe&&!value.pinned)return;
  return {pinned:value.pinned,pinnedByMe:value.pinnedByMe,count:value.count,state:value.state as import('./messenger').SharedPin['state'],confirmed:value.confirmed,intended:value.intended};
}

export function readMessageReactions(value:unknown):import('./messenger').MessageReaction[] {
  if(!Array.isArray(value))return [];
  const allowed=new Set(['👍','❤️','😂','😮','😢','🙏','🔥','🎉']);
  const seen=new Set<string>();
  return value.slice(0,8).flatMap(item=>{
    if(!isRecord(item)||typeof item.emoji!=='string'||!allowed.has(item.emoji)||seen.has(item.emoji)||typeof item.count!=='number'||!Number.isSafeInteger(item.count)||item.count<1||item.count>1000000||typeof item.reactedByMe!=='boolean')return [];
    seen.add(item.emoji);
    return [{emoji:item.emoji,count:item.count,reactedByMe:item.reactedByMe}];
  });
}

export function readAdapters(value: unknown): NetworkAdapter[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord).filter(item => typeof item.name === 'string' && typeof item.ip === 'string')
    .map(item => ({ name: String(item.name), ip: String(item.ip), hasGateway: item.hasGateway === true, isPreferred: item.isPreferred === true }));
}

export function readNetworkState(value: unknown): NetworkState | null {
  if (!isRecord(value)) return null;
  return {
    hostname: optionalString(value.hostname),
    displayName: optionalString(value.displayName),
    ipAddress: optionalString(value.ipAddress),
    tcpPort: optionalNumber(value.tcpPort),
    autoDetectedIp: optionalString(value.autoDetectedIp),
    manualIpOverride: optionalString(value.manualIpOverride),
    status: optionalString(value.status),
    lanEngineActive: value.lanEngineActive === true,
    adapters: readAdapters(value.adapters)
  };
}

export function readPeer(value: unknown): Peer | null {
  if (!isRecord(value) || typeof value.id !== 'string' || typeof value.displayName !== 'string' ||
    typeof value.ipAddress !== 'string' || typeof value.tcpPort !== 'number' ||
    !Number.isFinite(value.tcpPort) || value.tcpPort < 1 || value.tcpPort > 65535 ||
    (value.status !== 'ONLINE' && value.status !== 'AWAY' && value.status !== 'OFFLINE')) return null;
  return {
    securityProtocol:value.securityProtocol===3?3:undefined,
    deviceId:typeof value.deviceId==='string'&&/^device-v1-[a-f0-9]{64}$/.test(value.deviceId)?value.deviceId:undefined,
    id: value.id,
    displayName: value.displayName,
	...(Array.isArray(value.aliases) ? { aliases: value.aliases.filter((alias): alias is string => typeof alias === 'string') } : {}),
    ipAddress: value.ipAddress,
    tcpPort: value.tcpPort,
    status: value.status,
    lastSeenEpochMs: optionalNumber(value.lastSeenEpochMs) ?? 0,
    hostname: optionalString(value.hostname),
    autoDetectedIp: optionalString(value.autoDetectedIp),
    manualIpOverride: optionalString(value.manualIpOverride),
    avatarUrl: optionalString(value.avatarUrl),
    deviceType: value.deviceType === 'desktop' || value.deviceType === 'laptop' || value.deviceType === 'mobile'
      ? value.deviceType : undefined
  };
}
