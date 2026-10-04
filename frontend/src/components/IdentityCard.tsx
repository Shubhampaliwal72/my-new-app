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
      className={`group relative flex items-center justify-between gap-2.5 px-3 py-1.5 rounded-full select-none transition-all duration-150 ${
        onClick ? 'cursor-pointer' : ''
      } ${
        isSelected
          ? isLight
            ? 'bg-indigo-600/[0.08] text-indigo-950 shadow-xs ring-1 ring-indigo-600/20'
            : 'bg-indigo-500/[0.12] text-white shadow-xs ring-1 ring-indigo-400/20'
          : onClick
          ? isLight
            ? 'hover:bg-slate-100/80 text-slate-800'
            : 'hover:bg-white/[0.04] text-slate-200'
          : ''
      } ${className}`}
    >
      {/* Left: Circular Avatar (initials-based if no photo) */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
        <div className="relative shrink-0">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={title}
              className="w-8 h-8 rounded-full object-cover ring-1 ring-black/10 dark:ring-white/10"
            />
          ) : (
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-[11px] tracking-wider transition-transform duration-150 group-hover:scale-105 ${
                isSelf
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : isSelected
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : isLight
                  ? 'bg-slate-100 text-slate-700 border border-slate-200'
                  : 'bg-[#181D2C] text-slate-300 border border-white/5'
              }`}
            >
              {initials}
            </div>
          )}

          {/* Status Indicator Dot */}
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ${
              isLight ? 'ring-white' : 'ring-[#0E111C]'
            } ${
              isOnline
                ? 'bg-emerald-500'
                : status === 'AWAY'
                ? 'bg-amber-400'
                : 'bg-slate-500'
            }`}
          />
        </div>

        {/* Right of Avatar: Display Name, IP, Port, and Details */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className={`text-xs font-semibold font-sans truncate tracking-tight ${
                  isSelected
                    ? isLight
                      ? 'text-indigo-950 font-bold'
                      : 'text-white font-bold'
                    : isLight
                    ? 'text-slate-900'
                    : 'text-slate-100'
                }`}
              >
                {isSelf ? (hostname || displayName || 'My Station') : title}
              </span>
              {isSelf && (
                <span className="text-[9px] font-sans text-indigo-400 font-medium shrink-0">
                  (You)
                </span>
              )}
            </div>

            {unreadCount && unreadCount > 0 ? (
              <span className="shrink-0 min-w-4 px-1 h-4 rounded-full bg-indigo-600 text-[9px] font-bold text-white flex items-center justify-center font-mono">
                {unreadCount}
              </span>
            ) : null}
          </div>

          {/* Clean Unboxed Secondary Metadata: Muted IP, Port, and Hostname in font-mono */}
          <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate mt-0.5 flex items-center gap-1.5 font-mono tracking-tight">
            <span>{formattedIp}</span>
            {hostname && !isNumericOrIdString(hostname) && (
              <>
                <span className="text-slate-400 dark:text-slate-600">·</span>
                <span className={`truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {isSelf ? `Host: ${hostname}` : hostname}
                </span>
              </>
            )}
            {subtitle && (
              <>
                <span className="text-slate-400 dark:text-slate-600">·</span>
                <span className={`truncate normal-case font-sans ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>{subtitle}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Right Action (e.g., Status Pill, Quick Connect) */}
      {rightAction && (
        <div className="shrink-0 flex items-center pl-1">
          {rightAction}
        </div>
      )}
    </div>
  );
}
