import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {AlertCircle,CheckCircle2,Info,X} from 'lucide-react';

type Tone = 'error'|'success'|'info';
type Action={label:string;run:()=>void};
type Notice = {id:number;message:string;tone:Tone;actions?:Action[]};
const NotificationContext=createContext<(message:string,tone?:Tone,actions?:Action[])=>void>(()=>{});
export const useNotify=()=>useContext(NotificationContext);

/** One accessible feedback surface shared by file pickers, drops and chat actions. */
export default function Notifications({children}:{children:ReactNode}) {
 const [notices,setNotices]=useState<Notice[]>([]);
 const sequence=useRef(0),timers=useRef(new Set<ReturnType<typeof setTimeout>>());
 useEffect(()=>()=>{timers.current.forEach(clearTimeout);timers.current.clear()},[]);
 const notify=useCallback((message:string,tone:Tone='error',actions?:Action[])=>{
  const id=++sequence.current;
  setNotices(old=>[...old.filter(item=>item.message!==message),{id,message,tone,actions}].slice(-3));
  const timer=setTimeout(()=>{setNotices(old=>old.filter(item=>item.id!==id));timers.current.delete(timer)},tone==='error'?10000:6000);
  timers.current.add(timer);
 },[]);
 return <NotificationContext.Provider value={notify}>{children}<div className="app-notifications" aria-label="Application notifications">{notices.map(item=><div key={item.id} className="app-notification" data-tone={item.tone} role={item.tone==='error'?'alert':'status'}>{item.tone==='error'?<AlertCircle size={19}/>:item.tone==='success'?<CheckCircle2 size={19}/>:<Info size={19}/>}<div><p>{item.message}</p>{item.actions&&<div className="app-notification-actions">{item.actions.map(action=><button type="button" className="ui-button" key={action.label} onClick={action.run}>{action.label}</button>)}</div>}</div><button type="button" className="ui-icon-button" aria-label="Dismiss notification" onClick={()=>setNotices(old=>old.filter(notice=>notice.id!==item.id))}><X size={17}/></button></div>)}</div></NotificationContext.Provider>;
}
