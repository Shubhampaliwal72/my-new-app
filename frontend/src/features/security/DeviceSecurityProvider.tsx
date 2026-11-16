import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {securityStatus,openDeviceSecurity,isPaired,type SecurityStatus} from './api';
import {useNotify} from '../../components/ui/Notifications';

const Context=createContext<{status:SecurityStatus|null;error:string}|null>(null);
export const useDeviceSecurity=()=>useContext(Context);

/** One bounded poller, shared by the dialog, requests and conversation controls. */
export default function DeviceSecurityProvider({children}:{children:ReactNode}){
 const [status,setStatus]=useState<SecurityStatus|null>(null),[error,setError]=useState('');
 const seen=useRef(new Set<string>()),notify=useNotify();
 useEffect(()=>{
  let disposed=false,busy=false;
  const refresh=async()=>{
   if(busy||disposed)return;busy=true;
   try{
    const next=await securityStatus();if(disposed)return;
    setStatus(next);setError('');
    const live=new Set((next.sessions||[]).filter(s=>s.state==='compare').map(s=>s.id));
    for(const id of seen.current)if(!live.has(id))seen.current.delete(id);
    for(const request of next.sessions||[])if(!request.outgoing&&request.state==='compare'&&!seen.current.has(request.id)){
     seen.current.add(request.id);notify('Incoming device pairing request. Compare the code on both PCs.','info',[{label:'Review request',run:()=>openDeviceSecurity()}]);
    }
   }catch{if(!disposed){setStatus(null);setError('Device pairing status is unavailable. Sending stays paused until it can be checked.')}}
   finally{busy=false}
  };
  void refresh();const timer=window.setInterval(()=>{if(!document.hidden)void refresh()},1500);
  const update=()=>void refresh();window.addEventListener('lymora:security-refresh',update);window.addEventListener('focus',update);
  return()=>{disposed=true;clearInterval(timer);window.removeEventListener('lymora:security-refresh',update);window.removeEventListener('focus',update)};
 },[notify]);
 const pending=(status?.sessions||[]).filter(s=>s.state==='compare'||s.state==='confirming'||s.state==='waiting');
 return <Context.Provider value={{status,error}}>{children}{pending.length>0&&<aside className="pairing-request-alert" aria-label="Pending device pairing"><button className="ui-button" onClick={()=>openDeviceSecurity()}>Review pairing requests ({pending.length})</button></aside>}</Context.Provider>;
}

export function ConversationPairingNotice({target}:{target:string}){
 const model=useDeviceSecurity();if(target==='self-station')return null;
 const contact=model?.status?.contacts.find(c=>c.conversation===target||c.deviceId===target);
 const paired=isPaired(contact);
 return <aside className="connection-notice" aria-label="Device pairing status"><p>{paired?'Codes confirmed on both PCs. Messages and files require a paired encrypted connection.':model?.error||'Pair this device before messaging. Your saved history remains available.'}</p><button className="ui-button" onClick={()=>openDeviceSecurity(target)}>{paired?'Device details':'Review device'}</button></aside>;
}
