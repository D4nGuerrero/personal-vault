import { Ellipsis, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useRef, useState } from 'react';
import { useSyncStore } from '../../features/sync/useSyncStore';
import { useVaultStore } from '../../features/vault/store/useVaultStore';
import { CategoryIcon } from '../ui/icons';
import { useDismiss } from '../ui/useDismiss';

interface CategoryNavProps {
  activeCategoryId: string;
  canEdit: boolean;
  onSelectCategory: (categoryId: string) => void;
  onNewCategory: () => void;
  onEditCategory: (categoryId: string) => void;
  onDeleteCategory: (categoryId: string, label: string) => void;
}

function CategoryMenu({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  const dismiss = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, dismiss);

  return (
    <div className="menu-anchor cat-menu" onClick={(event) => event.stopPropagation()} ref={ref}>
      <button
        aria-expanded={open}
        aria-label="Category options"
        className="icon-btn icon-btn-sm"
        onClick={() => setOpen((value) => !value)}
        type="button"
      >
        <Ellipsis size={16} strokeWidth={1.75} />
      </button>
      {open ? (
        <div className="popover cat-popover" role="menu">
          <button
            className="menu-item"
            onClick={() => {
              setOpen(false);
              onEdit();
            }}
            role="menuitem"
            type="button"
          >
            <Pencil aria-hidden size={16} strokeWidth={1.75} /> Edit
          </button>
          <button
            className="menu-item danger"
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
            role="menuitem"
            type="button"
          >
            <Trash2 aria-hidden size={16} strokeWidth={1.75} /> Delete
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Sidebar list on desktop, horizontal chip row on phones. */
export function Sidebar({
  activeCategoryId,
  canEdit,
  onSelectCategory,
  onNewCategory,
  onEditCategory,
  onDeleteCategory,
}: CategoryNavProps) {
  const categories = useVaultStore((state) => state.categories);
  const entries = useVaultStore((state) => state.entries);
  const pendingIds = useSyncStore((state) => state.pendingIds);

  return (
    <nav aria-label="Categories" className="cat-nav">
      <div className="cat-nav-heading">Categories</div>
      <div className="cat-list">
        <button
          aria-current={activeCategoryId === 'all' ? 'page' : undefined}
          className={`cat-item${activeCategoryId === 'all' ? ' active' : ''}`}
          onClick={() => onSelectCategory('all')}
          type="button"
        >
          <span className="cat-icon">
            <Layers aria-hidden size={18} strokeWidth={1.75} />
          </span>
          <span className="cat-name">All entries</span>
          <span className="cat-count">{entries.length}</span>
        </button>

        {categories.map((category) => {
          const count = entries.filter((entry) => entry.categoryId === category.id).length;
          const active = activeCategoryId === category.id;
          return (
            <div
              aria-current={active ? 'page' : undefined}
              className={`cat-item${active ? ' active' : ''}${pendingIds[category.id] ? ' is-pending' : ''}`}
              key={category.id}
              onClick={() => onSelectCategory(category.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') onSelectCategory(category.id);
              }}
              role="button"
              tabIndex={0}
            >
              <span className="cat-icon">
                <CategoryIcon category={category} />
              </span>
              <span className="cat-name">{category.name}</span>
              <span className="cat-count">{count}</span>
              {canEdit ? (
                <CategoryMenu
                  onDelete={() => onDeleteCategory(category.id, category.name)}
                  onEdit={() => onEditCategory(category.id)}
                />
              ) : null}
            </div>
          );
        })}

        {canEdit ? (
          <button className="cat-item cat-add" onClick={onNewCategory} type="button">
            <span className="cat-icon">
              <Plus aria-hidden size={18} strokeWidth={1.75} />
            </span>
            <span className="cat-name">New category</span>
          </button>
        ) : null}
      </div>
    </nav>
  );
}
