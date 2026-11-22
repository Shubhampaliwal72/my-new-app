# Shared UI primitives

## frontend/src/components/ui/Dialog.tsx

~~~tsx
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import {createPortal} from 'react-dom';

interface DialogProps {
  title: string;
  className?: string;
  description?: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}

export default function Dialog({ title, description, onClose, busy = false, children, footer, className = '' }: DialogProps) {
  const heading = useId();
  const panel = useRef<HTMLDivElement>(null);
  const latest = useRef({ onClose, busy });
  latest.current = { onClose, busy };
  useEffect(() => {
    const previous = document.activeElement;
    const frame = requestAnimationFrame(() => panel.current?.focus());
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !latest.current.busy) {
        event.preventDefault();
        latest.current.onClose();
      }
      if (event.key !== 'Tab' || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select, textarea, [tabindex="0"]')].filter(item => item.offsetParent !== null);
      const first = items[0];
      const last = items.at(-1);
      if (!first) {
        event.preventDefault();
        panel.current.focus();
        return;
      }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel.current)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', keyboard);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', keyboard);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  const content = (
    <div className="ui-overlay" onMouseDown={event => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <div ref={panel} className={'ui-dialog '+className} role="dialog" aria-modal="true" aria-labelledby={heading} aria-busy={busy} tabIndex={-1}>
        <header className="ui-dialog-header">
          <div>
            <h2 id={heading}>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button className="ui-icon-button" type="button" aria-label="Close dialog" onClick={onClose} disabled={busy}>
            <X size={18} />
          </button>
        </header>
        <div className="ui-dialog-body">{children}</div>
        {footer && <footer className="ui-dialog-footer">{footer}</footer>}
      </div>
    </div>
  );
  return typeof document==='undefined'?content:createPortal(content,document.body);
}

~~~

## frontend/src/components/ui/FloatingLayer.tsx

~~~tsx
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';

type Props={anchor:HTMLElement;close:()=>void;children:ReactNode;className:string;label:string;menu?:boolean;above?:boolean};
/** Portals escape scrolling/animated ancestors, while coordinates stay inside the chat. */
export default function FloatingLayer({anchor,close,children,className,label,menu=false,above=false}:Props){
 const popup=useRef<HTMLDivElement>(null),latest=useRef(close);latest.current=close;
 const [position,setPosition]=useState({left:0,top:0,maxWidth:1,maxHeight:1,ready:false});
 useLayoutEffect(()=>{
  const boundary=anchor.closest<HTMLElement>('.conversation-workspace');
  const update=()=>{
   const element=popup.current;if(!element||!anchor.isConnected){latest.current();return}
   const area=boundary?.getBoundingClientRect(),box=anchor.getBoundingClientRect();
   const left=Math.max(8,(area?.left||0)+8),right=Math.min(innerWidth-8,(area?.right||innerWidth)-8),top=Math.max(8,(area?.top||0)+8),bottom=Math.min(innerHeight-8,(area?.bottom||innerHeight)-8);
   const maxWidth=Math.max(1,right-left);element.style.maxWidth=maxWidth+'px';
   const width=Math.min(element.getBoundingClientRect().width,maxWidth),height=element.scrollHeight;
   const up=Math.max(0,box.top-top-8),down=Math.max(0,bottom-box.bottom-8);
   const useAbove=above?(height<=up||up>=down):!(height<=down||down>=up);
   const maxHeight=Math.max(1,Math.min(bottom-top,useAbove?up:down)),visibleHeight=Math.min(height,maxHeight);
   const desiredTop=useAbove?box.top-8-visibleHeight:box.bottom+8;
   setPosition({left:Math.max(left,Math.min(box.left,right-width)),top:Math.max(top,Math.min(desiredTop,bottom-visibleHeight)),maxWidth,maxHeight,ready:true});
  };
  update();const observer=new ResizeObserver(update);if(popup.current)observer.observe(popup.current);if(boundary)observer.observe(boundary);
  window.addEventListener('resize',update);return()=>{observer.disconnect();window.removeEventListener('resize',update)};
 },[anchor,above]);
 useEffect(()=>{
  if(!position.ready)return;
  const focus=()=>{
   const element=popup.current?.querySelector<HTMLElement>(menu?'button:not(:disabled)':'input:not(:disabled), button:not(:disabled), [tabindex="0"]');
   element?.focus({preventScroll:true});return !!element;
  };
  if(focus())return;
  // Lazy-loaded emoji content may not exist when the layer first becomes visible.
  const observer=new MutationObserver(()=>{if(focus())observer.disconnect()});
  if(popup.current)observer.observe(popup.current,{childList:true,subtree:true});
  return()=>observer.disconnect();
 },[menu,position.ready]);
 useEffect(()=>{
  const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!popup.current?.contains(event.target)&&!anchor.contains(event.target))latest.current()};
  const scroll=(event:Event)=>{if(event.target instanceof Node&&!popup.current?.contains(event.target))latest.current()};
  const focusOutside=(event:FocusEvent)=>{if(event.target instanceof Node&&!popup.current?.contains(event.target)&&!anchor.contains(event.target))latest.current()};
  const key=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();latest.current();anchor.focus()}
  };
  document.addEventListener('pointerdown',outside);document.addEventListener('scroll',scroll,true);document.addEventListener('keydown',key);document.addEventListener('focusin',focusOutside);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('scroll',scroll,true);document.removeEventListener('keydown',key);document.removeEventListener('focusin',focusOutside)};
 },[anchor]);
 return createPortal(<div ref={popup} className={'ui-floating-layer '+className} role={menu?'menu':'dialog'} aria-label={label} style={{position:'fixed',left:position.left,top:position.top,bottom:'auto',maxWidth:position.maxWidth,maxHeight:position.maxHeight,visibility:position.ready?'visible':'hidden'}} onKeyDown={event=>{
  if(!menu)return;const buttons=[...popup.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')],index=buttons.indexOf(document.activeElement as HTMLButtonElement);
  const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:event.key==='ArrowDown'?(index+1)%buttons.length:event.key==='ArrowUp'?(index-1+buttons.length)%buttons.length:-1;
  if(next>=0){event.preventDefault();buttons[next]?.focus()}
  if(event.key==='Tab'){latest.current();anchor.focus()}
 }}>{children}</div>,document.body);
}

~~~

## frontend/src/components/Brand.tsx

~~~tsx
import darkLogo from '../assets/brand/logo-dark.png';
import lightLogo from '../assets/brand/logo-light.png';
import darkMark from '../assets/brand/mark-dark.png';
import lightMark from '../assets/brand/mark-light.png';
import { CONFIG } from '../config/env';

/** Crop only the supplied logos' transparent margins; preserve original pixels. */
export default function Brand({ variant = 'logo', className = '' }: { variant?: 'logo' | 'mark'; className?: string }) {
  if (variant === 'mark') return <span className={'brand-mark ' + className} role="img" aria-label={CONFIG.appName}>
    <img className="brand-on-dark" src={darkMark} alt="" width={512} height={512} />
    <img className="brand-on-light" src={lightMark} alt="" width={512} height={512} />
  </span>;
  return <svg className={'brand-logo ' + className} viewBox="65 45 788 310" role="img" aria-label={CONFIG.appName} preserveAspectRatio="xMinYMid meet">
    <image className="brand-on-dark" href={darkLogo} width="1200" height="400" />
    <image className="brand-on-light" href={lightLogo} width="1200" height="400" />
  </svg>;
}

~~~

## frontend/src/components/IdentityCard.tsx

~~~tsx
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

~~~

## frontend/src/components/ui/Presence.tsx

~~~tsx
/** Presence describes reachability, never message delivery or read state. */
export default function Presence({ online, self = false, indicator = true, dotOnly = false }: { online: boolean; self?: boolean;indicator?:boolean;dotOnly?:boolean }) {
  return <span className={'ui-presence ' + (online ? 'is-online' : '')}>
    {indicator&&<span className={'ui-status-dot '+(online?'is-online':'')} aria-hidden="true"/>}{dotOnly?<span className="sr-only">{online?'Online':'Offline'}</span>:self?'This device':online?'Online':'Offline'}
  </span>;
}

~~~


