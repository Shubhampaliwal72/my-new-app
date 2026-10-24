import type { usePeers } from '../contacts/usePeers';
import type { usePreferences } from '../settings/usePreferences';
import type { useBackendDiagnostics } from './useBackendDiagnostics';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight'>
  & Pick<ReturnType<typeof useBackendDiagnostics>, 'diagInfo' | 'isAppearOffline'>
  & Pick<ReturnType<typeof usePeers>, 'peers' | 'isPeerSelf' | 'onlineRemotePeersCount'>;

export default function DiscoveryDiagnostics({ isLight, diagInfo, isAppearOffline, peers, isPeerSelf, onlineRemotePeersCount }: Props) {
  return (<div
    className={`p-6 rounded-3xl border space-y-4 backdrop-blur-2xl shadow-xl ${isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/30'
      }`}
  >
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <span className={`w-2.5 h-2.5 rounded-full ${diagInfo.backendReachable ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse' : 'bg-rose-500'}`} />
        <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
          P2P Discovery Engine &amp; Socket Status
        </h3>
      </div>
      <span className={`px-3 py-0.5 rounded-full text-[11px] font-mono font-medium backdrop-blur-md ${diagInfo.backendReachable ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 border border-emerald-500/25' : 'bg-rose-500/15 text-rose-400 border border-rose-500/25'
        }`}>
        {diagInfo.backendReachable ? 'Backend 127.0.0.1:8085 (UP)' : 'Backend Offline'}
      </span>
    </div>

    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
      <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
        <span className="text-[10px] text-slate-400 block font-medium">UDP Discovery Port</span>
        <span className="font-semibold font-mono text-emerald-500 dark:text-emerald-400 text-sm mt-0.5 block">
          0.0.0.0:8888 {diagInfo.udpBound ? '✓' : '✗'}
        </span>
        <span className="text-[10px] text-slate-400 mt-1 block">
          {isAppearOffline ? 'Stealth Mode (Paused)' : 'Broadcasting (2s loop)'}
        </span>
      </div>

      <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
        <span className="text-[10px] text-slate-400 block font-medium">TCP Messaging Socket</span>
        <span className="font-semibold font-mono text-emerald-500 dark:text-emerald-400 text-sm mt-0.5 block">
          0.0.0.0:8889 {diagInfo.tcpBound ? '✓' : '✗'}
        </span>
        <span className="text-[10px] text-slate-400 mt-1 block">
          P2P Direct Sockets
        </span>
      </div>

      <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
        <span className="text-[10px] text-slate-400 block font-medium">Broadcast NIC &amp; IP</span>
        <span className="font-semibold font-mono text-cyan-500 dark:text-cyan-400 text-xs mt-0.5 block truncate" title={diagInfo.broadcastIP || diagInfo.ipAddress}>
          {diagInfo.broadcastIP || diagInfo.ipAddress || '127.0.0.1'}
        </span>
        <span className="text-[10px] text-slate-400 mt-1 block truncate" title={diagInfo.broadcastInterface}>
          NIC: {diagInfo.broadcastInterface || diagInfo.interfaceName || 'Default Adapter'}
        </span>
      </div>

      <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
        <span className="text-[10px] text-slate-400 block font-medium">Packets (Sent / Recv)</span>
        <span className="font-semibold font-mono text-slate-800 dark:text-slate-200 text-sm mt-0.5 block">
          <span className="text-emerald-400">{diagInfo.packetsSent}</span> / <span className={diagInfo.packetsRecv === 0 && diagInfo.packetsSent > 2 ? 'text-amber-400 font-bold' : 'text-cyan-400'}>{diagInfo.packetsRecv}</span>
        </span>
        <span className="text-[10px] text-slate-400 mt-1 block">
          Seen IPs: <b className="text-emerald-400">{diagInfo.distinctSourceIPsCount}</b>
        </span>
      </div>
    </div>

    {/* Requirement 6: Detailed Discovery Packet Stream Counters & Telemetry */}
    <div className={`p-4 rounded-2xl border space-y-2.5 text-xs backdrop-blur-md ${isLight ? 'bg-white/60 border-slate-200/80' : 'bg-slate-950/40 border-white/5'}`}>
      <div className="flex items-center justify-between text-[11px] font-sans font-semibold uppercase tracking-wider text-slate-400">
        <span>Discovery Packet Stream Counters</span>
        <span className="font-mono text-[10px] text-emerald-400">Total Distinct Sources: {diagInfo.distinctSourceIPsCount}</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div className={`p-3 rounded-xl border ${isLight ? 'bg-white/80 border-slate-200/70' : 'bg-slate-900/60 border-white/5'}`}>
          <span className="text-[10px] text-slate-400 block font-medium">Last Packet Sent</span>
          <div className="font-mono text-xs text-slate-800 dark:text-slate-200 mt-0.5 font-semibold">
            Time: {diagInfo.lastSentTime}
          </div>
          <div className="font-mono text-[11px] text-slate-400 truncate mt-0.5" title={diagInfo.lastSentTarget}>
            Target: {diagInfo.lastSentTarget}
          </div>
        </div>

        <div className={`p-3 rounded-xl border ${isLight ? 'bg-white/80 border-slate-200/70' : 'bg-slate-900/60 border-white/5'}`}>
          <span className="text-[10px] text-slate-400 block font-medium">Last Packet Received</span>
          <div className="font-mono text-xs text-slate-800 dark:text-slate-200 mt-0.5 font-semibold">
            Time: {diagInfo.lastRecvTime}
          </div>
          <div className="font-mono text-[11px] text-slate-400 truncate mt-0.5" title={`${diagInfo.lastRecvIP} (${diagInfo.lastRecvType})`}>
            Source: {diagInfo.lastRecvIP} · Type: <span className="text-emerald-400 font-semibold">{diagInfo.lastRecvType}</span>
          </div>
        </div>
      </div>
    </div>

    <div className={`flex items-center justify-between pt-3 border-t text-[11px] ${isLight ? 'border-slate-200/80 text-slate-600' : 'border-white/10 text-slate-400'}`}>
      <span>
        Peers Found: <b className="text-emerald-500 dark:text-emerald-400">{peers.filter((p) => !isPeerSelf(p)).length}</b> total (<b className="text-emerald-500 dark:text-emerald-400">{onlineRemotePeersCount}</b> online)
      </span>
      <span className="font-mono text-[10px]">
        Subnet Sweep: Active /24 · Windows Firewall: TCP 8889 + UDP 8888
      </span>
    </div>
  </div>);
}
