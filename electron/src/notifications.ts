import type { QuietHours } from '../../shared/setup';

export interface IncomingNotification {
  groupId?: string;
  groupName?: string;
  id: string;
  body: string;
  from: string;
  senderPeerId?: string;
  displayName?: string;
  diagnosticId?: string;
  fileAttachment?: { name: string };
}

/** Uses the computer's local clock; the interval includes start and excludes end. */
export function isQuietHoursActive(schedule: QuietHours | undefined, now = new Date()): boolean {
  if (!schedule?.enabled) return false;
  const toMinute = (time: string) => {
    const [hour, minute] = time.split(':').map(Number);
    return hour * 60 + minute;
  };
  const start = toMinute(schedule.start), end = toMinute(schedule.end);
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < 0 || start >= 1440 || end >= 1440 || start === end) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  return start < end ? current >= start && current < end : current >= start || current < end;
}

/** Explicit modern Windows content; XML controls and markup cannot come from chat text. */
export function desktopNotificationOptions(title: string, body: string, platform: string) {
  const clean = (value: string, limit: number) => Array.from(value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/gu, '')).slice(0, limit).join('');
  const safeTitle = clean(title, 256), safeBody = clean(body, 4096);
  const xml = (value: string) => value.replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[character]!));
  return {
    title: safeTitle, body: safeBody, silent: false,
    ...(platform === 'win32' ? {toastXml: `<toast duration="short"><visual><binding template="ToastGeneric"><text>${xml(safeTitle)}</text><text>${xml(safeBody)}</text></binding></visual><audio src="ms-winsoundevent:Notification.Default"/></toast>`} : {}),
  };
}

function readIncoming(value: unknown): IncomingNotification | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (row.outgoing !== false || typeof row.id !== 'string' || !row.id || typeof row.from !== 'string' || row.status === 'READ') return null;
  if (typeof row.type === 'string' && !['text', 'file', ''].includes(row.type.toLowerCase())) return null;
  if (typeof row.body !== 'string') return null;
  const attachment = row.fileAttachment && typeof row.fileAttachment === 'object' ? row.fileAttachment as Record<string, unknown> : null;
  return {id:row.id,from:row.from,body:row.body,
    groupId:typeof row.groupId==='string'&&/^[a-f0-9]{32}$/.test(row.groupId)?row.groupId:undefined,
    groupName:typeof row.groupName==='string'?row.groupName:undefined,
    senderPeerId:typeof row.senderPeerId==='string'?row.senderPeerId:undefined,
    displayName:typeof row.displayName==='string'?row.displayName:undefined,
    diagnosticId:typeof row.diagnosticId==='string'?row.diagnosticId:undefined,
    fileAttachment:attachment&&typeof attachment.name==='string'?{name:attachment.name}:undefined};
}

/** STOMP frames can span or share WebSocket messages; heartbeats are not frames. */
export class NotificationFrames {
  private buffer = '';
  connected = false;
  push(chunk: string): IncomingNotification[] {
    this.buffer += chunk;
    if (this.buffer.length > 1024 * 1024) { this.buffer = ''; return []; }
    const messages: IncomingNotification[] = [];
    let end: number;
    while ((end = this.buffer.indexOf('\0')) >= 0) {
      const frame = this.buffer.slice(0, end).replace(/\r/g, '').replace(/^\n+/, '');
      this.buffer = this.buffer.slice(end + 1);
      if(frame.startsWith('CONNECTED\n')){this.connected=true;continue;}
      const split = frame.indexOf('\n\n');
      if (!frame.startsWith('MESSAGE\n') || split < 0 || !frame.slice(0, split).split('\n').includes('destination:/topic/messages')) continue;
      try { const message = readIncoming(JSON.parse(frame.slice(split + 2))); if (message) messages.push(message); } catch { /* Ignore malformed events. */ }
    }
    return messages;
  }
}

export class NotificationGate {
  private seen = new Set<string>();
  decide(message: IncomingNotification): 'notify' | 'duplicate' {
    if (this.seen.has(message.id)) return 'duplicate';
    this.seen.add(message.id);
    if (this.seen.size > 500) this.seen.delete(this.seen.values().next().value!);
    return 'notify';
  }
}
