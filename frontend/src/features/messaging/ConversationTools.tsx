import type {ReactNode} from 'react';
import {CalendarClock,ImageIcon,Search} from 'lucide-react';

export default function ConversationTools({search,schedule,gallery,disabled=false,group=false,children}:{search:()=>void;schedule:()=>void;gallery:()=>void;disabled?:boolean;group?:boolean;children?:ReactNode}){
 return <div className="conversation-header-actions" role="group" aria-label="Conversation actions">
  <button type="button" className="ui-icon-button" aria-label={group?'Search group messages':'Search message history'} data-tooltip="Search this conversation" data-tooltip-side="bottom" onClick={search}><Search size={18}/></button>
  <button type="button" className="ui-icon-button" aria-label={group?'Schedule a group message':'Schedule a message'} data-tooltip="Schedule a message" data-tooltip-side="bottom" disabled={disabled} onClick={schedule}><CalendarClock size={18}/></button>
  <button type="button" className="ui-icon-button" aria-label="Shared images" data-tooltip="Shared images" data-tooltip-side="bottom" onClick={gallery}><ImageIcon size={18}/></button>
  {children}
 </div>;
}
