import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { exitDelay } from './motion';

interface ModalProps {
  title: string;
  onClose: () => void;
  /** Render prop gets `close`, which plays the exit animation before onClose. */
  children: (close: () => void) => ReactNode;
  size?: 'sm' | 'md';
  hideTitle?: boolean;
}

/**
 * Dialog that fades/scales in on desktop and slides up as a sheet on phones,
 * with a matching exit animation. Respects prefers-reduced-motion.
 */
export function Modal({ title, onClose, children, size = 'md', hideTitle = false }: ModalProps) {
  const [closing, setClosing] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => setClosing(true), []);

  // Play the exit animation, then unmount.
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(onClose, exitDelay());
    return () => window.clearTimeout(timer);
  }, [closing, onClose]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const first = dialogRef.current?.querySelector<HTMLElement>('input, select, textarea, button:not(.modal-close)');
    first?.focus({ preventScroll: true });
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') close();
    }
    document.addEventListener('keydown', onKey);
    document.body.classList.add('modal-open');
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('modal-open');
      previous?.focus?.({ preventScroll: true });
    };
  }, [close]);

  return (
    <div
      className={`overlay${closing ? ' is-closing' : ''}`}
      onPointerDown={(event) => event.target === event.currentTarget && close()}
    >
      <div aria-label={title} aria-modal="true" className={`dialog dialog-${size}`} ref={dialogRef} role="dialog">
        <span aria-hidden className="sheet-grip" />
        {hideTitle ? null : (
          <div className="dialog-head">
            <h2>{title}</h2>
            <button aria-label="Close" className="icon-btn modal-close" onClick={close} type="button">
              <X size={18} strokeWidth={1.75} />
            </button>
          </div>
        )}
        {children(close)}
      </div>
    </div>
  );
}
