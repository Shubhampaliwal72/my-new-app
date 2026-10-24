import { AlertTriangle, Check, Copy, RefreshCw, Terminal } from "lucide-react";
import { CONFIG } from "../../config/env";
import { useTimeouts } from '../../utils/useTimeouts';
import type { usePeers } from '../contacts/usePeers';
import type { useMessageWindow } from '../messaging/useMessageWindow';
import type { usePreferences } from '../settings/usePreferences';
import AdapterDiagnostics from './AdapterDiagnostics';
import DiscoveryDiagnostics from './DiscoveryDiagnostics';
import ProcessDiagnostics from './ProcessDiagnostics';
import TimingDiagnostics from "./TimingDiagnostics";
import TransportDiagnostics from './TransportDiagnostics';
import type { useBackendDiagnostics } from './useBackendDiagnostics';
import type { useProcessMetrics } from './useProcessMetrics';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight'>
  & Pick<ReturnType<typeof usePeers>, 'handleRefreshNetwork' | 'isRefreshingNetwork' | 'peers' | 'isPeerSelf' | 'onlineRemotePeersCount' | 'myProfile' | 'reconnectOfflinePeers' | 'isReconnectingPeers' | 'offlinePeersCount' | 'reconnectionStats' | 'lastReconnectedPeer' | 'detectedAdapters' | 'applyManualIp'>
  & Pick<ReturnType<typeof useBackendDiagnostics>, 'timingSnapshot' | 'diagInfo' | 'isAppearOffline' | 'setCopiedCmd' | 'copiedCmd'>
  & Pick<ReturnType<typeof useProcessMetrics>, 'fetchProcessMetrics' | 'isLoadingMetrics' | 'processMetrics'>
  & Pick<ReturnType<typeof useMessageWindow>, 'visibleMessageCount'>;

export default function NetworkDiagnostics({
  isLight,
  handleRefreshNetwork,
  isRefreshingNetwork,
  timingSnapshot,
  diagInfo,
  isAppearOffline,
  peers,
  isPeerSelf,
  setCopiedCmd,
  copiedCmd,
  fetchProcessMetrics,
  isLoadingMetrics,
  processMetrics,
  visibleMessageCount,
  onlineRemotePeersCount,
  myProfile,
  reconnectOfflinePeers,
  isReconnectingPeers,
  offlinePeersCount,
  reconnectionStats,
  lastReconnectedPeer,
  detectedAdapters,
  applyManualIp
}: Props) {
  const schedule = useTimeouts();
  return (<main className="flex-1 h-full overflow-y-auto p-6 sm:p-8 relative">
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className={`text-base font-bold font-sans tracking-tight ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
            Network Diagnostics &amp; Topology
          </h2>
          <p className={`text-xs font-sans mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            Real-time local interface binding, socket transport ports, and subnet discovery routing.
          </p>
        </div>
        <button
          onClick={handleRefreshNetwork}
          disabled={isRefreshingNetwork}
          className={`px-3 py-1.5 rounded-xl border text-xs font-sans font-medium flex items-center gap-2 cursor-pointer transition-all duration-200 backdrop-blur-md active:scale-95 ${isLight
            ? 'border-slate-200/90 bg-white/80 hover:bg-white text-slate-700 shadow-xs'
            : 'border-white/10 bg-slate-800/60 hover:bg-slate-800/90 text-slate-200'
            }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingNetwork ? 'animate-spin text-emerald-400' : ''}`} />
          <span>Re-scan Interfaces</span>
        </button>
      </div>

      <TimingDiagnostics snapshot={timingSnapshot} />

      {/* Requirement 6: Failure Warning Banner */}
      {diagInfo.packetsRecv === 0 && diagInfo.packetsSent > 2 && (
        <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-200 flex items-start gap-3 backdrop-blur-xl animate-in fade-in-50">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs space-y-1">
            <span className="font-bold text-amber-300 block text-sm">
              This PC is not receiving discovery packets. Check Windows Firewall or network isolation.
            </span>
            <p className="text-amber-200/90 leading-relaxed">
              Outbound discovery broadcasts are actively sending ({diagInfo.packetsSent} sent), but 0 inbound UDP packets have been received. Windows Firewall or router AP isolation is dropping incoming port 8888 datagrams.
            </p>
          </div>
        </div>
      )}

      {/* Requirement 7: Non-blocking Firewall & Listener Fix Card with Command Buttons */}
      {(diagInfo.bindFailed || (!diagInfo.udpBound && !isAppearOffline) || (diagInfo.packetsRecv === 0 && diagInfo.packetsSent > 2) || (diagInfo.uptimeSeconds >= 60 && diagInfo.packetsRecv === 0 && peers.filter((p) => !isPeerSelf(p)).length > 0)) && (
        <div
          className={`p-5 rounded-3xl border space-y-3.5 backdrop-blur-2xl shadow-xl ${isLight ? 'bg-amber-50/80 border-amber-200 shadow-amber-500/5' : 'bg-amber-950/20 border-amber-500/25 shadow-amber-950/40'
            }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center border border-amber-500/30 shrink-0">
                <Terminal className="w-4 h-4 text-amber-400" />
              </div>
              <div>
                <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-amber-900' : 'text-amber-300'}`}>
                  Windows Firewall Inbound Allow Configuration
                </h3>
                <p className={`text-[11px] ${isLight ? 'text-amber-800' : 'text-amber-200/80'}`}>
                  {diagInfo.bindFailed
                    ? 'UDP Discovery listener failed to bind to 0.0.0.0:8888. Port may be occupied or blocked.'
                    : 'No inbound UDP discovery datagrams received. Allow inbound UDP 8888 and TCP 8889 on this machine:'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              onClick={() => {
                const cmd = `New-NetFirewallRule -DisplayName "${CONFIG.appName} Discovery UDP" -Direction Inbound -LocalPort 8888 -Protocol UDP -Action Allow -Profile Any; New-NetFirewallRule -DisplayName "${CONFIG.appName} Messaging TCP" -Direction Inbound -LocalPort 8889 -Protocol TCP -Action Allow -Profile Any`;
                navigator.clipboard.writeText(cmd);
                setCopiedCmd('powershell');
                schedule(() => setCopiedCmd(null), 2500);
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/35 text-amber-300 text-xs font-medium flex items-center gap-2 transition-all cursor-pointer active:scale-95 shadow-xs"
            >
              {copiedCmd === 'powershell' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCmd === 'powershell' ? 'PowerShell Command Copied!' : 'Copy PowerShell Firewall Command'}</span>
            </button>

            <button
              onClick={() => {
                const cmd = `netsh advfirewall firewall add rule name="${CONFIG.appName} Discovery UDP" dir=in action=allow protocol=UDP localport=8888 profile=any & netsh advfirewall firewall add rule name="${CONFIG.appName} Messaging TCP" dir=in action=allow protocol=TCP localport=8889 profile=any`;
                navigator.clipboard.writeText(cmd);
                setCopiedCmd('netsh');
                schedule(() => setCopiedCmd(null), 2500);
              }}
              className={`px-3.5 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition-all cursor-pointer active:scale-95 shadow-xs ${isLight
                ? 'bg-white/80 border-slate-300 hover:bg-white text-slate-800'
                : 'bg-slate-800/80 border-white/10 hover:bg-slate-800 text-slate-200'
                }`}
            >
              {copiedCmd === 'netsh' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCmd === 'netsh' ? 'Netsh Command Copied!' : 'Copy Netsh Command'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Requirement 15: WebSocket State, Last Event Received Time, and Last Message Round-Trip Time */}
      <TransportDiagnostics isLight={isLight} diagInfo={diagInfo} />

      {/* Requirement 10: Process Working Set and RAM Diagnostics */}
      <ProcessDiagnostics
        isLight={isLight}
        fetchProcessMetrics={fetchProcessMetrics}
        isLoadingMetrics={isLoadingMetrics}
        processMetrics={processMetrics}
        visibleMessageCount={visibleMessageCount}
      />

      {/* Core P2P Engine & Discovery Diagnostics Status Block (Requirement 6 & 13) */}
      <DiscoveryDiagnostics isLight={isLight} diagInfo={diagInfo} isAppearOffline={isAppearOffline} peers={peers} isPeerSelf={isPeerSelf} onlineRemotePeersCount={onlineRemotePeersCount} />

      {/* Station Binding Overview Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div
          className={`p-5 rounded-3xl border backdrop-blur-xl shadow-lg ${isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/20'
            }`}
        >
          <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 block">
            Active Station IP
          </span>
          <div className="text-sm font-semibold font-mono text-emerald-500 dark:text-emerald-400 mt-1.5 truncate">
            {myProfile.ipAddress || '127.0.0.1'}
          </div>
          <span className="text-[10px] font-mono text-slate-400 mt-0.5 block truncate">
            Host: {myProfile.hostname || 'DESKTOP-LAN'}
          </span>
        </div>

        <div
          className={`p-5 rounded-3xl border backdrop-blur-xl shadow-lg ${isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/20'
            }`}
        >
          <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 block">
            Socket Transport
          </span>
          <div className={`text-sm font-semibold font-mono mt-1.5 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
            TCP :{myProfile.tcpPort || CONFIG.tcpMessagePort}
          </div>
          <span className="text-[10px] font-mono text-slate-400 mt-0.5 block">
            UDP Discovery :{CONFIG.udpDiscoveryPort}
          </span>
        </div>

        <div
          className={`p-5 rounded-3xl border backdrop-blur-xl shadow-lg ${isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/20'
            }`}
        >
          <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-slate-400 block">
            Discovered Peers
          </span>
          <div className={`text-sm font-semibold font-sans mt-1.5 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
            {peers.filter((p) => !isPeerSelf(p)).length} Remote Station{peers.filter((p) => !isPeerSelf(p)).length === 1 ? '' : 's'}
          </div>
          <span className="text-[10px] font-sans text-emerald-500 dark:text-emerald-400 mt-0.5 block font-medium">
            {onlineRemotePeersCount} Active Online
          </span>
        </div>
      </div>

      {/* Automated Offline Peer Reconnection Utility Card */}
      <div
        className={`p-6 rounded-3xl border space-y-4 backdrop-blur-2xl shadow-xl ${isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/30'
          }`}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse" />
            <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              Automated Peer Reconnection Utility
            </h3>
          </div>
          <button
            type="button"
            onClick={() => reconnectOfflinePeers(true)}
            disabled={isReconnectingPeers}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer backdrop-blur-md active:scale-95"
          >
            <RefreshCw className={`w-3 h-3 ${isReconnectingPeers ? 'animate-spin' : ''}`} />
            <span>{isReconnectingPeers ? 'Pinging Targets...' : 'Re-ping Offline Peers'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className={`p-3 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
            <span className="text-[10px] text-slate-400 block font-medium">Offline Targets</span>
            <span className="font-semibold font-mono text-amber-400 text-sm mt-0.5 block">
              {offlinePeersCount}
            </span>
          </div>
          <div className={`p-3 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
            <span className="text-[10px] text-slate-400 block font-medium">Reconnected</span>
            <span className="font-semibold font-mono text-emerald-400 text-sm mt-0.5 block">
              {reconnectionStats.successfulReconnections}
            </span>
          </div>
          <div className={`p-3 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
            <span className="text-[10px] text-slate-400 block font-medium">Total Pings</span>
            <span className="font-semibold font-mono text-slate-800 dark:text-slate-300 text-sm mt-0.5 block">
              {reconnectionStats.totalPingAttempts}
            </span>
          </div>
          <div className={`p-3 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
            <span className="text-[10px] text-slate-400 block font-medium">Daemon Status</span>
            <span className="font-semibold text-emerald-400 text-xs mt-0.5 block">
              Active (8s loop)
            </span>
          </div>
        </div>

        {lastReconnectedPeer && (
          <div className="text-[11px] text-emerald-500 dark:text-emerald-400 font-mono flex items-center gap-1.5 pt-1">
            <Check className="w-3.5 h-3.5" />
            <span>
              Recently restored link with {lastReconnectedPeer.displayName || lastReconnectedPeer.ipAddress} ({lastReconnectedPeer.ipAddress})
            </span>
          </div>
        )}
      </div>

      {/* Physical Operating System Adapters */}
      <AdapterDiagnostics isLight={isLight} detectedAdapters={detectedAdapters} myProfile={myProfile} applyManualIp={applyManualIp} />
    </div>
  </main>);
}
