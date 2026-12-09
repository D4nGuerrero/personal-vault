import { Trash2 } from 'lucide-react';
import { Modal } from '../../../components/ui/Modal';

interface ConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({ title, description, confirmLabel, onCancel, onConfirm }: ConfirmDialogProps) {
  return (
    <Modal hideTitle onClose={onCancel} size="sm" title={title}>
      {(close) => (
        <div className="confirm">
          <span className="confirm-icon">
            <Trash2 aria-hidden size={22} strokeWidth={1.75} />
          </span>
          <h2>{title}</h2>
          <p>{description}</p>
          <div className="dialog-actions">
            <button className="btn btn-secondary" onClick={close} type="button">
              Cancel
            </button>
            <button
              className="btn btn-danger"
              onClick={() => {
                onConfirm();
                close();
              }}
              type="button"
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
