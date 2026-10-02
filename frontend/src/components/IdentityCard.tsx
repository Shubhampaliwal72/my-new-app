'use client';

import React from 'react';

export interface IdentityCardProps {
  displayName: string;
  hostname?: string | null;
  ipAddress: string;
  tcpPort?: number | null;
  avatarUrl?: string | null;
  status?: 'ONLINE' | 'AWAY' | 'OFFLINE' | string;
  isSelf?: boolean;
  isSelected?: boolean;
  rightAction?: React.ReactNode;
  subtitle?: string | null;
  unreadCount?: number;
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
 * Renders an avatar with live status, device/display name on top,
 * and clean network details (IP address and port) below.
 */
export default function IdentityCard({
  displayName,
  hostname,
  ipAddress,
  tcpPort,
  avatarUrl,
  status = 'ONLINE',
  isSelf = false,
  isSelected = false,
  rightAction,
  subtitle,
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
          ? 'bg-surface-hover border-l-2 border-indigo-500 shadow-xs'
          : onClick
          ? 'hover:bg-surface-hover/60'
          : ''
      } ${className}`}
    >
      {/* Left: Avatar & Device Details */}
      <div className="flex items-center gap-3 min-w-0 flex-1 overflow-hidden">
        {/* Circular Avatar */}
        <div className="relative shrink-0">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={title}
              className="w-10 h-10 rounded-full object-cover border border-border"
            />
          ) : (
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-xs tracking-wider transition-transform duration-150 group-hover:scale-105 border ${
                isSelf
                  ? 'bg-gradient-to-tr from-indigo-600 to-violet-500 text-white border-transparent shadow-sm'
                  : isSelected
                  ? 'border-indigo-500 bg-surface text-fg'
                  : 'border-border bg-surface text-fg'
              }`}
            >
              {initials}
            </div>
          )}

          {/* Status Dot */}
          <span
            className={`absolute bottom-0 right-0 w-3 h-3 rounded-full ring-2 ring-surface ${
              isOnline
                ? 'bg-success'
                : status === 'AWAY'
                ? 'bg-amber-400'
                : 'bg-muted'
            }`}
          />
        </div>

        {/* Text Details */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-xs font-semibold text-fg truncate">
                {title}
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

          <div className="text-[11px] text-muted truncate mt-0.5 flex items-center gap-1.5 font-mono">
            <span>{formattedIp}</span>
            {hostname && hostname !== displayName && (
              <>
                <span className="text-muted/60">·</span>
                <span className="truncate">{hostname}</span>
              </>
            )}
            {subtitle && (
              <>
                <span className="text-muted/60">·</span>
                <span className="truncate normal-case font-sans">{subtitle}</span>
              </>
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
