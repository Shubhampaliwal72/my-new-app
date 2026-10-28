import { useEffect, useMemo, useRef, useState } from "react";
import type { Message } from "../../types/messenger";
import type { useConversations } from './useConversations';

type Options = Pick<ReturnType<typeof useConversations>, 'selectedPeerId' | 'selectedPeer' | 'messages'>;
const EMPTY_MESSAGES: Message[] = [];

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

  const [focus,setFocus]=useState<{peer:string;id:string}|null>(null);
  const [visibleMessageCount, setVisibleMessageCount] = useState<number>(60);

  useEffect(() => {
    setVisibleMessageCount(60);
    setFocus(previous=>previous?.peer===selectedPeerId?previous:null);
  }, [selectedPeerId]);

  const rawMessages = useMemo(()=>(selectedPeer ? messages[selectedPeer.id] || EMPTY_MESSAGES : EMPTY_MESSAGES).filter(message=>!message.deletedAt),[messages,selectedPeer]);

  const totalMessagesCount = rawMessages.length;

  const focusedMessageId=focus?.peer===selectedPeerId?focus.id:null;
  const hasOlderMessages = !focusedMessageId&&totalMessagesCount > visibleMessageCount;

  const displayedMessages = useMemo(() => {
    const index=focusedMessageId?rawMessages.findIndex(message=>message.id===focusedMessageId):-1;
    if(index>=0)return rawMessages.slice(Math.max(0,index-25),index+26);
    return hasOlderMessages ? rawMessages.slice(totalMessagesCount - visibleMessageCount) : rawMessages;
  }, [rawMessages, hasOlderMessages, totalMessagesCount, visibleMessageCount, focusedMessageId]);

  const dayGroups = useMemo(() => {
    const groups: { label: string; msgs: Message[] }[] = [];

  displayedMessages.forEach((m) => {
    const label = getDayLabel(m.timestamp);
    const last = groups[groups.length - 1];
    if (last && last.label === label) {
      last.msgs.push(m);
    } else {
      groups.push({ label, msgs: [m] });
    }
  });
    return groups;
  }, [displayedMessages]);

  const chatScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [rawMessages.length, selectedPeerId]);
  useEffect(()=>{if(!focusedMessageId)return;const frame=requestAnimationFrame(()=>{const element=chatScrollRef.current?.querySelector<HTMLElement>('[data-message-id="'+CSS.escape(focusedMessageId)+'"]');if(element){element.dataset.searchMatch='true';element.scrollIntoView({block:'center'});element.focus({preventScroll:true})}});return()=>cancelAnimationFrame(frame)},[focusedMessageId,displayedMessages]);
  return { focusedMessageId,focusMessage:(peer:string,id:string)=>setFocus({peer,id}),clearMessageFocus:()=>setFocus(null),visibleMessageCount, setVisibleMessageCount, totalMessagesCount, hasOlderMessages, dayGroups, chatScrollRef };
}
