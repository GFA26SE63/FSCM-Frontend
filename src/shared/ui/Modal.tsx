import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from './Button';
import { UrlStateScope } from './urlStateScope';

interface ModalProps {
  open: boolean;
  busy?: boolean;
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
  /** Grey body like the prototype's trace window. */
  wide?: boolean;
  height?: number | string;
}

const dialogs: HTMLDivElement[] = [];

export function Modal({ open, ...props }: ModalProps) {
  return open ? <OpenModal {...props} /> : null;
}

function OpenModal({ title, subtitle, onClose, children, footer, width = 520, wide, height, busy }: Omit<ModalProps, 'open'>) {
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  // Capture the trigger before React mounts any autoFocus field.
  const [trigger] = useState(() => typeof document === 'undefined' ? null : document.activeElement);

  useLayoutEffect(() => {
    const node = dialog.current!;
    dialogs.push(node);
    const recoverFocus = (event: KeyboardEvent) => {
      if (event.target === document.body && dialogs[dialogs.length - 1] === node && event.key === 'Tab') {
        node.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', recoverFocus);
    if (!node.contains(document.activeElement)) node.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('keydown', recoverFocus);
      const wasTop = dialogs[dialogs.length - 1] === node;
      dialogs.splice(dialogs.indexOf(node), 1);
      if (wasTop && trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, [trigger]);

  // A retry or save can remove the focused control while the dialog stays open.
  useLayoutEffect(() => {
    const node = dialog.current;
    if (node && dialogs[dialogs.length - 1] === node && document.activeElement === document.body) {
      node.focus({ preventScroll: true });
    }
  });

  const dismiss = () => { if (!busy) onClose(); };
  return (
    <div className="overlay" onMouseDown={event => {
      if (event.target === event.currentTarget) {
        event.preventDefault();
        dismiss();
      }
    }}>
      <div ref={dialog} className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true"
        aria-labelledby={titleId} aria-busy={busy} tabIndex={-1} style={{ width, height }}
        onKeyDown={event => {
          const node = event.currentTarget;
          if (event.defaultPrevented || dialogs[dialogs.length - 1] !== node || !node.contains(event.target as Node)) return;
          if (event.key === 'Escape') {
            event.stopPropagation();
            event.preventDefault();
            dismiss();
          }
          if (event.key !== 'Tab') return;
          const controls = Array.from(node.querySelectorAll<HTMLElement>(
            'button, input, select, textarea, a[href], summary, [tabindex], [contenteditable="true"]',
          )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length > 0);
          const first = controls[0] ?? node;
          const last = controls[controls.length - 1] ?? node;
          if (event.target === node || event.target === (event.shiftKey ? first : last)) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
          }
        }}>
        <div className="modal-hd">
          <div className="spacer">
            <div id={titleId} className="modal-title">{title}</div>
            {subtitle && <div className="muted small">{subtitle}</div>}
          </div>
          <Button disabled={busy} onClick={dismiss} aria-label="Đóng" title="Đóng" className="modal-close"><X size={18} aria-hidden /></Button>
        </div>
        <div className="modal-bd">
          <UrlStateScope.Provider value={false}>{children}</UrlStateScope.Provider>
        </div>
        {footer && <div className="modal-ft">{footer}</div>}
      </div>
    </div>
  );
}
