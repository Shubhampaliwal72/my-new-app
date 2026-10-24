import { startUIEvent } from '../../services/diagnostics';
import type { Message } from '../../types/messenger';

type Submission = {
  text: string;
  target: string | null;
  resetComposer: () => void;
  addMessage: (message: Message) => void;
  dispatch: (message: Message) => void;
};

/** Composer work finishes synchronously; network completion updates the bubble separately. */
export function submitMessage({ text, target, resetComposer, addMessage, dispatch }: Submission) {
  if (!text.trim() || text.length > 20000 || !target) return;
  const started = performance.now();
  resetComposer();
  const message: Message = {
    id: 'msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9),
    from: 'me', to: target, body: text.trim(), timestamp: Date.now(), outgoing: true,
    status: target === 'self-station' ? 'DELIVERED' : 'SENDING',
  };
  startUIEvent(message.id, 'message', target, started);
  addMessage(message);
  if (target !== 'self-station') dispatch(message);
}
