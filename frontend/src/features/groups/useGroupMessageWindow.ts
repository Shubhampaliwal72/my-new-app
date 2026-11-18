import {useLayoutEffect, useRef, useState} from 'react';
import type {GroupMessage} from './types';

type Focus = {id: string; request: number};

/** One context window for group search results and quote-to-original jumps. */
export function useGroupMessageWindow(messages: GroupMessage[], requestedId?: string, nonce?: number) {
  const [visible, setVisible] = useState(60);
  const [focus, setFocus] = useState<Focus|null>(() => requestedId ? {id: requestedId, request: 0} : null);
  const stream = useRef<HTMLDivElement>(null);
  const previous = useRef({count: 0, focused: false});
  const paging = useRef<{height: number; top: number}|null>(null);

  useLayoutEffect(() => {
    paging.current = null;
    setFocus(requestedId ? {id: requestedId, request: nonce || 0} : null);
  }, [requestedId, nonce]);

  const index = focus ? messages.findIndex(message => message.id === focus.id) : -1;
  const focusedId = index >= 0 ? focus!.id : undefined;
  const displayed = index >= 0 ? messages.slice(Math.max(0, index - 25), index + 26) : messages.slice(-visible);

  useLayoutEffect(() => {
    const el = stream.current, old = previous.current;
    if (el && !focusedId && (old.focused || old.count === 0 || el.scrollHeight - el.clientHeight - el.scrollTop < 180 || messages.at(-1)?.outgoing && messages.length > old.count)) {
      el.scrollTop = el.scrollHeight;
    }
    previous.current = {count: messages.length, focused: !!focusedId};
  }, [messages, focusedId]);

  useLayoutEffect(() => {
    const el = stream.current, anchor = paging.current;
    if (el && anchor && !focusedId) el.scrollTop = anchor.top + el.scrollHeight - anchor.height;
    paging.current = null;
  }, [visible, focusedId]);

  useLayoutEffect(() => {
    if (!focusedId) return;
    const element = stream.current?.querySelector<HTMLElement>('[data-group-message="' + CSS.escape(focusedId) + '"]');
    if (element) {
      element.scrollIntoView({block: 'center', behavior: 'instant'});
      element.focus({preventScroll: true});
    }
  }, [focusedId, focus?.request, index]);

  return {
    stream, displayed, focusedId,
    hasOlder: !focusedId && messages.length > visible,
    jump(id: string) {
      if (!messages.some(message => message.id === id)) return;
      paging.current = null;
      setFocus(old => ({id, request: (old?.request || 0) + 1}));
    },
    latest() { paging.current = null; setFocus(null); },
    earlier() {
      const el = stream.current;
      if (el) paging.current = {height: el.scrollHeight, top: el.scrollTop};
      setVisible(old => old + 60);
    },
  };
}
