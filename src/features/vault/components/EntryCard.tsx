import { Check, Copy, Eye, EyeOff, LoaderCircle, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { CategoryIcon } from '../../../components/ui/icons';
import { useSyncStore } from '../../sync/useSyncStore';
import type { VaultCategory, VaultEntry } from '../types';
import { isPlateCategory } from '../utils';
import { PlatePreview } from './PlatePreview';

const SENSITIVE = /pass|pin|ssn|social|secret|cvv|cvc|security|code|routing|account\s*#|acct/i;

function FieldRow({ name, value }: { name: string; value: string }) {
  const pushToast = useSyncStore((state) => state.pushToast);
  const sensitive = SENSITIVE.test(name);
  const [revealed, setRevealed] = useState(!sensitive);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      pushToast({ tone: 'error', message: 'Couldn’t copy. Your browser blocked clipboard access.' });
    }
  }

  return (
    <div className="field-row">
      <div className="field-text">
        <span className="field-name">{name || 'Field'}</span>
        <span className={`field-value${revealed ? '' : ' is-masked'}`}>
          {revealed ? value : '•'.repeat(Math.min(Math.max(value.length, 6), 14))}
        </span>
      </div>
      <div className="field-actions">
        {sensitive ? (
          <button
            aria-label={revealed ? `Hide ${name}` : `Reveal ${name}`}
            className="icon-btn icon-btn-sm"
            onClick={() => setRevealed((value) => !value)}
            type="button"
          >
            {revealed ? <EyeOff size={16} strokeWidth={1.75} /> : <Eye size={16} strokeWidth={1.75} />}
          </button>
        ) : null}
        <button
          aria-label={`Copy ${name}`}
          className={`icon-btn icon-btn-sm${copied ? ' is-done' : ''}`}
          onClick={() => void copy()}
          type="button"
        >
          {copied ? <Check size={16} strokeWidth={2} /> : <Copy size={16} strokeWidth={1.75} />}
        </button>
      </div>
    </div>
  );
}

interface EntryCardProps {
  entry: VaultEntry;
  category?: VaultCategory;
  showCategory: boolean;
  canEdit: boolean;
  leaving: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

export function EntryCard({ entry, category, showCategory, canEdit, leaving, onEdit, onDelete }: EntryCardProps) {
  const pending = useSyncStore((state) => Boolean(state.pendingIds[entry.id]));
  const showPlate = isPlateCategory(category) && entry.showPlate && entry.plateNumber;

  return (
    <div className={`entry-wrap${leaving ? ' is-leaving' : ''}`}>
      <article aria-busy={pending} className={`entry-card${pending ? ' is-pending' : ''}`}>
        <header className="entry-head">
          <div className="entry-title">
            <h3>{entry.label}</h3>
            {showCategory && category ? (
              <span className="chip">
                <CategoryIcon category={category} size={13} />
                {category.name}
              </span>
            ) : null}
          </div>
          <div className="entry-actions">
            {pending ? (
              <span className="pending-dot" title="Saving to Dropbox…">
                <LoaderCircle aria-label="Saving" className="spin" size={16} strokeWidth={2} />
              </span>
            ) : null}
            {canEdit ? (
              <>
                <button aria-label={`Edit ${entry.label}`} className="icon-btn" onClick={onEdit} type="button">
                  <Pencil size={17} strokeWidth={1.75} />
                </button>
                <button aria-label={`Delete ${entry.label}`} className="icon-btn icon-btn-danger" onClick={onDelete} type="button">
                  <Trash2 size={17} strokeWidth={1.75} />
                </button>
              </>
            ) : null}
          </div>
        </header>

        {showPlate ? (
          <PlatePreview className="card-plate" plateImage={entry.plateImage} plateNumber={entry.plateNumber} />
        ) : null}

        {entry.fields.length || entry.notes ? (
          <div className="field-list">
            {entry.fields.map((field, index) => (
              <FieldRow key={`${field.key}-${index}`} name={field.key} value={field.value} />
            ))}
            {entry.notes ? (
              <div className="field-row field-notes">
                <div className="field-text">
                  <span className="field-name">Notes</span>
                  <span className="field-value field-value-prose">{entry.notes}</span>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </article>
    </div>
  );
}
