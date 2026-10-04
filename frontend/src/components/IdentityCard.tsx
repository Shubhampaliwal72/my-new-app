'use client';

import React from 'react';

export interface IdentityCardProps {
  displayName: string;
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

/**
 * Reusable IdentityCard component for Lymora LAN.
 * Accepts displayName, hostname, ipAddress, tcpPort, status, isSelf, isSelected,
 * subtitle, rightAction, and isLight.
 * Displays a circular avatar (initials-based if no photo) on the left,
 * and the displayName/IP/port details on the right using consistent design tokens.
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
  onClick,
  className = '',
}: IdentityCardProps) {
  const isOnline = status === 'ONLINE' || isSelf;
  const initials = isSelf ? 'ME' : getInitials(displayName || hostname || 'User');
  const title = displayName || hostname || (isSelf ? 'This Device' : 'Peer Device');
  const portSuffix = tcpPort ? `:${tcpPort}` : '';
  const cleanIp = ipAddress && ipAddress.trim() ? ipAddress.trim() : '127.0.0.1';
  const formattedIp = `${cleanIp}${portSuffix}`;

  return (
    <div
      onClick={onClick}
      className={`group relative flex items-center justify-between gap-3 p-2.5 rounded-xl select-none transition-all duration-150 ${
        onClick ? 'cursor-pointer' : ''
      } ${
        isSelected
          ? isLight
            ? 'bg-indigo-50/80 text-slate-900 shadow-xs ring-1 ring-indigo-200'
            : 'bg-indigo-950/40 text-white shadow-xs ring-1 ring-indigo-500/40'
          : onClick
          ? isLight
            ? 'hover:bg-slate-100/90 text-slate-800'
            : 'hover:bg-white/[0.04] text-slate-200'
          : ''
      } ${className}`}
    >
      {/* Left: Circular Avatar (initials-based if no photo) */}
      <div className="flex items-center gap-3 min-w-0 flex-1 overflow-hidden">
        <div className="relative shrink-0">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={title}
              className="w-10 h-10 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/10"
            />
          ) : (
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-xs tracking-wider transition-transform duration-150 group-hover:scale-105 ${
                isSelf
                  ? 'bg-gradient-to-tr from-indigo-600 to-violet-500 text-white shadow-sm'
                  : isSelected
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : isLight
                  ? 'bg-slate-200 text-slate-700'
                  : 'bg-slate-800 text-slate-200 ring-1 ring-white/10'
              }`}
            >
              {initials}
            </div>
          )}

          {/* Status Indicator Dot */}
          <span
            className={`absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ${
              isLight ? 'ring-white' : 'ring-[#0F1117]'
            } ${
              isOnline
                ? 'bg-emerald-500'
                : status === 'AWAY'
                ? 'bg-amber-400'
                : 'bg-slate-400 dark:bg-slate-600'
            }`}
          />
        </div>

        {/* Right of Avatar: Display Name, IP, Port, and Details */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-semibold truncate tracking-tight">
                {isSelf ? (hostname || displayName || 'My Station') : title}
              </span>
              {isSelf && (
                <span className="text-[10px] text-indigo-500 font-medium shrink-0">
                  (You)
                </span>
              )}
            </div>

            {unreadCount && unreadCount > 0 ? (
              <span className="shrink-0 w-4 h-4 rounded-full bg-indigo-600 text-[10px] font-bold text-white flex items-center justify-center">
                {unreadCount}
              </span>
            ) : null}
          </div>

          {/* Clean Unboxed Metadata: IP, Port, Hostname, and Subtitle */}
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 flex items-center gap-1.5 font-mono">
            <span>{formattedIp}</span>
            {!isSelf && hostname && hostname !== displayName && (
              <>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <span className="truncate">{hostname}</span>
              </>
            )}
            {subtitle && (
              <>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <span className="truncate normal-case font-sans">{subtitle}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Right Action (e.g., Quick Connect, Copy IP, or Status Tag) */}
      {rightAction && (
        <div className="shrink-0 flex items-center pl-1">
          {rightAction}
        </div>
      )}
    </div>
  );
}
