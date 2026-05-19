import { useState } from 'react';
import type { VaultCategory } from '../../vault/types';

const EMOJIS = ['🏎️', '🚗', '🚙', '🏠', '💧', '⚡', '📄', '💳', '🔐', '📱', '🩺', '🏦', '📦', '🎓', '📶', '🌐', '🔑', '💡', '📋', '🛡️', '✈️', '🏋️', '🎮', '📷'];

interface CategoryModalProps {
  initialCategory?: VaultCategory | null;
  onClose: () => void;
  onSave: (category: VaultCategory) => void;
}

export function CategoryModal({ initialCategory, onClose, onSave }: CategoryModalProps) {
  const [name, setName] = useState(initialCategory?.name ?? '');
  const [mode, setMode] = useState<'icon' | 'image'>(initialCategory?.visual.type ?? 'icon');
  const [icon, setIcon] = useState(
    initialCategory?.visual.type === 'icon' ? initialCategory.visual.value : EMOJIS[0],
  );
  const [image, setImage] = useState(
    initialCategory?.visual.type === 'image' ? initialCategory.visual.value : '',
  );

  function handleImagePick(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setImage(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function handleSubmit() {
    if (!name.trim()) return;
    if (mode === 'image' && !image) return;

    onSave({
      id: initialCategory?.id ?? '',
      name: name.trim(),
      isPlate: /plate|license/i.test(name),
      visual: mode === 'image' ? { type: 'image', value: image } : { type: 'icon', value: icon || EMOJIS[0] || '📁' },
    });
  }

  return (
    <div
      className="category-modal-overlay"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="category-modal-shell">
        <div className="modal-title">
          <span>{initialCategory ? 'Edit Category' : 'New Category'}</span>
          <button className="close-btn" onClick={onClose} type="button">
            ✕
          </button>
        </div>

        <div className="form-group">
          <label className="form-label">Category Name</label>
          <input
            className="form-input"
            placeholder="e.g. Insurance, Subscriptions..."
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div className="form-group">
          <label className="form-label">Category Visual</label>
          <div className="cat-mode-row">
            <label className="cat-mode-opt">
              <input checked={mode === 'icon'} onChange={() => setMode('icon')} type="radio" />
              <span>Icon</span>
            </label>
            <label className="cat-mode-opt">
              <input checked={mode === 'image'} onChange={() => setMode('image')} type="radio" />
              <span>Custom Image</span>
            </label>
          </div>

          {mode === 'icon' ? (
            <div className="cat-visual-panel">
              <input
                className="cat-upload-input"
                maxLength={8}
                placeholder="Paste an emoji or short icon"
                value={icon}
                onChange={(event) => setIcon(event.target.value)}
              />
              <div className="emoji-grid">
                {EMOJIS.map((emoji) => (
                  <button
                    className={emoji === icon ? 'emoji-opt selected' : 'emoji-opt'}
                    key={emoji}
                    onClick={() => setIcon(emoji)}
                    type="button"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <div className="cat-help">Paste an emoji or pick one below.</div>
            </div>
          ) : (
            <div className="cat-visual-panel">
              <div className="cat-upload-box">
                <input
                  accept="image/*"
                  className="cat-upload-input"
                  onChange={(event) => handleImagePick(event.target.files?.[0])}
                  type="file"
                />
                <div className="cat-help">Upload a small square image for the category.</div>
              </div>
            </div>
          )}

          <div className="cat-preview">
            {mode === 'image' ? (
              image ? <img alt="Category preview" src={image} /> : null
            ) : (
              <div className="cat-preview-text">{icon || EMOJIS[0] || '📁'}</div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn-ghost" onClick={onClose} type="button">
            Cancel
          </button>
          <button className="btn-primary" onClick={handleSubmit} type="button">
            {initialCategory ? 'Save Changes' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  );
}
