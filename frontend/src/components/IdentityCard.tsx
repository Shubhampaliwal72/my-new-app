import { Star } from 'lucide-react';
import type React from 'react';
export interface IdentityCardProps {
    displayName?: string | null;
    hostname?: string | null;
    ipAddress: string;
    tcpPort?: number | null;
    status?: string;
    isSelf?: boolean;
    isSelected?: boolean;
    subtitle?: string | null;
    rightAction?: React.ReactNode;
    isLight?: boolean;
    avatarUrl?: string | null;
    unreadCount?: number;
    effectiveAccent?: string;
    isFavorite?: boolean;
    onToggleFavorite?: (event: React.MouseEvent) => void;
    onClick?: () => void;
    className?: string;
}
export function getInitials(name: string) { const parts = name.trim().split(/\s+/).filter(Boolean); return parts.length > 1 ? (parts[0][0] + parts[1][0]).toUpperCase() : (name || 'Me').slice(0, 2).toUpperCase(); }
export default function IdentityCard({ displayName, hostname, isSelf = false, isSelected = false, subtitle, rightAction, status = 'ONLINE', unreadCount = 0, isFavorite = false, onToggleFavorite, onClick, className = '' }: IdentityCardProps) {
    const name = displayName?.trim() || hostname?.trim() || (isSelf ? 'This device' : 'Device');
    const online = status === 'ONLINE' || isSelf;
    return <div className={'ui-peer-row ' + className} data-selected={isSelected} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} aria-label={onClick ? name : undefined} onKeyDown={event => { if (event.currentTarget === event.target && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        onClick?.();
    } }}>
    <div className="ui-avatar">{getInitials(name)}
    <span className={'ui-status-dot ' + (online ? 'is-online' : '')}/>
    </div>
    <div className="ui-peer-copy">
    <div className="ui-peer-title">
    <strong>{name}{isSelf ? ' (You)' : ''}
    </strong>{unreadCount > 0 && <span className="ui-count">{unreadCount}
        </span>}
    </div>
    <p>{subtitle || (online ? 'Available to chat' : 'Offline')}
    </p>
    </div>{onToggleFavorite && <button className="ui-favorite" onClick={onToggleFavorite} aria-label={isFavorite ? 'Remove favorite' : 'Add favorite'}>
        <Star size={14} fill={isFavorite ? 'currentColor' : 'none'}/>
        </button>}{rightAction && <div className="ui-peer-action">{rightAction}
        </div>}
    </div>;
}
