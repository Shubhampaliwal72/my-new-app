import {Check} from 'lucide-react';
import {useState} from 'react';
import {useNotify} from '../../components/ui/Notifications';
import type {usePeers} from '../contacts/usePeers';
import type {usePreferences} from '../settings/usePreferences';
type Props=Pick<ReturnType<typeof usePreferences>,'isLight'> & Pick<ReturnType<typeof usePeers>,'detectedAdapters'|'myProfile'|'applyManualIp'>;
export default function AdapterDiagnostics({detectedAdapters,myProfile,applyManualIp}:Props){
 const [busy,setBusy]=useState(false),notify=useNotify();
 const bind=async(ip:string)=>{setBusy(true);try{if(!await applyManualIp(ip))notify('Could not select that network adapter. Try again.')}catch{notify('Could not select that network adapter. Try again.')}finally{setBusy(false)}};
 return <section className="network-support-panel"><h3>Network adapters</h3>{!detectedAdapters.length?<p className="ui-muted">No adapters detected yet.</p>:detectedAdapters.map(adapter=><div key={adapter.ip} className="network-adapter"><div><strong>{adapter.name}</strong><small>{adapter.ip}{adapter.hasGateway?' · Gateway route':''}</small></div>{myProfile.ipAddress===adapter.ip?<span className="network-active"><Check size={14}/>Active</span>:<button type="button" className="ui-button" disabled={busy} onClick={()=>void bind(adapter.ip)}>Use</button>}</div>)}</section>;
}
