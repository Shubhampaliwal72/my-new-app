import { Star } from "lucide-react";
import React from "react";

export interface IdentityCardProps {
  displayName?: string | null;
  hostname?: string | null;
  ipAddress: string;
  tcpPort?: number | null;
  status?: "ONLINE" | "AWAY" | "OFFLINE" | string;
  isSelf?: boolean;
  isSelected?: boolean;
  subtitle?: string | null;
  rightAction?: React.ReactNode;
  isLight?: boolean;
  avatarUrl?: string | null;
  unreadCount?: number;
  effectiveAccent?: string;
  isFavorite?: boolean;
  onToggleFavorite?: (e: React.MouseEvent) => void;
  onClick?: () => void;
  className?: string;
}

export function getInitials(name: string): string {
  if (!name) return "??";
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.substring(0, 2).toUpperCase();
}

function isNumericOrIdString(str?: string | null): boolean {
  if (!str) return true;
  const s = str.trim();
  return (
    /^\d+$/.test(s) ||
    /^[0-9.:]+$/.test(s) ||
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
  );
}

/**
 * IdentityCard component:
 * Primary line: Hostname (or custom displayName if set)
 * Below it: IP address and port (e.g. 192.168.1.15:8889), or message preview if provided.
 */
export default function IdentityCard({
  displayName,
  hostname,
  ipAddress,
  tcpPort,
  status = "ONLINE",
  isSelf = false,
  isSelected = false,
  subtitle,
  rightAction,
  isLight = false,
  avatarUrl,
  unreadCount,
  isFavorite = false,
  onToggleFavorite,
  onClick,
  className = ""
}: IdentityCardProps) {
  const isOnline = status === "ONLINE" || isSelf;

  const rawHost =
    hostname && !isNumericOrIdString(hostname) ? hostname.trim() : "";
  const rawName = displayName && displayName.trim() ? displayName.trim() : "";

  // User-friendly display name is preferred over raw hostname
  let primaryTitle = rawName || rawHost;
  if (!primaryTitle || primaryTitle === "DESKTOP-LAN") {
    primaryTitle = isSelf ? "This Device" : "Peer Device";
  }

  const initials = isSelf ? "ME" : getInitials(primaryTitle || "User");
  const portSuffix = tcpPort ? `:${tcpPort}` : "";
  const cleanIp =
    ipAddress && ipAddress.trim() ? ipAddress.trim() : "127.0.0.1";
  const formattedIp = `${cleanIp}${portSuffix}`;

  return (
    <div

      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? primaryTitle : undefined}
      onKeyDown={onClick ? (event) => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onClick();
        }
      } : undefined}
      className={`group relative flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl select-none transition-all duration-200 backdrop-blur-md ${onClick ? "cursor-pointer" : ""
        } ${isSelected
          ? isLight
            ? "bg-white/95 text-slate-900 shadow-md shadow-emerald-500/5 border border-emerald-500/40 ring-1 ring-emerald-500/25 scale-[1.01]"
            : "bg-slate-800/85 text-white shadow-lg shadow-emerald-500/10 border border-emerald-500/40 ring-1 ring-emerald-500/20 scale-[1.01]"
          : isLight
            ? "bg-white/40 hover:bg-white/80 text-slate-800 border border-slate-200/50 hover:border-slate-300/80 hover:shadow-sm"
            : "bg-slate-900/35 hover:bg-slate-800/60 text-slate-200 border border-white/5 hover:border-white/10 hover:shadow-sm"
        } ${className}`}

    >
      {/* Left: Circular Avatar with live status indicator dot */}
      <div className="flex items-center gap-3 min-w-0 flex-1 overflow-hidden">
        <div className="relative shrink-0">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={primaryTitle}
              className="w-10 h-10 rounded-full object-cover ring-2 ring-emerald-500/30"
            />
          ) : (
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs tracking-wider transition-all duration-200 shadow-sm ${isSelf
                  ? "bg-linear-to-tr from-teal-600 to-emerald-500 text-white shadow-emerald-500/20"
                  : isSelected
                    ? "bg-linear-to-tr from-emerald-500 to-teal-400 text-slate-950 font-extrabold shadow-emerald-500/30"
                    : isLight
                      ? "bg-slate-200/80 text-slate-700 border border-slate-300/60"
                      : "bg-slate-800/80 text-slate-200 border border-white/10"
                }`}
            >
              {initials}
            </div>
          )}

          {/* Status Indicator Dot with subtle aura glow */}
          <span
            className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ${isLight ? "ring-white" : "ring-slate-900"
              } ${isOnline
                ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]"
                : status === "AWAY"
                  ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.6)]"
                  : "bg-slate-500"
              }`}
          />
        </div>

        {/* Center: Contact Info */}
        <div className="min-w-0 flex-1">
          {/* Top Line: Hostname (or custom name) */}
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`text-xs font-semibold font-sans truncate tracking-tight ${isSelected
                    ? isLight
                      ? "text-emerald-950 font-bold"
                      : "text-white font-bold"
                    : isLight
                      ? "text-slate-900"
                      : "text-slate-100"
                  }`}
              >
                {primaryTitle}
              </span>
              {isSelf && (
                <span className="text-[10px] font-sans text-emerald-500 dark:text-emerald-400 font-semibold shrink-0">
                  (You)
                </span>
              )}
            </div>

            {/* Favorite & Unread badges */}
            <div className="flex items-center gap-1.5 shrink-0">
              {onToggleFavorite && (
                <button
                  type="button"
                  onClick={onToggleFavorite}
                  className={`p-0.5 rounded transition-opacity ${isFavorite
                      ? "text-amber-400 opacity-100"
                      : "text-slate-500 opacity-0 group-hover:opacity-100 hover:text-amber-400"
                    }`}
                  title={isFavorite ? "Unfavorite" : "Add to Favorites"}
                >
                  <Star
                    className={`w-3.5 h-3.5 ${isFavorite ? "fill-amber-400" : ""}`}
                  />
                </button>
              )}

              {unreadCount && unreadCount > 0 ? (
                <span className="shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-emerald-500 text-[10px] font-extrabold text-white flex items-center justify-center font-mono shadow-sm shadow-emerald-500/30">
                  {unreadCount}
                </span>
              ) : null}
            </div>
          </div>

          {/* Below it: IP address & port (or message preview) */}
          <div className="text-[11px] truncate mt-0.5 flex items-center gap-1.5 font-sans tracking-tight">
            {subtitle ? (
              <span
                className={`truncate ${isLight ? "text-slate-600" : "text-slate-400"}`}
              >
                {subtitle}
              </span>
            ) : (
              <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                {formattedIp}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Right Action */}
      {rightAction && (
        <div className="shrink-0 flex items-center pl-1">{rightAction}</div>
      )}
    </div>
  );
}
