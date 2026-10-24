import { Check } from "lucide-react";
import type { usePeers } from '../contacts/usePeers';
import type { usePreferences } from '../settings/usePreferences';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight'>
  & Pick<ReturnType<typeof usePeers>, 'detectedAdapters' | 'myProfile' | 'applyManualIp'>;

export default function AdapterDiagnostics({ isLight, detectedAdapters, myProfile, applyManualIp }: Props) {
  return (<div
    className={`p-6 rounded-3xl border space-y-4 backdrop-blur-2xl shadow-xl ${isLight ? 'bg-white/75 border-slate-200/80 shadow-black/5' : 'bg-slate-900/60 border-white/10 shadow-black/30'
      }`}
  >
    <div className="flex items-center justify-between">
      <h3 className={`text-xs font-bold font-sans uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
        Physical Network Adapters
      </h3>
      <span className="text-[10px] font-mono text-slate-400">
        {detectedAdapters.length} Interface{detectedAdapters.length === 1 ? '' : 's'} Found
      </span>
    </div>

    {detectedAdapters.length === 0 ? (
      <div className={`p-5 text-center rounded-2xl text-xs font-sans border backdrop-blur-md ${isLight ? 'bg-white/60 border-slate-200 text-slate-600' : 'bg-slate-950/50 border-white/5 text-slate-400'}`}>
        Scanning for network adapters. Refresh or enter IP manually in Settings.
      </div>
    ) : (
      <div className="space-y-2">
        {detectedAdapters.map((adapter, idx) => (
          <div
            key={idx}
            className={`p-3.5 rounded-2xl border flex items-center justify-between text-xs backdrop-blur-md transition-all ${isLight
              ? 'bg-white/70 border-slate-200/80 hover:bg-white'
              : 'bg-slate-950/50 border-white/5 hover:border-white/10'
              }`}
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-mono text-[10px] font-bold border border-emerald-500/20">
                NIC
              </div>
              <div>
                <span className={`font-semibold font-sans block ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                  {adapter.name}
                </span>
                <span className={`font-mono text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {adapter.ip}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {adapter.hasGateway && (
                <span className="text-[9px] font-sans font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md">
                  Gateway Route
                </span>
              )}
              {myProfile.ipAddress === adapter.ip ? (
                <span className="text-[9px] font-sans font-medium text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-md flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  <span>Active Bound</span>
                </span>
              ) : (
                <button
                  onClick={() => applyManualIp(adapter.ip)}
                  className={`text-[10px] font-sans font-semibold px-2.5 py-1 rounded-lg cursor-pointer transition-all border active:scale-95 ${isLight
                    ? 'bg-white/80 border-slate-200 hover:bg-white text-slate-700 shadow-xs'
                    : 'bg-slate-800/80 border-white/10 hover:bg-slate-800 text-slate-300'
                    }`}
                >
                  Bind
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    )}
  </div>);
}
