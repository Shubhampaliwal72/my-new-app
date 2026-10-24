import { useEffect, useMemo, useRef, useState } from "react";
import type { Message } from "../../types/messenger";
import type { useConversations } from './useConversations';

type Options = Pick<ReturnType<typeof useConversations>, 'selectedPeerId' | 'selectedPeer' | 'messages'>;

export function useMessageWindow({ selectedPeerId, selectedPeer, messages }: Options) {
  const getDayLabel = (epoch: number) => {
    const d = new Date(epoch);
    const today = new Date();
    if (d.toDateString() === today.toDateString()) return 'Today';
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
  };

  const [visibleMessageCount, setVisibleMessageCount] = useState<number>(60);

  useEffect(() => {
    setVisibleMessageCount(60);
  }, [selectedPeerId]);

  const rawMessages = selectedPeer ? messages[selectedPeer.id] || [] : [];

  const totalMessagesCount = rawMessages.length;

  const hasOlderMessages = totalMessagesCount > visibleMessageCount;

  const displayedMessages = useMemo(() => {
    return hasOlderMessages ? rawMessages.slice(totalMessagesCount - visibleMessageCount) : rawMessages;
  }, [rawMessages, hasOlderMessages, totalMessagesCount, visibleMessageCount]);

  const dayGroups: { label: string; msgs: Message[] }[] = [];

  displayedMessages.forEach((m) => {
    const label = getDayLabel(m.timestamp);
    const last = dayGroups[dayGroups.length - 1];
    if (last && last.label === label) {
      last.msgs.push(m);
    } else {
      dayGroups.push({ label, msgs: [m] });
    }
  });

  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [rawMessages.length, selectedPeerId]);
  return { visibleMessageCount, setVisibleMessageCount, totalMessagesCount, hasOlderMessages, dayGroups, chatScrollRef };
}
