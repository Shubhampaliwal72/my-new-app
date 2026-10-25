import { useState } from 'react';
import { CheckCircle2, Monitor, RefreshCw, Wifi } from 'lucide-react';
import TimingDiagnostics from './TimingDiagnostics';
import AdapterDiagnostics from './AdapterDiagnostics';
import type { usePeers } from '../contacts/usePeers';
import type { usePreferences } from '../settings/usePreferences';
import type { useBackendDiagnostics } from './useBackendDiagnostics';
type Props = Pick<ReturnType<typeof usePreferences>, 'isLight'> & Pick<ReturnType<typeof usePeers>, 'handleRefreshNetwork' | 'isRefreshingNetwork' | 'peers' | 'isPeerSelf' | 'myProfile' | 'detectedAdapters' | 'applyManualIp'> & Pick<ReturnType<typeof useBackendDiagnostics>, 'diagInfo' | 'timingSnapshot'>;
export default function NetworkDiagnostics({ isLight, handleRefreshNetwork, isRefreshingNetwork, peers, isPeerSelf, myProfile, diagInfo, timingSnapshot, detectedAdapters, applyManualIp }: Props) {
    const [advanced, setAdvanced] = useState(false);
    const devices = peers.filter(peer => !isPeerSelf(peer));
    const online = devices.filter(peer => peer.status === 'ONLINE');
    return <main className="ui-network">
    <div className="ui-page-heading">
    <div>
    <h1>Network</h1>
    <p>Connection status and devices nearby.</p>
    </div>
    <button className="ui-button" disabled={isRefreshingNetwork} onClick={() => void handleRefreshNetwork()}>
    <RefreshCw size={16} className={isRefreshingNetwork ? 'animate-spin' : ''}/>Refresh</button>
    </div>
    <div className="ui-summary-grid">
    <section className="ui-card">
    <Wifi size={20}/>
    <small>Messenger connection</small>
    <strong>{diagInfo.backendReachable ? 'Connected' : 'Reconnecting…'}
    </strong>
    <p>{diagInfo.backendReachable ? 'Ready for local conversations.' : 'Checking the local messaging service.'}
    </p>
    </section>
    <section className="ui-card">
    <Monitor size={20}/>
    <small>Devices online</small>
    <strong>{online.length}
    </strong>
    <p>{devices.length} {devices.length === 1 ? 'device' : 'devices'} discovered on your network.</p>
    </section>
    <section className="ui-card">
    <CheckCircle2 size={20}/>
    <small>Your address</small>
    <strong className="ui-address">{myProfile.ipAddress || 'Unavailable'}
    </strong>
    <p>{myProfile.hostname || 'This device'}
    </p>
    </section>
    </div>
    <section className="ui-card">
    <h2>Your devices</h2>{devices.length === 0 ? <p className="ui-muted">Open the messenger on another device connected to the same network.</p> : devices.map(peer => <div key={peer.id} className="ui-device-row">
        <div className="ui-avatar">
        <Monitor size={20}/>
        </div>
        <div>
        <strong>{peer.displayName}
        </strong>
        <p>{peer.ipAddress}
        </p>
        </div>
        <span className={'ui-badge ' + (peer.status === 'ONLINE' ? 'is-online' : '')}>{peer.status === 'ONLINE' ? 'Online' : 'Offline'}
        </span>
        </div>)}
    </section>
    <details className="ui-card ui-advanced" onToggle={event => setAdvanced(event.currentTarget.open)}>
    <summary>Advanced support details</summary>
    <p className="ui-muted">Connection evidence and diagnostics for troubleshooting.</p>{advanced && <div className="ui-advanced-content">
        <TimingDiagnostics snapshot={timingSnapshot}/>
        <AdapterDiagnostics isLight={isLight} detectedAdapters={detectedAdapters} myProfile={myProfile} applyManualIp={applyManualIp}/>
        </div>}
    </details>
    </main>;
}
