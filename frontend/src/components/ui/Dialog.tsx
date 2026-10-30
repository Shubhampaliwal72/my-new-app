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
