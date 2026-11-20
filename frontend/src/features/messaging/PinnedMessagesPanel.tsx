import { Pin } from 'lucide-react';
import type { SharedPin } from '../../types/messenger';

export type PinnedMessageRow = { id: string; text: string; sharedPin?: SharedPin };

export default function PinnedMessagesPanel({ messages, onJump }: { messages: PinnedMessageRow[]; onJump: (id: string) => void }) {
  const pinned = messages.filter(message => message.sharedPin?.pinned);
  if (!pinned.length) return null;

  return <details className="pinned-messages-panel">
    <summary><Pin size={14} fill="currentColor"/><span>Pinned in this conversation</span><span className="pinned-messages-count">{pinned.length}</span></summary>
    <div className="pinned-messages-list">
      {pinned.map(message => <button key={message.id} type="button" onClick={() => onJump(message.id)}>
        <span>{message.text.trim().slice(0, 160) || 'Attachment or shared item'}</span>
        <span aria-hidden="true">↗</span>
      </button>)}
    </div>
  </details>;
}
