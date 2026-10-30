import {useState} from 'react';
import {Monitor,RefreshCw,Router,Wifi,LifeBuoy} from 'lucide-react';
import Presence from '../../components/ui/Presence';
import TimingDiagnostics from './TimingDiagnostics';
import AdapterDiagnostics from './AdapterDiagnostics';
import type {usePeers} from '../contacts/usePeers';
import type {usePreferences} from '../settings/usePreferences';
import type {useBackendDiagnostics} from './useBackendDiagnostics';

type Props=Pick<ReturnType<typeof usePreferences>,'isLight'> & Pick<ReturnType<typeof usePeers>,'handleRefreshNetwork'|'isRefreshingNetwork'|'peers'|'isPeerSelf'|'myProfile'|'detectedAdapters'|'applyManualIp'> & Pick<ReturnType<typeof useBackendDiagnostics>,'diagInfo'|'timingSnapshot'>;
export default function NetworkDiagnostics({isLight,handleRefreshNetwork,isRefreshingNetwork,peers,isPeerSelf,myProfile,diagInfo,timingSnapshot,detectedAdapters,applyManualIp}:Props){
 const [advanced,setAdvanced]=useState(false);
 const devices=peers.filter(peer=>!isPeerSelf(peer)),online=devices.filter(peer=>peer.status==='ONLINE');
 return <main className="ui-network"><div className="ui-page-heading"><div><h1>Network</h1><p>Your connection and nearby devices, at a glance.</p></div><button className="ui-button" disabled={isRefreshingNetwork} onClick={()=>void handleRefreshNetwork()}><RefreshCw size={16} className={isRefreshingNetwork?'animate-spin':''}/>Refresh</button></div>
 <div className="network-bento">
  <section className="ui-card network-stat"><div className="network-card-heading"><Wifi size={19}/><h2>Messenger connection</h2></div><strong className="network-value"><span className={'ui-status-dot '+(diagInfo.backendReachable?'is-online':'')} aria-hidden="true"/>{diagInfo.backendReachable?'Connected':'Reconnecting…'}</strong><p>{diagInfo.backendReachable?'Ready for local conversations.':'Checking the local messaging service.'}</p></section>
  <section className="ui-card network-stat"><div className="network-card-heading"><Monitor size={19}/><h2>Devices online</h2></div><strong className="network-value">{online.length}<small>of {devices.length} discovered</small></strong><p>Devices running Lymora on your network.</p></section>
  <section className="ui-card network-stat"><div className="network-card-heading"><Router size={19}/><h2>This device</h2></div><strong className="network-value network-address">{myProfile.ipAddress||'Unavailable'}</strong><p>{myProfile.hostname||'Your local address'}</p></section>
  <section className="ui-card network-devices"><div className="network-section-heading"><h2>Nearby devices</h2><span className="ui-count">{devices.length}</span></div>{!devices.length?<div className="network-empty"><Monitor size={26}/><p>Open Lymora on another device connected to the same network.</p></div>:<div className="network-device-list">{devices.map(peer=><div key={peer.id} className="ui-device-row"><span className="ui-avatar" aria-hidden="true"><Monitor size={19}/></span><div><strong>{peer.displayName}</strong><p>{peer.ipAddress}</p></div><Presence online={peer.status==='ONLINE'}/></div>)}</div>}</section>
  <details className="ui-card ui-advanced network-support" onToggle={event=>setAdvanced(event.currentTarget.open)}><summary><LifeBuoy size={19}/><span>Advanced support details</span></summary><p className="ui-muted">Open only when you need to troubleshoot a connection.</p>{advanced&&<div className="ui-advanced-content"><TimingDiagnostics snapshot={timingSnapshot}/><AdapterDiagnostics isLight={isLight} detectedAdapters={detectedAdapters} myProfile={myProfile} applyManualIp={applyManualIp}/></div>}</details>
 </div></main>;
}
