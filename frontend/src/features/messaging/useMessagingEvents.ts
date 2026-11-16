import type { ChangeEvent } from 'react';
import { LocalTyping, RemoteTyping } from './typing';
import { typingIdentity } from './typingIdentity';
import { reconcilePeers } from '../contacts/peerIdentity';
import { useCallback, useEffect, useRef, useState } from 'react';
import { messengerApi } from '../../services/api';
import { messengerSocket } from '../../services/stomp';
import type { usePeers } from '../contacts/usePeers';
import {registerClearBoundary,survivesClear} from './clearHistory';
import { clearConversation, mergeMessage, messageConversation, resolveConversation, sameConversation } from './messages';
import type { useConversations } from './useConversations';
type Options = Pick<ReturnType<typeof usePeers>, 'myDisplayName' | 'myProfile' | 'peers' | 'setPeers'> & Pick<ReturnType<typeof useConversations>, 'selectedPeerId' | 'setMessages'> & {activeTab:'chats'|'diagnostics'|'groups'};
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
            const keys = typingIdentity(latest.current.peers, latest.current.myProfile, data);
            if (keys.length) remoteTyping.current!.receive(keys[0], keys, data.isTyping, data.counter);
        });
        const unsubscribeMessages = messengerSocket.on('message', data => {
            if (data.groupId) return;
            if (!data.body || data.type === 'TYPING' || data.type === 'PING')
                return;
            const { peers, selectedPeerId } = latest.current;
            const target = messageConversation(data, peers);
            if (!target || !survivesClear(target,data))
                return;
            const viewed = !data.outgoing && latest.current.activeTab==='chats' && document.visibilityState==='visible' && document.hasFocus() && !!selectedPeerId && sameConversation(target, selectedPeerId);
            // Keep side effects outside React's state updater, which StrictMode may replay.
            if (viewed)
                void messengerApi.markAsRead(selectedPeerId,data.id).catch(() => { });
            setMessages(previous => {
                const key = resolveConversation(previous, target);
                const incoming = { ...data, status: viewed ? 'READ' as const : data.status || (data.outgoing ? 'SENDING' as const : 'DELIVERED' as const) };
                return { ...previous, [key]: mergeMessage(previous[key] || [], incoming) };
            });
            if (!data.outgoing)
                clearTyping([data.senderPeerId, data.from, target].filter((key): key is string => !!key));
        });
        const unsubscribeCleared = messengerSocket.on('messages_cleared', ({ peerId,scoped,epoch,through }) => {
 if(scoped){
 if(epoch&&through&&registerClearBoundary(peerId,{epoch,through}))setMessages(previous=>{const key=resolveConversation(previous,peerId);return {...previous,[key]:(previous[key]||[]).filter(m=>survivesClear(peerId,m))}});
 window.dispatchEvent(new CustomEvent('lan_history_scope_changed',{detail:{peerId}}));return;
 }
            setMessages(previous => clearConversation(previous, peerId));
        });
        const unsubscribePeers = messengerSocket.on('peers', incoming => {
            setPeers(previous => reconcilePeers(previous, incoming));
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
        options.peers.filter(peer => peer.status === 'OFFLINE').forEach(peer => remoteTyping.current!.hide([peer.id, ...(peer.aliases || [])]));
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
    const changeInputText = (value:string) => {
        setInputText(value);
        if (selectedPeerId) {
            localTyping.current!.input(selectedPeerId, value);
            isLocallyTypingRef.current = localTyping.current!.active;
        }
    };
    const handleTextareaChange=(event:ChangeEvent<HTMLTextAreaElement>)=>changeInputText(event.target.value);
    return { inputText, setInputText, typingPeers, isLocallyTypingRef, textareaRef, handleTextareaChange, changeInputText, stopTyping };
}
