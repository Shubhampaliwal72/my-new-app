import { Check, Copy, X } from "lucide-react";
import { getInitials } from "../../components/IdentityCard";
import { CONFIG } from "../../config/env";
import type { usePeers } from '../contacts/usePeers';
import type { usePreferences } from './usePreferences';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'setIsProfileOpen'>
  & Pick<ReturnType<typeof usePeers>, 'myDisplayName' | 'myProfile' | 'isActuallyConnected' | 'setMyDisplayName' | 'updateDisplayName' | 'handleCopyIp' | 'copiedIp'>;

export default function ProfileDialog({
  isLight,
  setIsProfileOpen,
  myDisplayName,
  myProfile,
  isActuallyConnected,
  setMyDisplayName,
  updateDisplayName,
  handleCopyIp,
  copiedIp
}: Props) {
  return (<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-md p-4 animate-in fade-in-50">
    <div
      className={`border rounded-3xl w-full max-w-md overflow-hidden shadow-2xl transition-all backdrop-blur-2xl ${isLight ? 'bg-white/90 border-slate-200/80 shadow-black/10' : 'bg-slate-900/85 border-white/15 shadow-black/40'
        }`}
    >
      {/* Header */}
      <div className={`p-5 border-b flex items-center justify-between ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] animate-pulse" />
          <h3 className={`text-sm font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
            User Profile
          </h3>
        </div>
        <button
          onClick={() => setIsProfileOpen(false)}
          className={`p-2 rounded-xl cursor-pointer transition-colors backdrop-blur-md ${isLight ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-white/10'
            }`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Profile Body */}
      <div className="p-6 space-y-5">
        {/* Centered Avatar and Status */}
        <div className="flex flex-col items-center text-center space-y-2.5">
          <div className="relative">
            <div className="w-22 h-22 rounded-3xl bg-gradient-to-tr from-teal-600 to-emerald-500 text-white font-bold text-2xl flex items-center justify-center shadow-xl shadow-emerald-500/25 border-2 border-white/20">
              {getInitials(myDisplayName || myProfile.hostname || 'User')}
            </div>
            <span
              className={`absolute bottom-0 right-1 w-4 h-4 rounded-full ring-2 ${isLight ? 'ring-white' : 'ring-slate-950'
                } ${isActuallyConnected ? 'bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]' : 'bg-amber-400'}`}
            />
          </div>
          <div>
            <h4 className={`text-base font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
              {myDisplayName || myProfile.hostname || 'My Device'}
            </h4>
            <p className="text-xs text-slate-400 font-sans mt-0.5">
              Host: <span className="font-semibold text-emerald-500 dark:text-emerald-400 font-mono">{myProfile.hostname || 'DESKTOP-LAN'}</span> (You)
            </p>
          </div>
        </div>

        {/* Display Name Edit Field */}
        <div className="space-y-1.5">
          <label className={`text-xs font-semibold uppercase tracking-wider block ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
            Your Name / Nickname
          </label>
          <input

            type="text"
            value={myDisplayName}
            placeholder={myProfile.hostname || 'DESKTOP-LAN'}
            onChange={(e) => {
              setMyDisplayName(e.target.value);
              updateDisplayName(e.target.value);
            }}
            className={`w-full px-4 py-2.5 border rounded-2xl text-xs transition-all backdrop-blur-md focus:outline-none ${isLight
              ? 'bg-white/80 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/50'
              : 'bg-slate-950/60 border-white/10 text-slate-100 placeholder:text-slate-400 focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500/40'
              }`}

          />
          <p className="text-[11px] text-slate-400">
            This name is displayed to other peers on your local network.
          </p>
        </div>

        {/* Station Local IP & Port Card */}
        <div className={`p-4 rounded-2xl border space-y-2.5 backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/80 shadow-xs' : 'bg-slate-950/50 border-white/5'
          }`}>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Local Station IP</span>
            <span className="font-mono font-bold text-emerald-500 dark:text-emerald-400 text-sm">
              {myProfile.ipAddress || '127.0.0.1'}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Messaging TCP Port</span>
            <span className="font-mono text-slate-700 dark:text-slate-300">
              :{myProfile.tcpPort || CONFIG.tcpMessagePort}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Connection Status</span>
            <span className="text-emerald-500 dark:text-emerald-400 font-semibold flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>{isActuallyConnected ? 'Available on LAN' : 'Standalone'}</span>
            </span>
          </div>
        </div>

        {/* 1-Click Copy IP Button */}
        <button
          type="button"
          onClick={handleCopyIp}
          className={`w-full py-2.5 px-4 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all duration-200 backdrop-blur-md active:scale-95 ${isLight
            ? 'border-slate-200 bg-white/80 hover:bg-white text-slate-800 shadow-xs'
            : 'border-white/10 bg-slate-800/80 hover:bg-slate-800 text-slate-100'
            }`}
        >
          {copiedIp ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-emerald-400" />}
          <span>{copiedIp ? 'Address Copied to Clipboard!' : `Copy IP Address (${myProfile.ipAddress || '127.0.0.1'}:${myProfile.tcpPort || CONFIG.tcpMessagePort})`}</span>
        </button>
      </div>

      {/* Footer */}
      <div className={`p-5 border-t flex justify-end ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
        <button
          onClick={() => setIsProfileOpen(false)}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-semibold text-xs cursor-pointer shadow-md shadow-emerald-500/20 active:scale-95 transition-all"
        >
          Done
        </button>
      </div>
    </div>
  </div>);
}
