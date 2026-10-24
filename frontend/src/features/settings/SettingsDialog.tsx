import { Moon, Settings, Sun, X } from "lucide-react";
import { CONFIG } from "../../config/env";
import type { usePeers } from '../contacts/usePeers';
import type { useBackendDiagnostics } from '../diagnostics/useBackendDiagnostics';
import type { usePreferences } from './usePreferences';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'setIsSettingsOpen' | 'setSettingsTab' | 'settingsTab' | 'updateTrayMemoryReclaim' | 'trayMemoryReclaimDelay' | 'customIpInput' | 'setCustomIpInput' | 'setThemeMode' | 'themeMode'>
  & Pick<ReturnType<typeof usePeers>, 'myDisplayName' | 'myProfile' | 'setMyDisplayName' | 'updateDisplayName' | 'applyManualIp'>
  & Pick<ReturnType<typeof useBackendDiagnostics>, 'toggleAppearOffline' | 'isAppearOffline'>;

export default function SettingsDialog({
  isLight,
  setIsSettingsOpen,
  setSettingsTab,
  settingsTab,
  myDisplayName,
  myProfile,
  setMyDisplayName,
  updateDisplayName,
  updateTrayMemoryReclaim,
  trayMemoryReclaimDelay,
  toggleAppearOffline,
  isAppearOffline,
  customIpInput,
  setCustomIpInput,
  applyManualIp,
  setThemeMode,
  themeMode
}: Props) {
  return (<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-md p-4 animate-in fade-in-50">
    <div
      className={`border rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl transition-all backdrop-blur-2xl ${isLight ? 'bg-white/90 border-slate-200/80 shadow-black/10' : 'bg-slate-900/85 border-white/15 shadow-black/40'
        }`}
    >
      {/* Modal Header */}
      <div className={`p-5 border-b flex items-center justify-between ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-teal-500/20 to-emerald-400/20 text-emerald-400 flex items-center justify-center border border-emerald-500/25">
            <Settings className="w-4 h-4 text-emerald-400" />
          </div>
          <h3 className={`text-sm font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
            Station Settings &amp; Profile
          </h3>
        </div>
        <button
          onClick={() => {
            setIsSettingsOpen(false);

          }}
          className={`p-2 rounded-xl text-slate-400 hover:text-white cursor-pointer transition-colors backdrop-blur-md ${isLight ? 'hover:bg-slate-100 text-slate-500' : 'hover:bg-white/10 text-slate-400'
            }`}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Modal Tabs */}
      <div className={`px-5 pt-3 border-b flex gap-4 text-xs font-medium ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
        {(['all', 'general', 'network', 'appearance'] as const).map((tab) => (
          <button
            key={tab}
            onClick={() => {
              setSettingsTab(tab);

            }}
            className={`pb-2.5 capitalize transition-all cursor-pointer border-b-2 font-sans ${settingsTab === tab
              ? 'border-emerald-500 text-emerald-500 dark:text-emerald-400 font-bold'
              : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Modal Body */}
      <div className="p-5 max-h-[60vh] overflow-y-auto space-y-4">
        {/* Station Display Name */}
        {(settingsTab === 'all' || settingsTab === 'general') && (
          <div className="space-y-1.5">
            <label className={`text-xs font-semibold uppercase tracking-wider block ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              Device Display Name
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
              Host: <span className="font-mono text-emerald-500 dark:text-emerald-400 font-medium">{myProfile.hostname || 'DESKTOP-LAN'}</span>
            </p>
          </div>
        )}

        {/* Requirement 2f: Free memory when in tray (30s / 60s / 5min / never) */}
        {(settingsTab === 'all' || settingsTab === 'general') && (
          <div className={`p-4 rounded-2xl border space-y-2.5 backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/80 shadow-xs' : 'bg-slate-950/50 border-white/5'}`}>
            <div>
              <span className={`text-xs font-semibold block ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                Free memory when in tray
              </span>
              <span className="text-[11px] text-slate-400 block mt-0.5 leading-relaxed">
                Destroys the UI window after being minimized to tray to reclaim ~150–200 MB of RAM. The Go backend stays running to deliver background messages and notifications.
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
              {[
                { label: '30 seconds', value: 30000 },
                { label: '60s (Default)', value: 60000 },
                { label: '5 minutes', value: 300000 },
                { label: 'Never (Keep RAM)', value: 0 },
              ].map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateTrayMemoryReclaim(opt.value)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer text-center ${trayMemoryReclaimDelay === opt.value
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-400 shadow-sm'
                    : isLight
                      ? 'border-slate-200 hover:bg-slate-100 text-slate-700 bg-white/70'
                      : 'border-white/10 hover:bg-white/5 text-slate-300 bg-slate-900/40'
                    }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Appear Offline (Stealth Mode) Toggle */}
        {(settingsTab === 'all' || settingsTab === 'general' || settingsTab === 'network') && (
          <div className={`p-4 rounded-2xl border flex items-center justify-between backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/80 shadow-xs' : 'bg-slate-950/50 border-white/5'}`}>
            <div className="pr-3">
              <span className={`text-xs font-semibold block ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
                Appear Offline (Stealth Mode)
              </span>
              <span className="text-[11px] text-slate-400 block mt-0.5 leading-relaxed">
                Stops UDP presence broadcasts on port 8888. Other PCs will not discover this machine, while direct chat remains active.
              </span>
            </div>
            <button
              type="button"
              onClick={toggleAppearOffline}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none shadow-inner ${isAppearOffline ? 'bg-amber-500' : (isLight ? 'bg-slate-300' : 'bg-slate-700')
                }`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${isAppearOffline ? 'translate-x-5' : 'translate-x-0'
                  }`}
              />
            </button>
          </div>
        )}

        {/* Local Network Info */}
        {(settingsTab === 'all' || settingsTab === 'network') && (
          <div className={`p-4.5 rounded-2xl border space-y-3 backdrop-blur-md ${isLight ? 'bg-white/70 border-slate-200/80 shadow-xs' : 'bg-slate-950/50 border-white/5'}`}>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Active LAN IP</span>
              <span className="font-mono font-bold text-emerald-500 dark:text-emerald-400">{myProfile.ipAddress || '127.0.0.1'}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">Hostname</span>
              <span className="font-mono font-medium text-slate-700 dark:text-slate-200">{myProfile.hostname || 'DESKTOP-LAN'}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">TCP Socket Port</span>
              <span className="font-mono font-medium text-slate-700 dark:text-slate-200">{myProfile.tcpPort || CONFIG.tcpMessagePort}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">UDP Discovery Port</span>
              <span className="font-mono font-medium text-slate-700 dark:text-slate-200">{CONFIG.udpDiscoveryPort}</span>
            </div>

            {/* Manual IP input */}
            <div className={`pt-3 border-t space-y-2 ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
              <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Manual IP Override
              </label>
              <div className="flex gap-2">
                <input

                  type="text"
                  placeholder="e.g. 192.168.1.100"
                  value={customIpInput}
                  onChange={(e) => setCustomIpInput(e.target.value)}
                  className={`flex-1 px-3.5 py-2 border rounded-xl text-xs font-mono backdrop-blur-md focus:outline-none ${isLight
                    ? 'bg-white border-slate-200 text-slate-900 focus:ring-2 focus:ring-emerald-500/20'
                    : 'bg-slate-900 border-white/10 text-slate-100 focus:ring-2 focus:ring-emerald-500/25'
                    }`}

                />
                <button
                  type="button"
                  onClick={() => {
                    if (customIpInput.trim()) {
                      applyManualIp(customIpInput.trim());
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-semibold text-xs cursor-pointer shadow-md shadow-emerald-500/20 active:scale-95 transition-all"
                >
                  Set IP
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCustomIpInput('');
                    applyManualIp('auto');
                  }}
                  className={`px-3 py-2 rounded-xl border text-xs cursor-pointer backdrop-blur-md active:scale-95 transition-all ${isLight
                    ? 'border-slate-200 hover:bg-slate-100 text-slate-700 bg-white'
                    : 'border-white/10 bg-slate-800/80 hover:bg-slate-800 text-slate-300'
                    }`}
                >
                  Auto
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Theme Settings */}
        {(settingsTab === 'all' || settingsTab === 'appearance') && (
          <div className="space-y-2">
            <label className={`text-xs font-semibold uppercase tracking-wider block ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              Theme
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setThemeMode('dark')}
                className={`flex items-center justify-center gap-2 p-3.5 rounded-2xl border text-xs font-semibold cursor-pointer transition-all duration-200 backdrop-blur-md active:scale-95 ${themeMode === 'dark'
                  ? 'border-emerald-500/50 bg-slate-800/90 text-emerald-300 font-bold shadow-lg shadow-emerald-500/10 ring-1 ring-emerald-500/30'
                  : 'border-white/10 text-slate-400 bg-slate-950/40 hover:bg-slate-900/50'
                  }`}
              >
                <Moon className="w-4 h-4" /> Dark Mode
              </button>
              <button
                onClick={() => setThemeMode('light')}
                className={`flex items-center justify-center gap-2 p-3.5 rounded-2xl border text-xs font-semibold cursor-pointer transition-all duration-200 backdrop-blur-md active:scale-95 ${themeMode === 'light'
                  ? 'border-emerald-500/50 bg-white text-emerald-700 font-bold shadow-md shadow-emerald-500/10 ring-1 ring-emerald-500/30'
                  : 'border-slate-200 text-slate-600 bg-white/50 hover:bg-white/80'
                  }`}
              >
                <Sun className="w-4 h-4 text-amber-500" /> Light Mode
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal Footer */}
      <div className={`p-5 border-t flex justify-end ${isLight ? 'border-slate-200/80' : 'border-white/10'}`}>
        <button
          onClick={() => {
            setIsSettingsOpen(false);

          }}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white font-semibold text-xs cursor-pointer shadow-md shadow-emerald-500/20 active:scale-95 transition-all"
        >
          Done
        </button>
      </div>
    </div>
  </div>);
}
