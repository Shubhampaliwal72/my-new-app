import type { ChangeEvent } from 'react';
import { LocalTyping, RemoteTyping } from './typing';
import { useCallback, useEffect, useRef, useState } from 'react';
import { messengerApi } from '../../services/api';
import { messengerSocket } from '../../services/stomp';
import type { usePeers } from '../contacts/usePeers';
import { clearConversation, mergeMessage, messageConversation, resolveConversation, sameConversation } from './messages';
import type { useConversations } from './useConversations';
type Options = Pick<ReturnType<typeof usePeers>, 'myDisplayName' | 'myProfile' | 'peers' | 'setPeers'> & Pick<ReturnType<typeof useConversations>, 'selectedPeerId' | 'setMessages'>;
/** Owns the screen's one socket subscription lifecycle and ephemeral typing state. */
export function useMessagingEvents(options: Options) {
    const { selectedPeerId, setMessages, setPeers } = options;
    const latest = useRef(options);
    latest.current = options;
    const [inputText, setInputText] = useState('');
    const [typingPeers, setTypingPeers] = useState<Map<string, number>>(new Map());
    const remoteTyping = useRef<RemoteTyping | null>(null);
    if (!remoteTyping.current)
        remoteTyping.current = new RemoteTyping(setTypingPeers);
    const isLocallyTypingRef = useRef(false);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    useEffect(() => {
        const clearTyping = (keys: string[]) => remoteTyping.current!.hide(keys);
        const unsubscribeTyping = messengerSocket.on('typing', data => {
            const { myDisplayName, myProfile } = latest.current;
            const sender = data.peerId || data.from;
            if (!sender)
                return;
            if ((sender === (myDisplayName || myProfile.hostname || myProfile.displayName) || sender === myProfile.ipAddress)
                && data.targetPeerId !== 'self-station')
                return;
            const keys = [data.peerId, data.from, data.senderIp].filter((key): key is string => !!key);
            if (latest.current.peers.some(peer => keys.includes(peer.id) && peer.status === 'OFFLINE'))
                return;
            remoteTyping.current!.receive(sender, keys, data.isTyping, data.counter);
        });
        const unsubscribeMessages = messengerSocket.on('message', data => {
            if (!data.body || data.type === 'TYPING' || data.type === 'PING')
                return;
            const { peers, selectedPeerId } = latest.current;
            const target = messageConversation(data, peers);
            if (!target)
                return;
            const viewed = !data.outgoing && !!selectedPeerId && sameConversation(target, selectedPeerId);
            // Keep side effects outside React's state updater, which StrictMode may replay.
            if (viewed)
                void messengerApi.markAsRead(selectedPeerId).catch(() => { });
            setMessages(previous => {
                const key = resolveConversation(previous, target);
                const incoming = { ...data, status: viewed ? 'READ' as const : data.status || (data.outgoing ? 'SENDING' as const : 'DELIVERED' as const) };
                return { ...previous, [key]: mergeMessage(previous[key] || [], incoming) };
            });
            if (!data.outgoing)
                clearTyping([data.senderPeerId, data.from, target].filter((key): key is string => !!key));
        });
        const unsubscribeCleared = messengerSocket.on('messages_cleared', ({ peerId }) => {
            setMessages(previous => clearConversation(previous, peerId));
        });
        const unsubscribePeers = messengerSocket.on('peers', incoming => {
            incoming.filter(peer => peer.status === 'OFFLINE').forEach(peer => clearTyping([peer.id, peer.displayName, peer.ipAddress]));
            setPeers(previous => {
                const merged = new Map(previous.map(peer => [peer.id, peer]));
                incoming.forEach(peer => merged.set(peer.id, peer));
                return [...merged.values()];
            });
        });
        messengerSocket.connect();
        return () => {
            unsubscribeTyping();
            unsubscribeMessages();
            unsubscribeCleared();
            unsubscribePeers();
            remoteTyping.current!.dispose();
            messengerSocket.disconnect();
        };
    }, [setMessages, setPeers]);
    useEffect(() => {
        options.peers.filter(peer => peer.status === 'OFFLINE').forEach(peer => remoteTyping.current!.hide([peer.id, peer.displayName, peer.ipAddress]));
    }, [options.peers]);
    const localTyping = useRef<LocalTyping | null>(null);
    if (!localTyping.current)
        localTyping.current = new LocalTyping((target, typing, counter) => {
            isLocallyTypingRef.current = typing;
            if (target === 'self-station')
                setTypingPeers(previous => new Map(previous));
            void messengerApi.sendTypingStatus(target, typing, counter);
        });
    const stopTyping = useCallback(() => { localTyping.current!.stop(); isLocallyTypingRef.current = false; }, []);
    useEffect(() => () => stopTyping(), [selectedPeerId, stopTyping]);
    const handleTextareaChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
        const value = event.target.value;
        setInputText(value);
        if (selectedPeerId) {
            localTyping.current!.input(selectedPeerId, value);
            isLocallyTypingRef.current = localTyping.current!.active;
        }
    };
    return { inputText, setInputText, typingPeers, isLocallyTypingRef, textareaRef, handleTextareaChange, stopTyping };
}
