import type { ChangeEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { messengerApi } from '../../services/api';
import { messengerSocket } from '../../services/stomp';
import type { usePeers } from '../contacts/usePeers';
import { clearConversation, mergeMessage, messageConversation, resolveConversation, sameConversation } from './messages';
import type { useConversations } from './useConversations';

type Options = Pick<ReturnType<typeof usePeers>, 'myDisplayName' | 'myProfile' | 'peers' | 'setPeers'> &
  Pick<ReturnType<typeof useConversations>, 'selectedPeerId' | 'setMessages'>;

/** Owns the screen's one socket subscription lifecycle and ephemeral typing state. */
export function useMessagingEvents(options: Options) {
  const { selectedPeerId, setMessages, setPeers } = options;
  const latest = useRef(options);
  latest.current = options;
  const [inputText, setInputText] = useState('');
  const [typingPeers, setTypingPeers] = useState<Map<string, number>>(new Map());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const myTypingDebounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLocallyTypingRef = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const clearTyping = (keys: string[]) => {
      keys.forEach(key => { clearTimeout(timers.current.get(key)); timers.current.delete(key); });
      setTypingPeers(previous => {
        const next = new Map(previous);
        keys.forEach(key => next.delete(key));
        return next;
      });
    };
    const unsubscribeTyping = messengerSocket.on('typing', data => {
      const { myDisplayName, myProfile } = latest.current;
      const sender = data.peerId || data.from;
      if ((sender === (myDisplayName || myProfile.hostname || myProfile.displayName) || sender === myProfile.ipAddress)
        && data.targetPeerId !== 'self-station') return;
      const keys = [data.peerId, data.from, data.senderIp].filter((key): key is string => !!key);
      clearTyping(keys);
      if (!data.isTyping) return;
      setTypingPeers(previous => {
        const next = new Map(previous);
        keys.forEach(key => next.set(key, Date.now()));
        return next;
      });
      const timer = setTimeout(() => clearTyping(keys), 2500);
      keys.forEach(key => timers.current.set(key, timer));
    });
    const unsubscribeMessages = messengerSocket.on('message', data => {
      if (!data.body || data.type === 'TYPING' || data.type === 'PING') return;
      const { peers, selectedPeerId } = latest.current;
      const target = messageConversation(data, peers);
      if (!target) return;
      const viewed = !data.outgoing && !!selectedPeerId && sameConversation(target, selectedPeerId);
      // Keep side effects outside React's state updater, which StrictMode may replay.
      if (viewed) void messengerApi.markAsRead(selectedPeerId).catch(() => { });
      setMessages(previous => {
        const key = resolveConversation(previous, target);
        const incoming = { ...data, status: viewed ? 'READ' as const : data.status || (data.outgoing ? 'SENDING' as const : 'DELIVERED' as const) };
        return { ...previous, [key]: mergeMessage(previous[key] || [], incoming) };
      });
      if (!data.outgoing) clearTyping([data.senderPeerId, data.from, target].filter((key): key is string => !!key));
    });
    const unsubscribeCleared = messengerSocket.on('messages_cleared', ({ peerId }) => {
      setMessages(previous => clearConversation(previous, peerId));
    });
    const unsubscribePeers = messengerSocket.on('peers', incoming => {
      setPeers(previous => {
        const merged = new Map(previous.map(peer => [peer.id, peer]));
        incoming.forEach(peer => merged.set(peer.id, peer));
        return [...merged.values()];
      });
    });
    messengerSocket.connect();
    return () => {
      unsubscribeTyping(); unsubscribeMessages(); unsubscribeCleared(); unsubscribePeers();
      timers.current.forEach(clearTimeout);
      timers.current.clear();
      messengerSocket.disconnect();
    };
  }, [setMessages, setPeers]);

  const publishTyping = useCallback((target: string, isTyping: boolean) => {
    const { myDisplayName, myProfile } = latest.current;
    messengerSocket.emit('typing', {
      peerId: myDisplayName || myProfile.displayName || myProfile.ipAddress || 'self-station',
      from: myDisplayName || myProfile.displayName, targetPeerId: target, isTyping,
    });
    void messengerApi.sendTypingStatus(target, isTyping);
  }, []);

  const stopTyping = useCallback(() => {
    if (myTypingDebounceTimerRef.current) clearTimeout(myTypingDebounceTimerRef.current);
    myTypingDebounceTimerRef.current = null;
    if (isLocallyTypingRef.current && selectedPeerId) publishTyping(selectedPeerId, false);
    isLocallyTypingRef.current = false;
  }, [selectedPeerId, publishTyping]);

  // A conversation switch sends the stopped event to the previous conversation.
  useEffect(() => stopTyping, [stopTyping]);

  const handleTextareaChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;
    setInputText(value);
    if (!selectedPeerId) return;
    if (!value.trim()) { stopTyping(); return; }
    if (!isLocallyTypingRef.current) {
      isLocallyTypingRef.current = true;
      publishTyping(selectedPeerId, true);
    }
    if (myTypingDebounceTimerRef.current) clearTimeout(myTypingDebounceTimerRef.current);
    myTypingDebounceTimerRef.current = setTimeout(stopTyping, 2000);
  };

  return { inputText, setInputText, typingPeers, myTypingDebounceTimerRef, isLocallyTypingRef, textareaRef, handleTextareaChange, stopTyping };
}
