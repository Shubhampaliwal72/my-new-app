import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { messengerApi } from '../../services/api';
import type { ConversationMessages } from '../../types/messenger';
import type { usePeers } from '../contacts/usePeers';
import { MESSAGE_STORAGE_KEY, markConversationRead, readPersistedMessages, resolveConversation, unreadCounts, reconcilePeerConversations } from './messages';
import { peerForKey } from '../contacts/peerIdentity';
import {readLocalEdit,isRecord} from '../../types/guards';
import {authoritativeClearHistory} from './clearHistory';
import {latestLocalEdit} from './localMessages';
import {messengerSocket} from '../../services/stomp';

type Options = Pick<ReturnType<typeof usePeers>, 'selfPeer' | 'peers'> & {activeTab:'chats'|'diagnostics'|'groups'};

export function useConversations({ selfPeer, peers,activeTab }: Options) {
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConversationMessages>(() => {
    try { return readPersistedMessages(JSON.parse(localStorage.getItem(MESSAGE_STORAGE_KEY) || '{}')); }
    catch { return {}; }
  });

  const messagesRef=useRef(messages);messagesRef.current=messages;
  useEffect(()=>{
    const changed=(event:Event)=>{
      const detail=(event as CustomEvent<unknown>).detail;
      if(!isRecord(detail)||typeof detail.target!=='string'||typeof detail.id!=='string')return;
      const edit=readLocalEdit(detail.localEdit),target=detail.target,id=detail.id;
      if(!edit||target.startsWith('group:'))return;
      setMessages(previous=>{const key=resolveConversation(previous,target);return {...previous,[key]:(previous[key]||[]).map(message=>message.id===id?{...message,localEdit:latestLocalEdit(message.localEdit,edit)}:message)}});
    };
    window.addEventListener('lan_local_history_changed',changed);
    return()=>window.removeEventListener('lan_local_history_changed',changed);
  },[]);

  useEffect(() => {
    setMessages(previous => reconcilePeerConversations(previous,peers));
    const current = peerForKey(peers,selectedPeerId || undefined);
    if (current && current.id !== selectedPeerId) setSelectedPeerId(current.id);
  }, [peers,selectedPeerId]);

  useEffect(() => {
    try { localStorage.setItem(MESSAGE_STORAGE_KEY, JSON.stringify(messages)); }
    catch { console.warn('[Messages] Local history could not be persisted. Backend history is still available.'); }
  }, [messages]);

  const markLocalConversationAsRead = useCallback((peerId: string) => {
    if(activeTab!=='chats'||document.visibilityState!=='visible'||!document.hasFocus())return;
    setMessages(previous => markConversationRead(previous, peerId));
    messengerApi.markAsRead(peerId).catch(() => console.warn('[Messages] Read receipt could not be sent.'));
  }, [activeTab]);

  useEffect(() => {
    if (selectedPeerId && selectedPeerId !== 'self-station') markLocalConversationAsRead(selectedPeerId);
  }, [selectedPeerId, markLocalConversationAsRead]);

  useEffect(()=>{
    const readVisible=()=>{if(selectedPeerId&&selectedPeerId!=='self-station')markLocalConversationAsRead(selectedPeerId)};
    window.addEventListener('focus',readVisible);document.addEventListener('visibilitychange',readVisible);
    return()=>{window.removeEventListener('focus',readVisible);document.removeEventListener('visibilitychange',readVisible)};
  },[selectedPeerId,markLocalConversationAsRead]);

  useEffect(() => {
    if (!selectedPeerId || selectedPeerId === 'self-station') return;
    let cancelled = false, inFlight = false;
    messengerApi.prewarmPeer(selectedPeerId);
    const sync = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const startKey=resolveConversation(messagesRef.current,selectedPeerId);
        const started=messagesRef.current[startKey]||[];
        const snapshot=await messengerApi.getConversationState(selectedPeerId);
        const history=snapshot.messages;
        if (!cancelled) setMessages(previous => {
          const key = resolveConversation(previous, selectedPeerId);
          const next=authoritativeClearHistory(selectedPeerId,previous[key]||[],started,history,snapshot);
          return next?{ ...previous, [key]: next }:previous;
        });
        if(!cancelled&&history.some(message=>!message.outgoing&&message.status!=='READ'))markLocalConversationAsRead(selectedPeerId);
      } catch { /* Preserve the conversation during a disconnection; the next sync retries. */ }
      finally { inFlight = false; }
    };
    void sync();
    const unsubscribeEdits=messengerSocket.on('messages_edited',sync);
    window.addEventListener('lan_socket_reconnected', sync);
    window.addEventListener('focus', sync);
    window.addEventListener('lan_history_scope_changed',sync);
    const interval = setInterval(sync, 2000);
    return () => {
      cancelled = true;
      unsubscribeEdits();
      clearInterval(interval);
      window.removeEventListener('lan_socket_reconnected', sync);
      window.removeEventListener('focus', sync);
      window.removeEventListener('lan_history_scope_changed',sync);
    };
  }, [selectedPeerId,markLocalConversationAsRead]);


  const selectedPeer = selectedPeerId === 'self-station' ? selfPeer : peerForKey(peers,selectedPeerId || undefined) || null;
  const peerUnreadCounts = useMemo(() => unreadCounts(messages), [messages]);
  const totalUnreadCount = Object.values(peerUnreadCounts).reduce((sum, count) => sum + count, 0);
  return { selectedPeerId, setSelectedPeerId, messages, setMessages, markLocalConversationAsRead, selectedPeer, peerUnreadCounts, totalUnreadCount };
}
