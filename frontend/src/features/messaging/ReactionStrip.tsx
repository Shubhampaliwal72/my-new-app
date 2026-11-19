'use client';

import { useState } from 'react';
import type { MessageReaction } from '../../types/messenger';
import { BackendHttpClient } from '../../services/httpClient';
import { useNotify } from '../../components/ui/Notifications';
import { errorMessage } from '../../types/guards';

const emojis = ['👍','❤️','😂','😮','😢','🙏','🔥','🎉'];
const http = new BackendHttpClient();

export default function ReactionStrip({ target, messageId, reactions = [], eligible = false }: { target:string; messageId:string; reactions?:MessageReaction[]; eligible?:boolean }) {
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),notify=useNotify();
  if(!eligible)return null;
  const toggle=async(emoji:string,active:boolean)=>{
    if(busy)return;
    setBusy(true);
    try {
      await http.request('/api/message-reactions',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({peerId:target,messageId,emoji,active})});
      setOpen(false);
      window.dispatchEvent(new CustomEvent('lan_history_scope_changed',{detail:{peerId:target}}));
    } catch(error) { notify(errorMessage(error,'Your reaction could not be saved.')); }
    finally { setBusy(false); }
  };
  return <div className="message-reactions" aria-label="Message reactions">
    {reactions.map(reaction=><button key={reaction.emoji} type="button" className="message-reaction" aria-pressed={reaction.reactedByMe} aria-label={`${reaction.emoji}, ${reaction.count}${reaction.reactedByMe?', reacted by you':''}`} disabled={busy} onClick={()=>void toggle(reaction.emoji,!reaction.reactedByMe)}>{reaction.emoji}<span>{reaction.count}</span></button>)}
    <div className="message-reaction-picker"><button type="button" className="message-reaction-add" aria-label="Add reaction" aria-expanded={open} disabled={busy} onClick={()=>setOpen(value=>!value)}>＋</button>
      {open&&<div className="message-reaction-options" role="group" aria-label="Choose a reaction">{emojis.map(emoji=><button key={emoji} type="button" aria-label={`React with ${emoji}`} disabled={busy} onClick={()=>void toggle(emoji,true)}>{emoji}</button>)}</div>}
    </div>
  </div>;
}
