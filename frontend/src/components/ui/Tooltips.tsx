import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** One delegated tooltip layer keeps long conversation lists lightweight. */
export default function Tooltips() {
  const id = useId();
  const [hint, setHint] = useState<{ target: HTMLElement; text: string } | null>(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const popup = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let openTimer: ReturnType<typeof setTimeout> | undefined;
    let closeTimer: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => { clearTimeout(openTimer); clearTimeout(closeTimer); };
    const hide = () => { cancel(); current.current = null; setHint(null); };
    const scheduleHide = () => { clearTimeout(closeTimer); closeTimer = setTimeout(hide, 120); };
    const targetFor = (node: EventTarget | null) => {
      if (!(node instanceof Element)) return null;
      const target = node.closest<HTMLElement>('[data-tooltip], button[aria-label]');
      if (!target || (!target.dataset.tooltip && target.textContent?.trim())) return null;
      return target;
    };
    const show = (target: HTMLElement, immediate: boolean) => {
      clearTimeout(closeTimer);
      if (current.current === target) return;
      clearTimeout(openTimer);
      current.current = target;
      const text = target.dataset.tooltip || target.getAttribute('aria-label');
      if (!text) return;
      setHint(null);
      openTimer = setTimeout(() => {
        if (target.isConnected) setHint({ target, text });
      }, immediate ? 0 : 350);
    };
    const over = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      if (popup.current?.contains(event.target as Node)) { cancel(); return; }
      const target = targetFor(event.target);
      if (target) show(target, false);
    };
    const out = (event: PointerEvent) => {
      if (event.relatedTarget instanceof Node && (current.current?.contains(event.relatedTarget) || popup.current?.contains(event.relatedTarget))) return;
      if (targetFor(event.target) || popup.current?.contains(event.target as Node)) scheduleHide();
    };
    const focus = (event: FocusEvent) => { const target = targetFor(event.target); if (target) show(target, true); else hide(); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); };
    const blur = () => hide();
    document.addEventListener('pointerover', over);
    document.addEventListener('pointerout', out);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', blur);
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', hide);
    document.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    window.addEventListener('blur', hide);
    return () => {
      cancel();
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerout', out);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', blur);
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', hide);
      document.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('blur', hide);
    };
  }, []);

  useLayoutEffect(() => {
    if (!hint || !popup.current) return;
    const anchor = hint.target.getBoundingClientRect();
    const box = popup.current.getBoundingClientRect();
    const gap = 10, edge = 8;
    const above = anchor.top - box.height - gap;
    setPosition({
      left: Math.max(edge, Math.min(anchor.left + (anchor.width - box.width) / 2, window.innerWidth - box.width - edge)),
      top: Math.max(edge, Math.min(above >= edge ? above : anchor.bottom + gap, window.innerHeight - box.height - edge)),
    });
    const previous = hint.target.getAttribute('aria-describedby');
    hint.target.setAttribute('aria-describedby', [previous, id].filter(Boolean).join(' '));
    return () => {
      if (previous) hint.target.setAttribute('aria-describedby', previous);
      else hint.target.removeAttribute('aria-describedby');
    };
  }, [hint, id]);

  return hint && typeof document !== 'undefined' ? createPortal(
    <div ref={popup} id={id} role="tooltip" className="ui-tooltip" style={position}>{hint.text}</div>, document.body,
  ) : null;
}
