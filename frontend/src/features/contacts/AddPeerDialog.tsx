import { X } from "lucide-react";
import { CONFIG } from "../../config/env";
import type { usePreferences } from '../settings/usePreferences';
import type { useManualPeer } from './useManualPeer';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'setIsAddPeerOpen' | 'manualIp' | 'setManualIp' | 'manualPort' | 'setManualPort' | 'manualName' | 'setManualName'>
  & Pick<ReturnType<typeof useManualPeer>, 'handleAddManualPeer'>;

export default function AddPeerDialog({ isLight, setIsAddPeerOpen, handleAddManualPeer, manualIp, setManualIp, manualPort, setManualPort, manualName, setManualName }: Props) {
  return (<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-md p-4 animate-in fade-in-50">
    <div
      className={`border rounded-3xl w-full max-w-md overflow-hidden shadow-2xl p-6 space-y-4.5 transition-all backdrop-blur-2xl ${isLight ? 'bg-white/90 border-slate-200/80 shadow-black/10' : 'bg-slate-900/85 border-white/15 shadow-black/40'
        }`}
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className={`text-sm font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
            Add Device by IP
          </h3>
          <p className={`text-xs mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            Connect directly to another PC running {CONFIG.appName} on your LAN.
          </p>
        </div>
        <button
          onClick={() => setIsAddPeerOpen(false)}
          className={`p-2 rounded-xl cursor-pointer transition-colors backdrop-blur-md ${isLight ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-white/10'
            }`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleAddManualPeer} className="space-y-4">
        <div className="space-y-1.5">
          <label className={`text-xs font-sans font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
            Device IP Address *
          </label>
          <input

            type="text"
            placeholder="e.g. 192.168.1.75"
            value={manualIp}
            onChange={(e) => setManualIp(e.target.value)}
            required
            className={`w-full px-4 py-2.5 border rounded-2xl text-xs font-mono backdrop-blur-md focus:outline-none ${isLight
              ? 'bg-white/80 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/50'
              : 'bg-slate-950/60 border-white/10 text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500/40'
              }`}

          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className={`text-xs font-sans font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              TCP Port
            </label>
            <input
              type="number"
              value={manualPort}
              onChange={(e) => setManualPort(e.target.value)}
              className={`w-full px-4 py-2.5 border rounded-2xl text-xs font-mono backdrop-blur-md focus:outline-none ${isLight
                ? 'bg-white/80 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20'
                : 'bg-slate-950/60 border-white/10 text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/25'
                }`}
            />
          </div>
          <div className="space-y-1.5">
            <label className={`text-xs font-sans font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              Device Nickname (Optional)
            </label>
            <input

              type="text"
              placeholder="e.g. Office PC"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              className={`w-full px-4 py-2.5 border rounded-2xl text-xs font-sans backdrop-blur-md focus:outline-none ${isLight
                ? 'bg-white/80 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20'
                : 'bg-slate-950/60 border-white/10 text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/25'
                }`}

            />
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setIsAddPeerOpen(false)}
            className={`px-4 py-2 rounded-xl border text-xs cursor-pointer backdrop-blur-md active:scale-95 transition-all ${isLight ? 'border-slate-200 hover:bg-slate-100 text-slate-700 bg-white/80' : 'border-white/10 bg-slate-800/80 hover:bg-slate-800 text-slate-300'
              }`}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-semibold text-xs shadow-md shadow-emerald-500/20 cursor-pointer active:scale-95 transition-all"
          >
            Connect &amp; Chat
          </button>
        </div>
      </form>
    </div>
  </div>);
}
