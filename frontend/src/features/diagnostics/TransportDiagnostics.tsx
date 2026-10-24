import type { usePreferences } from '../settings/usePreferences';
import type { useBackendDiagnostics } from './useBackendDiagnostics';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight'>
  & Pick<ReturnType<typeof useBackendDiagnostics>, 'diagInfo'>;

export default function TransportDiagnostics({ isLight, diagInfo }: Props) {
  return (<div
    className={`p-6 rounded-3xl border space-y-4 backdrop-blur-2xl shadow-xl ${isLight ? 'bg-white/80 border-slate-200/90 shadow-black/5' : 'bg-slate-900/70 border-white/10 shadow-black/30'
      }`}
  >
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <span className={`w-2.5 h-2.5 rounded-full ${diagInfo.wsConnected ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse' : 'bg-amber-500'}`} />
        <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
          WebSocket &amp; Real-Time Message Latency Diagnostics
        </h3>
      </div>
      <span className={`px-3 py-0.5 rounded-full text-[11px] font-mono font-medium backdrop-blur-md ${diagInfo.wsConnected ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 border border-emerald-500/25' : 'bg-amber-500/15 text-amber-400 border border-amber-500/25'
        }`}>
        {diagInfo.wsConnected ? 'WebSocket: CONNECTED (Active)' : 'WebSocket: RECONNECTING'}
      </span>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
      <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
        <span className="text-[10px] text-slate-400 block font-medium">WebSocket Delivery State</span>
        <span className="font-semibold font-mono text-emerald-500 dark:text-emerald-400 text-sm mt-0.5 block flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${diagInfo.wsConnected ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'}`} />
          {diagInfo.wsConnected ? 'Connected (Zero-Block)' : 'Reconnecting (2s cap)'}
        </span>
        <span className="text-[10px] text-slate-400 mt-1 block">
          Subscribed to: /topic/messages, /topic/peers, /topic/typing
        </span>
      </div>

      <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
        <span className="text-[10px] text-slate-400 block font-medium">Last Event Received Time</span>
        <span className="font-semibold font-mono text-cyan-500 dark:text-cyan-400 text-sm mt-0.5 block">
          {diagInfo.lastEventReceivedTime || diagInfo.lastRecvTime || 'Waiting...'}
        </span>
        <span className="text-[10px] text-slate-400 mt-1 block">
          STOMP Real-time Event Stream
        </span>
      </div>

      <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
        <span className="text-[10px] text-slate-400 block font-medium">Last Message Round-Trip (RTT)</span>
        <span className="font-semibold font-mono text-emerald-400 text-sm mt-0.5 block">
          {diagInfo.lastMessageRoundTripMs > 0 ? `${diagInfo.lastMessageRoundTripMs} ms` : '< 1 ms (Ultra-fast LAN)'}
        </span>
        <span className="text-[10px] text-slate-400 mt-1 block">
          Send to Receiver ACK
        </span>
      </div>
    </div>

    {/* Hop Timing Breakdown from Recent Message */}
    {diagInfo.lastHopTiming && (
      <div className={`p-3.5 rounded-2xl border text-[11px] backdrop-blur-md space-y-2 ${isLight ? 'bg-white/60 border-slate-200/70' : 'bg-slate-950/40 border-white/5'}`}>
        <div className="flex items-center justify-between text-slate-400 font-medium">
          <span>Recent Message Hop Timing Telemetry</span>
          <span className="font-mono text-[10px] text-emerald-400">ID: {diagInfo.lastHopTiming.messageId}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
          <div className="p-2 rounded-xl bg-slate-800/40 border border-white/5">
            <span className="text-[10px] text-slate-400 block">Dial Time</span>
            <span className="font-bold text-slate-200">{diagInfo.lastHopTiming.senderDialMs || 0} ms</span>
          </div>
          <div className="p-2 rounded-xl bg-slate-800/40 border border-white/5">
            <span className="text-[10px] text-slate-400 block">TCP Write</span>
            <span className="font-bold text-slate-200">{diagInfo.lastHopTiming.senderWriteMs || 0} ms</span>
          </div>
          <div className="p-2 rounded-xl bg-slate-800/40 border border-white/5">
            <span className="text-[10px] text-slate-400 block">ACK Response</span>
            <span className="font-bold text-emerald-400">{diagInfo.lastHopTiming.senderAckMs || 0} ms</span>
          </div>
          <div className="p-2 rounded-xl bg-slate-800/40 border border-white/5">
            <span className="text-[10px] text-slate-400 block">Total RTT</span>
            <span className="font-bold text-cyan-400">{diagInfo.lastHopTiming.senderTotalMs || diagInfo.lastMessageRoundTripMs || 0} ms</span>
          </div>
        </div>
      </div>
    )}
  </div>);
}
