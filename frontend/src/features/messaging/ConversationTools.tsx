import {useState,type ReactNode} from 'react';
import {CalendarClock,ImageIcon,Search,ShieldAlert} from 'lucide-react';
import SharedDeletionStatusDialog from './SharedDeletionStatusDialog';

export default function ConversationTools({search,schedule,gallery,disabled=false,group=false,sharedDeleteTarget,children}:{search:()=>void;schedule:()=>void;gallery:()=>void;disabled?:boolean;group?:boolean;sharedDeleteTarget?:string;children?:ReactNode}){
 const [showDeleteStatus,setShowDeleteStatus]=useState(false);
 return <div className="conversation-header-actions" role="group" aria-label="Conversation actions">
  <button type="button" className="ui-icon-button" aria-label={group?'Search group messages':'Search message history'} data-tooltip="Search this conversation" data-tooltip-side="bottom" onClick={search}><Search size={18}/></button>
  <button type="button" className="ui-icon-button" aria-label={group?'Schedule a group message':'Schedule a message'} data-tooltip="Schedule a message" data-tooltip-side="bottom" disabled={disabled} onClick={schedule}><CalendarClock size={18}/></button>
  <button type="button" className="ui-icon-button" aria-label="Shared images" data-tooltip="Shared images" data-tooltip-side="bottom" onClick={gallery}><ImageIcon size={18}/></button>
  {sharedDeleteTarget&&<button type="button" className="ui-icon-button" aria-label="Shared deletion status" data-tooltip="Shared deletion status" data-tooltip-side="bottom" onClick={()=>setShowDeleteStatus(true)}><ShieldAlert size={18}/></button>}
  {children}
  {showDeleteStatus&&sharedDeleteTarget&&<SharedDeletionStatusDialog peerId={sharedDeleteTarget} close={()=>setShowDeleteStatus(false)}/>}
 </div>;
}
