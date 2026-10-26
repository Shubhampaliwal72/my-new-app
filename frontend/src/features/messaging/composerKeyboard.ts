import type { KeyboardEvent } from 'react';

/** Shared by direct and group composers, including Windows newline behavior. */
export function composerKeyboard(event: KeyboardEvent<HTMLTextAreaElement>, text: string, change: (text: string) => void, send: (event: KeyboardEvent<HTMLTextAreaElement>) => void) {
  if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229 || event.altKey) return;
  if (event.shiftKey) {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const field = event.currentTarget, start = field.selectionStart, end = field.selectionEnd;
      change(text.slice(0, start) + '\n' + text.slice(end));
      requestAnimationFrame(() => field.setSelectionRange(start + 1, start + 1));
    }
    return;
  }
  event.preventDefault();
  if (!event.repeat) send(event);
}
