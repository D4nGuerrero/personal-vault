import { CircleCheck, Info, TriangleAlert, X } from 'lucide-react';
import { useEffect } from 'react';
import { useSyncStore, type Toast } from '../../features/sync/useSyncStore';

const ICONS = { error: TriangleAlert, success: CircleCheck, info: Info };

function ToastItem({ toast }: { toast: Toast }) {
  const dismiss = useSyncStore((state) => state.dismissToast);
  const Icon = ICONS[toast.tone];

  useEffect(() => {
    // Errors with an action stay until handled; everything else fades on its own.
    if (toast.tone === 'error' && toast.action) return;
    const timer = window.setTimeout(() => dismiss(toast.id), toast.tone === 'error' ? 6000 : 2600);
    return () => window.clearTimeout(timer);
  }, [dismiss, toast]);

  return (
    <div className={`toast toast-${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}>
      <Icon aria-hidden className="toast-icon" size={18} strokeWidth={1.75} />
      <span className="toast-message">{toast.message}</span>
      {toast.action && toast.actionLabel ? (
        <button
          className="toast-action"
          onClick={() => {
            dismiss(toast.id);
            toast.action?.();
          }}
          type="button"
        >
          {toast.actionLabel}
        </button>
      ) : null}
      <button aria-label="Dismiss" className="icon-btn toast-close" onClick={() => dismiss(toast.id)} type="button">
        <X size={16} strokeWidth={1.75} />
      </button>
    </div>
  );
}

export function Toasts() {
  const toasts = useSyncStore((state) => state.toasts);
  return (
    <div aria-live="polite" className="toast-stack">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
