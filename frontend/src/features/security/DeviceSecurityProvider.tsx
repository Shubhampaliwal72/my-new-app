import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {securityStatus,openDeviceSecurity,type SecurityStatus} from './api';
import {useNotify} from '../../components/ui/Notifications';
import {deviceSecuritySummary,type SecurityModel} from './securitySummary';

const Context=createContext<SecurityModel>(null);
export const useDeviceSecurity=()=>useContext(Context);

/** One bounded poller, shared by the dialog, requests and conversation controls. */
export default function DeviceSecurityProvider({children}:{children:ReactNode}){
 const [status,setStatus]=useState<SecurityStatus|null>(null),[error,setError]=useState('');
 const seen=useRef(new Set<string>()),notify=useNotify();
 useEffect(()=>{
  let disposed=false,busy=false,queued=false,generation=0;
  const refresh=async()=>{
   if(disposed)return;
   if(busy){queued=true;return}
   busy=true;const requestGeneration=generation;
   try{
    const next=await securityStatus();if(disposed||requestGeneration!==generation)return;
    setStatus(next);setError('');
    const live=new Set((next.sessions||[]).filter(s=>s.state==='compare'&&s.expiresAt>Date.now()).map(s=>s.id));
    for(const id of seen.current)if(!live.has(id))seen.current.delete(id);
    for(const request of next.sessions||[])if(!request.outgoing&&request.state==='compare'&&request.expiresAt>Date.now()&&!seen.current.has(request.id)){
     seen.current.add(request.id);notify('Incoming device pairing request. Compare the code on both PCs.','info',[{label:'Review request',run:()=>openDeviceSecurity()}]);
    }
   }catch{if(!disposed&&requestGeneration===generation){setStatus(null);setError('Device pairing status is unavailable. Sending stays paused until it can be checked.')}}
   finally{busy=false;if(queued&&!disposed){queued=false;void refresh()}}
  };
  void refresh();const timer=window.setInterval(()=>{if(!document.hidden)void refresh()},1500);
  const update=(event:Event)=>{
   if(event instanceof CustomEvent&&event.detail?.changed){generation++;setStatus(null);setError('')}
   void refresh();
  };
  const visibility=()=>{if(!document.hidden)void refresh()};
  window.addEventListener('lymora:security-refresh',update);window.addEventListener('focus',update);document.addEventListener('visibilitychange',visibility);
  return()=>{disposed=true;clearInterval(timer);window.removeEventListener('lymora:security-refresh',update);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',visibility)};
 },[notify]);
 const pending=(status?.sessions||[]).filter(s=>['compare','confirming','waiting'].includes(s.state)&&s.expiresAt>Date.now());
 return <Context.Provider value={{status,error}}>{children}{pending.length>0&&<aside className="pairing-request-alert" aria-label="Pending device pairing"><button className="ui-button" onClick={()=>openDeviceSecurity()}>Review pairing requests ({pending.length})</button></aside>}</Context.Provider>;
}

export function ConversationPairingNotice({target,empty=true}:{target:string;empty?:boolean}){
 const model=useDeviceSecurity();if(target==='self-station')return null;
 const summary=deviceSecuritySummary(model,target),paired=summary.state==='paired';
 if(paired&&!empty)return null;
 return <aside className="connection-notice" aria-label="Device pairing status" data-security-state={summary.state}><p>{paired?'Codes confirmed for this saved key. Messages and files require an authenticated encrypted connection.':summary.description}</p><button className="ui-button" onClick={()=>openDeviceSecurity(target)}>{paired?'Device details':'Review device'}</button></aside>;
}
