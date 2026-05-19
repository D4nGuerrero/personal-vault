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
    <div className="overlay" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal compact-modal">
        <div className="modal-title-row">
          <h3>{initialCategory ? 'Edit Category' : 'New Category'}</h3>
          <button className="icon-button" onClick={onClose} type="button">
            ✕
          </button>
        </div>

        <label className="field-label">
          Category Name
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>

        <div className="field-label">Category Visual</div>
        <div className="choice-row">
          <label className="choice-card">
            <input checked={mode === 'icon'} onChange={() => setMode('icon')} type="radio" />
            <span>Icon</span>
          </label>
          <label className="choice-card">
            <input checked={mode === 'image'} onChange={() => setMode('image')} type="radio" />
            <span>Custom Image</span>
          </label>
        </div>

        {mode === 'icon' ? (
          <div className="stack gap-sm">
            <input
              className="text-input"
              maxLength={8}
              placeholder="Paste an emoji or short icon"
              value={icon}
              onChange={(event) => setIcon(event.target.value)}
            />
            <div className="emoji-grid-react">
              {EMOJIS.map((emoji) => (
                <button
                  className={emoji === icon ? 'emoji-option active' : 'emoji-option'}
                  key={emoji}
                  onClick={() => setIcon(emoji)}
                  type="button"
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="stack gap-sm">
            <input
              accept="image/*"
              className="text-input"
              onChange={(event) => handleImagePick(event.target.files?.[0])}
              type="file"
            />
            {image ? (
              <div className="category-preview image">
                <img alt="Category preview" src={image} />
              </div>
            ) : (
              <div className="category-preview">Upload a small image</div>
            )}
          </div>
        )}

        {mode === 'icon' && <div className="category-preview">{icon || EMOJIS[0] || '📁'}</div>}

        <div className="modal-actions">
          <button className="ghost-button" onClick={onClose} type="button">
            Cancel
          </button>
          <button className="primary-button" onClick={handleSubmit} type="button">
            {initialCategory ? 'Save Changes' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  );
}
