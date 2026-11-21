import { Star } from 'lucide-react';
import type React from 'react';
import Presence from './ui/Presence';
export interface IdentityCardProps {
  displayName?: string | null;
  hostname?: string | null;
  status?: string;
  isSelf?: boolean;
  isSelected?: boolean;
  subtitle?: string | null;
  rightAction?: React.ReactNode;
  unreadCount?: number;
  lastMessageAt?: number;
  isFavorite?: boolean;
  localLabel?: string;
  onToggleFavorite?: (event: React.MouseEvent) => void;
  onClick?: () => void;
  className?: string;
}
export function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.length > 1
    ? (parts[0][0] + parts[1][0]).toUpperCase()
    : (name || 'Me').slice(0, 2).toUpperCase();
}
export default function IdentityCard({ displayName, hostname, isSelf = false, isSelected = false, subtitle, rightAction, status = 'ONLINE', unreadCount = 0, lastMessageAt, isFavorite = false, localLabel, onToggleFavorite, onClick, className = '' }: IdentityCardProps) {
  const name = displayName?.trim() || hostname?.trim() || (isSelf ? 'This device' : 'Device');
  const lastMessageDate = lastMessageAt == null ? null : new Date(lastMessageAt);
  const hasMessageDate = lastMessageDate && Number.isFinite(lastMessageDate.getTime());
  const online = status === 'ONLINE' || isSelf;
  return (
    <div
      className={'ui-peer-row ' + className}
      data-selected={isSelected}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      aria-label={onClick ? name : undefined}
      onKeyDown={event => {
        if (event.currentTarget === event.target && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          onClick?.();
        }
      }}
    >
      <div className="ui-avatar" aria-hidden="true">
        {getInitials(name)}<span className={'ui-status-dot '+(online?'is-online':'')} />
      </div>
      <div className="ui-peer-copy">
        <div className="ui-peer-title">
          <strong>{name}{isSelf ? ' (You)' : ''}</strong>
          {hasMessageDate && <time className="ui-peer-time" dateTime={lastMessageDate.toISOString()}>{lastMessageDate.toLocaleDateString() === new Date().toLocaleDateString() ? lastMessageDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : lastMessageDate.toLocaleDateString([], { month: 'short', day: 'numeric' })}</time>}
        </div>
        {localLabel && <span className="ui-contact-label" title="Private label stored on this device">{localLabel}</span>}
        <div className={subtitle && online ? 'sr-only' : undefined}><Presence online={online} self={isSelf} indicator={false} /></div>
        <div className="ui-peer-preview">{subtitle && <p>{subtitle}</p>}{unreadCount > 0 && <span className="ui-count" aria-label={unreadCount + ' unread messages'}>{unreadCount}</span>}</div>
      </div>
      {onToggleFavorite && (
        <button className="ui-favorite" onClick={onToggleFavorite} aria-label={isFavorite ? 'Remove favorite' : 'Add favorite'}>
          <Star size={14} fill={isFavorite ? 'currentColor' : 'none'} />
        </button>
      )}
      {rightAction && <div className="ui-peer-action">{rightAction}</div>}
    </div>
  );
}
