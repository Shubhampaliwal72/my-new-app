import { RefreshCw } from "lucide-react";
import type { useMessageWindow } from '../messaging/useMessageWindow';
import type { usePreferences } from '../settings/usePreferences';
import type { useProcessMetrics } from './useProcessMetrics';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight'>
  & Pick<ReturnType<typeof useProcessMetrics>, 'fetchProcessMetrics' | 'isLoadingMetrics' | 'processMetrics'>
  & Pick<ReturnType<typeof useMessageWindow>, 'visibleMessageCount'>;

export default function ProcessDiagnostics({ isLight, fetchProcessMetrics, isLoadingMetrics, processMetrics, visibleMessageCount }: Props) {
  return (<div
    className={`p-6 rounded-3xl border space-y-4 backdrop-blur-2xl shadow-xl ${isLight ? 'bg-white/85 border-slate-200/90 shadow-black/5' : 'bg-slate-900/70 border-white/10 shadow-black/30'
      }`}
  >
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)] animate-pulse" />
        <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
          RAM &amp; Process Working Set Diagnostics
        </h3>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={fetchProcessMetrics}
          disabled={isLoadingMetrics}
          className={`px-3 py-1 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${isLight
            ? 'bg-white hover:bg-slate-50 border-slate-300 text-slate-700 shadow-xs'
            : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-200'
            }`}
        >
          <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isLoadingMetrics ? 'animate-spin' : ''}`} />
          <span>Refresh RAM</span>
        </button>
        <span className="px-3 py-0.5 rounded-full text-[11px] font-mono font-bold bg-cyan-500/15 text-cyan-400 border border-cyan-500/25">
          Total: {processMetrics?.totalRAMMB != null ? `${processMetrics.totalRAMMB} MB` : 'Unavailable'}
        </span>
      </div>
    </div>

    <p className="text-[11px] opacity-70">Electron reports process working sets; Go reports runtime memory. The total combines these readings. Go peak memory and CPU are unavailable.</p>

    {/* Top Summary Cards */}
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
      <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
        <span className="text-[10px] text-slate-400 block font-medium">Electron Total RAM</span>
        <span className="font-semibold font-mono text-cyan-400 text-sm mt-0.5 block">
          {processMetrics ? `${processMetrics.electronTotalMB} MB` : '--'}
        </span>
        <span className="text-[10px] text-slate-400 mt-1 block">
          Main + Renderer + GPU
        </span>
      </div>

      <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
        <span className="text-[10px] text-slate-400 block font-medium">Go Runtime Memory</span>
        <span className="font-semibold font-mono text-emerald-400 text-sm mt-0.5 block">
          {processMetrics?.backendRAMMB != null ? `${processMetrics.backendRAMMB} MB` : '--'}
        </span>
        <span className="text-[10px] text-slate-400 mt-1 block">
          messenger-backend.exe
        </span>
      </div>

      <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
        <span className="text-[10px] text-slate-400 block font-medium">Idle Tray Auto-Destroy</span>
        <span className="font-semibold font-mono text-emerald-400 text-sm mt-0.5 block">
          Active (60s timer)
        </span>
        <span className="text-[10px] text-slate-400 mt-1 block">
          Saves ~180 MB on hide
        </span>
      </div>

      <div className={`p-3.5 rounded-2xl border backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/70' : 'bg-slate-950/50 border-white/5'}`}>
        <span className="text-[10px] text-slate-400 block font-medium">Virtual Windowing</span>
        <span className="font-semibold font-mono text-purple-400 text-sm mt-0.5 block">
          {visibleMessageCount} msg viewport
        </span>
        <span className="text-[10px] text-slate-400 mt-1 block">
          Older loaded on scroll
        </span>
      </div>
    </div>

    {/* Per-process detailed table */}
    <div className={`rounded-2xl border overflow-hidden ${isLight ? 'border-slate-200/80 bg-white/60' : 'border-white/10 bg-slate-950/40'}`}>
      <div className={`px-4 py-2 text-[10px] font-sans font-bold uppercase tracking-wider border-b flex justify-between ${isLight ? 'bg-slate-100/70 border-slate-200/80 text-slate-600' : 'bg-white/5 border-white/10 text-slate-400'
        }`}>
        <span className="w-1/3">Process Name</span>
        <span className="w-1/6 text-right">PID</span>
        <span className="w-1/4 text-right">Working Set</span>
        <span className="w-1/4 text-right">Peak RAM</span>
      </div>
      <div className="divide-y divide-white/5 text-xs font-mono">
        {processMetrics?.processes?.map((p, idx) => (
          <div key={idx} className={`px-4 py-2.5 flex items-center justify-between ${isLight ? 'hover:bg-slate-100/50' : 'hover:bg-white/5'}`}>
            <div className="w-1/3 flex items-center gap-2 truncate">
              <span className={`w-1.5 h-1.5 rounded-full ${p.type.includes('Go Backend') ? 'bg-emerald-400' : p.type.includes('Renderer') ? 'bg-cyan-400' : 'bg-slate-400'}`} />
              <span className="text-[11px] font-sans font-semibold text-slate-800 dark:text-slate-200 truncate" title={p.type}>{p.type}</span>
            </div>
            <span className="w-1/6 text-right text-slate-400 text-[11px]">{p.pid || '--'}</span>
            <span className="w-1/4 text-right font-bold text-cyan-400 text-[11px]">{p.workingSetMB != null ? `${p.workingSetMB} MB` : 'Unavailable'}</span>
            <span className="w-1/4 text-right text-slate-400 text-[11px]">{p.peakWorkingSetMB != null ? `${p.peakWorkingSetMB} MB` : 'Unavailable'}</span>
          </div>
        ))}
      </div>
    </div>
  </div>);
}
