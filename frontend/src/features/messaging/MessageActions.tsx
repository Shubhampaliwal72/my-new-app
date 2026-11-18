import {useEffect,useRef,useState} from 'react';
import {Copy,MoreHorizontal,PencilLine,Reply,Trash2} from 'lucide-react';
import FloatingLayer from '../../components/ui/FloatingLayer';
import {useNotify} from '../../components/ui/Notifications';
import LocalMessageEditor from './LocalMessageEditor';
import SharedMessageEditor from './SharedMessageEditor';
import {canEditLocally,type LocalEditableMessage} from './localMessages';
export default function MessageActions({body,reply,remove,local}:{body:string;reply:()=>void;remove:()=>void;local?:{target:string;message:LocalEditableMessage}}){
 const button=useRef<HTMLButtonElement>(null),[open,setOpen]=useState(false),[editing,setEditing]=useState(false),[sharedEditing,setSharedEditing]=useState(false),notify=useNotify();
 useEffect(()=>{
  const row=button.current?.closest('[data-message-id], [data-group-message]');const context=(event:Event)=>{event.preventDefault();setOpen(true)};
  row?.addEventListener('contextmenu',context);return()=>row?.removeEventListener('contextmenu',context);
 },[]);
 const run=(action:()=>void)=>{setOpen(false);button.current?.focus({preventScroll:true});action()};
 return <><button ref={button} type="button" className="message-action-trigger" aria-label="Message actions" data-tooltip="Message actions" data-tooltip-side="top" aria-haspopup="menu" aria-expanded={open} onClick={()=>setOpen(!open)}><MoreHorizontal size={16}/></button>{open&&button.current&&<FloatingLayer anchor={button.current} close={()=>setOpen(false)} className="message-action-popover" label="Message actions" menu><button type="button" role="menuitem" onClick={()=>run(reply)}><Reply size={14}/>Reply</button><button type="button" role="menuitem" onClick={()=>run(()=>{if(!navigator.clipboard)notify('Copy is unavailable. Select the text to copy it.');else void navigator.clipboard.writeText(body).catch(()=>notify('Text could not be copied. Try selecting and copying it.'))})}><Copy size={14}/>Copy text</button>{local&&canEditLocally(local.message)&&local.target!=='self-station'&&<button type="button" role="menuitem" onClick={()=>run(()=>setEditing(true))}><PencilLine size={14}/>Edit for me</button>}{local&&canEditLocally(local.message)&&local.message.sharedEdit?.eligible&&local.target!=='self-station'&&<button type="button" role="menuitem" onClick={()=>run(()=>setSharedEditing(true))}><PencilLine size={14}/>Edit for everyone</button>}<button type="button" role="menuitem" onClick={()=>run(remove)}><Trash2 size={14}/>Delete for me</button></FloatingLayer>}{editing&&local&&<LocalMessageEditor target={local.target} message={local.message} close={()=>setEditing(false)}/>}{sharedEditing&&local&&<SharedMessageEditor target={local.target} message={local.message} close={()=>setSharedEditing(false)}/>}</>;
}
