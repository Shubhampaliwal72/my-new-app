'use client';

import React from 'react';
import { Star } from 'lucide-react';

export interface IdentityCardProps {
  displayName?: string | null;
  hostname?: string | null;
  ipAddress: string;
  tcpPort?: number | null;
  status?: 'ONLINE' | 'AWAY' | 'OFFLINE' | string;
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
  if (!name) return '??';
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
  status = 'ONLINE',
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
  className = '',
}: IdentityCardProps) {
  const isOnline = status === 'ONLINE' || isSelf;

  const rawHost = hostname && !isNumericOrIdString(hostname) ? hostname.trim() : '';
  const rawName = displayName && displayName.trim() ? displayName.trim() : '';

  // Hostname is the primary title as requested by user
  let primaryTitle = rawHost;
  if (!primaryTitle || primaryTitle === 'DESKTOP-LAN') {
    primaryTitle = rawName || (isSelf ? 'This Device' : 'Peer Device');
  }

  const initials = isSelf ? 'ME' : getInitials(primaryTitle || 'User');
  const portSuffix = tcpPort ? `:${tcpPort}` : '';
  const cleanIp = ipAddress && ipAddress.trim() ? ipAddress.trim() : '127.0.0.1';
  const formattedIp = `${cleanIp}${portSuffix}`;

  return (
    <div
      onClick={onClick}
      className={`group relative flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl select-none transition-all duration-150 ${
        onClick ? 'cursor-pointer' : ''
      } ${
        isSelected
          ? isLight
            ? 'bg-emerald-500/10 text-slate-900 shadow-xs border-l-4 border-emerald-600 ring-1 ring-emerald-500/20'
            : 'bg-[#202c33]/90 text-white shadow-xs border-l-4 border-emerald-500 ring-1 ring-white/5'
          : isLight
          ? 'hover:bg-slate-100/90 text-slate-800'
          : 'hover:bg-[#202c33]/40 text-slate-200'
      } ${className}`}
    >
      {/* Left: Circular Avatar with live status indicator dot */}
      <div className="flex items-center gap-3 min-w-0 flex-1 overflow-hidden">
        <div className="relative shrink-0">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={primaryTitle}
              className="w-10 h-10 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/10"
            />
          ) : (
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs tracking-wider transition-transform duration-150 ${
                isSelf
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isSelected
                  ? 'bg-emerald-500 text-slate-950 font-extrabold shadow-xs'
                  : isLight
                  ? 'bg-slate-200 text-slate-700 border border-slate-300'
                  : 'bg-[#2a3942] text-slate-200 border border-white/5'
              }`}
            >
              {initials}
            </div>
          )}

          {/* Status Indicator Dot */}
          <span
            className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ${
              isLight ? 'ring-white' : 'ring-[#111b21]'
            } ${
              isOnline
                ? 'bg-emerald-500'
                : status === 'AWAY'
                ? 'bg-amber-400'
                : 'bg-slate-500'
            }`}
          />
        </div>

        {/* Center: Contact Info */}
        <div className="min-w-0 flex-1">
          {/* Top Line: Hostname (or custom name) */}
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`text-xs font-semibold font-sans truncate tracking-tight ${
                  isSelected
                    ? isLight
                      ? 'text-emerald-950 font-bold'
                      : 'text-white font-bold'
                    : isLight
                    ? 'text-slate-900'
                    : 'text-slate-100'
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
                  className={`p-0.5 rounded transition-opacity ${
                    isFavorite
                      ? 'text-amber-400 opacity-100'
                      : 'text-slate-500 opacity-0 group-hover:opacity-100 hover:text-amber-400'
                  }`}
                  title={isFavorite ? 'Unfavorite' : 'Add to Favorites'}
                >
                  <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-amber-400' : ''}`} />
                </button>
              )}

              {unreadCount && unreadCount > 0 ? (
                <span className="shrink-0 min-w-5 h-5 px-1.5 rounded-full bg-emerald-500 text-[10px] font-extrabold text-slate-950 flex items-center justify-center font-mono shadow-xs">
                  {unreadCount}
                </span>
              ) : null}
            </div>
          </div>

          {/* Below it: IP address & port (or message preview) */}
          <div className="text-[11px] text-slate-400 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5 font-sans tracking-tight">
            {subtitle ? (
              <span className={`truncate ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
                {subtitle}
              </span>
            ) : (
              <span className="font-mono text-[10px] text-slate-400 dark:text-slate-400">
                {formattedIp}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Right Action */}
      {rightAction && (
        <div className="shrink-0 flex items-center pl-1">
          {rightAction}
        </div>
      )}
    </div>
  );
}
