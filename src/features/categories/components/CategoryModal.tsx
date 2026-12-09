import { ImagePlus } from 'lucide-react';
import { useState } from 'react';
import { CATEGORY_ICONS, iconKeyFor } from '../../../components/ui/iconMap';
import { Modal } from '../../../components/ui/Modal';
import type { VaultCategory } from '../../vault/types';

const ICON_KEYS = Object.keys(CATEGORY_ICONS);

interface CategoryModalProps {
  initialCategory?: VaultCategory | null;
  onClose: () => void;
  /** Returns true when the save was accepted (the dialog then closes). */
  onSave: (category: VaultCategory) => boolean;
}

export function CategoryModal({ initialCategory, onClose, onSave }: CategoryModalProps) {
  const [name, setName] = useState(initialCategory?.name ?? '');
  const [mode, setMode] = useState<'icon' | 'image'>(initialCategory?.visual.type ?? 'icon');
  const [iconKey, setIconKey] = useState(
    (initialCategory?.visual.type === 'icon' && iconKeyFor(initialCategory.visual.value)) || 'folder',
  );
  const [image, setImage] = useState(initialCategory?.visual.type === 'image' ? initialCategory.visual.value : '');
  const [touched, setTouched] = useState(false);

  function handleImagePick(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImage(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function handleSubmit(close: () => void) {
    setTouched(true);
    if (!name.trim()) return;
    if (mode === 'image' && !image) return;

    const accepted = onSave({
      id: initialCategory?.id ?? '',
      name: name.trim(),
      isPlate: /plate|license/i.test(name),
      visual: mode === 'image' ? { type: 'image', value: image } : { type: 'icon', value: `lucide:${iconKey}` },
    });
    if (accepted) close();
  }

  return (
    <Modal onClose={onClose} title={initialCategory ? 'Edit category' : 'New category'}>
      {(close) => (
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit(close);
          }}
        >
          <div className="form-scroll">
            <label className="field">
              <span className="field-label">Name</span>
              <input
                aria-invalid={touched && !name.trim()}
                placeholder="e.g. Insurance, Subscriptions"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
              {touched && !name.trim() ? <span className="field-error">Give the category a name.</span> : null}
            </label>

            <div className="field">
              <span className="field-label">Look</span>
              <div aria-label="Category look" className="segmented" role="radiogroup">
                <label className={`segment${mode === 'icon' ? ' active' : ''}`}>
                  <input checked={mode === 'icon'} onChange={() => setMode('icon')} type="radio" />
                  Icon
                </label>
                <label className={`segment${mode === 'image' ? ' active' : ''}`}>
                  <input checked={mode === 'image'} onChange={() => setMode('image')} type="radio" />
                  Image
                </label>
              </div>
            </div>

            {mode === 'icon' ? (
              <div aria-label="Icon" className="icon-grid" role="radiogroup">
                {ICON_KEYS.map((key) => {
                  const Icon = CATEGORY_ICONS[key];
                  return (
                    <button
                      aria-checked={key === iconKey}
                      aria-label={key.replace('-', ' ')}
                      className={`icon-choice${key === iconKey ? ' selected' : ''}`}
                      key={key}
                      onClick={() => setIconKey(key)}
                      role="radio"
                      type="button"
                    >
                      <Icon size={20} strokeWidth={1.75} />
                    </button>
                  );
                })}
              </div>
            ) : (
              <label className="upload-box">
                {image ? (
                  <img alt="Category preview" className="upload-preview" src={image} />
                ) : (
                  <ImagePlus aria-hidden size={22} strokeWidth={1.75} />
                )}
                <span>{image ? 'Choose a different image' : 'Choose a small square image'}</span>
                <input accept="image/*" className="visually-hidden" onChange={(event) => handleImagePick(event.target.files?.[0])} type="file" />
              </label>
            )}
          </div>

          <div className="dialog-actions">
            <button className="btn btn-secondary" onClick={close} type="button">
              Cancel
            </button>
            <button className="btn btn-primary" type="submit">
              {initialCategory ? 'Save changes' : 'Create category'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
