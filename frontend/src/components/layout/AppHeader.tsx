import { MessageSquare, Moon, RefreshCw, Sun } from "lucide-react";
import { CONFIG } from "../../config/env";
import type { usePeers } from "../../features/contacts/usePeers";
import type { usePreferences } from "../../features/settings/usePreferences";

type Props = Pick<
  ReturnType<typeof usePreferences>,
  "isLight" | "setThemeMode"
> &
  Pick<ReturnType<typeof usePeers>, "handleRefreshDiscovery" | "isRefreshing">;

export default function AppHeader({
  isLight,
  handleRefreshDiscovery,
  isRefreshing,
  setThemeMode,
}: Props) {
  return (
    <header
      className={`relative z-10 h-13 px-4 flex items-center justify-between shrink-0 select-none transition-colors duration-200 border-b backdrop-blur-2xl ${isLight
          ? "bg-white/70 border-slate-200/80 shadow-xs"
          : "bg-slate-950/60 border-white/10 shadow-lg shadow-black/20"
        }`}
    >
      {/* Left: Branding */}
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-xl bg-linear-to-tr from-teal-500 to-emerald-400 flex items-center justify-center text-slate-950 font-extrabold text-sm shadow-md shadow-emerald-500/20 font-sans">
          <MessageSquare className="w-4 h-4 fill-slate-950 text-slate-950" />
        </div>
        <div className="flex items-baseline gap-2">
          <span
            className={`font-bold text-sm tracking-tight font-sans ${isLight ? "text-slate-900" : "text-slate-100"}`}
          >
            {CONFIG.appName}
          </span>
          <span className="text-[10px] font-mono text-emerald-500/90 dark:text-emerald-400 font-semibold tracking-wider">
            LAN P2P
          </span>
        </div>
      </div>

      {/* Right: Quick Global Actions */}
      <div className="flex items-center gap-2">
        {/* Enhanced Scan / Refresh network button with interactive tooltip */}
        <div className="relative group">
          <button
            onClick={handleRefreshDiscovery}
            disabled={isRefreshing}
            aria-label="Scan local network for devices"
            className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all duration-200 cursor-pointer backdrop-blur-md active:scale-95 ${isRefreshing
                ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 ring-2 ring-emerald-500/20"
                : isLight
                  ? "bg-white/80 hover:bg-white text-slate-700 hover:text-slate-950 border border-slate-200/90 shadow-xs"
                  : "bg-slate-800/60 hover:bg-slate-800/90 text-slate-200 hover:text-white border border-white/10 hover:border-white/20"
              }`}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 transition-transform duration-300 ${isRefreshing
                  ? "animate-spin text-emerald-400"
                  : "text-slate-400 group-hover:text-emerald-400 group-hover:rotate-90"
                }`}
            />
            <span className="hidden sm:inline font-sans text-[11px] font-semibold tracking-tight">
              {isRefreshing ? "Scanning..." : "Scan LAN"}
            </span>
          </button>

          {/* Custom Enhanced Tooltip */}
          <div className="pointer-events-none absolute -bottom-10 right-0 z-50 flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-950/90 text-white text-[11px] font-sans font-medium whitespace-nowrap shadow-xl border border-white/10 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 backdrop-blur-md">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>
              {isRefreshing
                ? "Scanning LAN for devices..."
                : "Rescan local network for devices"}
            </span>
            <span className="text-[10px] text-slate-400 font-mono pl-1 border-l border-white/10">
              UDP {CONFIG.udpDiscoveryPort}
            </span>
            <div className="absolute -top-1 right-3.5 w-2 h-2 bg-slate-950/90 rotate-45 border-l border-t border-white/10" />
          </div>
        </div>

        {/* Theme Toggle Button */}
        <div className="relative group">
          <button
            onClick={() => setThemeMode(isLight ? "dark" : "light")}
            aria-label={
              isLight ? "Switch to Dark Mode" : "Switch to Light Mode"
            }
            className={`p-2 rounded-xl text-xs transition-all duration-200 cursor-pointer backdrop-blur-md active:scale-95 ${isLight
                ? "bg-white/80 hover:bg-white text-slate-700 border border-slate-200/90 shadow-xs"
                : "bg-slate-800/60 hover:bg-slate-800/90 text-slate-300 border border-white/10"
              }`}
          >
            {isLight ? (
              <Moon className="w-3.5 h-3.5" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-amber-300" />
            )}
          </button>

          {/* Tooltip for Theme */}
          <div className="pointer-events-none absolute -bottom-9 right-0 z-50 px-2 py-0.5 rounded-lg bg-slate-950/90 text-white text-[10px] font-sans whitespace-nowrap shadow-xl border border-white/10 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 backdrop-blur-md">
            {isLight ? "Dark Mode" : "Light Mode"}
          </div>
        </div>
      </div>
    </header>
  );
}
