import { Inbox, Lock, LogIn, Plus, Search, SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import { AppHeader } from "../../../components/layout/AppHeader";
import { Sidebar } from "../../../components/layout/Sidebar";
import { CategoryIcon } from "../../../components/ui/icons";
import { exitDelay } from "../../../components/ui/motion";
import { Toasts } from "../../../components/ui/Toasts";
import { CategoryModal } from "../../categories/components/CategoryModal";
import { EntryModal } from "../../entries/components/EntryModal";
import { useSyncStore } from "../../sync/useSyncStore";
import { useVaultStore } from "../store/useVaultStore";
import type { VaultCategory, VaultEntry } from "../types";
import { categoryNameMap, createId, matchesEntryQuery } from "../utils";
import { ConfirmDialog } from "./ConfirmDialog";
import { EntryCard } from "./EntryCard";

type DeleteTarget =
  | { kind: "entry"; id: string; label: string }
  | { kind: "category"; id: string; label: string }
  | null;

export function VaultWorkspace() {
  const categories = useVaultStore((state) => state.categories);
  const entries = useVaultStore((state) => state.entries);
  const commit = useSyncStore((state) => state.commit);
  const ensureCanEdit = useSyncStore((state) => state.ensureCanEdit);
  const isSignedIn = useSyncStore((state) => state.isSignedIn);
  const signIn = useSyncStore((state) => state.signIn);

  const [activeCategoryId, setActiveCategoryId] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [entryModal, setEntryModal] = useState<{ mode: "create" | "edit"; entry?: VaultEntry } | null>(null);
  const [categoryModal, setCategoryModal] = useState<VaultCategory | null | undefined>(undefined);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [leavingIds, setLeavingIds] = useState<Record<string, true>>({});

  const categoryMap = useMemo(() => categoryNameMap(categories), [categories]);
  const filteredEntries = useMemo(() => {
    const byCategory =
      activeCategoryId === "all" ? entries : entries.filter((entry) => entry.categoryId === activeCategoryId);
    return query.trim() ? byCategory.filter((entry) => matchesEntryQuery(entry, query.trim())) : byCategory;
  }, [activeCategoryId, entries, query]);

  const activeCategory = activeCategoryId === "all" ? undefined : categoryMap.get(activeCategoryId);

  // Edits require a Dropbox sign-in so Dropbox stays the single source of truth.
  // Signed out this starts the (tap-initiated) Dropbox redirect; offline it explains why not.
  function withEditAccess(action: () => void) {
    if (ensureCanEdit()) action();
  }

  // Optimistic: commit() updates the list right away and saves in the background.
  function handleSaveEntry(nextEntry: VaultEntry) {
    return commit({
      type: "upsertEntry",
      entry: {
        ...nextEntry,
        id: nextEntry.id || createId("entry"),
        createdAt: nextEntry.createdAt || Date.now(),
        updatedAt: Date.now(),
      },
    });
  }

  function handleSaveCategory(nextCategory: VaultCategory) {
    return commit({
      type: "upsertCategory",
      category: { ...nextCategory, id: nextCategory.id || createId("category"), updatedAt: Date.now() },
    });
  }

  function handleConfirmDelete(target: NonNullable<DeleteTarget>) {
    if (target.kind === "category") {
      if (commit({ type: "deleteCategory", id: target.id }) && activeCategoryId === target.id) {
        setActiveCategoryId("all");
      }
      return;
    }
    // Let the card collapse first, then remove it optimistically.
    setLeavingIds((current) => ({ ...current, [target.id]: true }));
    window.setTimeout(() => {
      commit({ type: "deleteEntry", id: target.id });
      setLeavingIds((current) => {
        const next = { ...current };
        delete next[target.id];
        return next;
      });
    }, exitDelay(200));
  }

  const isEmptyVault = entries.length === 0;

  return (
    <div className="app">
      <AppHeader />

      <div className="layout">
        <aside className="layout-side">
          <Sidebar
            activeCategoryId={activeCategoryId}
            canEdit={isSignedIn}
            onDeleteCategory={(categoryId, label) =>
              withEditAccess(() => setDeleteTarget({ kind: "category", id: categoryId, label }))
            }
            onEditCategory={(categoryId) =>
              withEditAccess(() => {
                const category = categories.find((item) => item.id === categoryId);
                if (category) setCategoryModal(category);
              })
            }
            onNewCategory={() => withEditAccess(() => setCategoryModal(null))}
            onSelectCategory={setActiveCategoryId}
          />
        </aside>

        <main className="layout-main">
          <div className="page-head">
            <div className="page-title">
              {activeCategory ? (
                <span className="page-title-icon">
                  <CategoryIcon category={activeCategory} size={22} />
                </span>
              ) : null}
              <h1>{activeCategory ? activeCategory.name : "All entries"}</h1>
            </div>
            <p className="page-sub">
              {filteredEntries.length === 0
                ? query
                  ? "No matches"
                  : "Nothing here yet"
                : `${filteredEntries.length} ${filteredEntries.length === 1 ? "entry" : "entries"}`}
            </p>
          </div>

          <div className="toolbar">
            <label className="search">
              <Search aria-hidden size={16} strokeWidth={1.75} />
              <input
                aria-label="Search entries"
                placeholder="Search entries…"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            {isSignedIn ? (
              <button
                className="btn btn-primary add-entry"
                onClick={() => withEditAccess(() => setEntryModal({ mode: "create" }))}
                type="button"
              >
                <Plus aria-hidden size={18} strokeWidth={2} />
                Add entry
              </button>
            ) : null}
          </div>

          {!isSignedIn ? (
            <div className="readonly-note">
              <span className="readonly-icon">
                <Lock aria-hidden size={16} strokeWidth={1.75} />
              </span>
              <p>
                <strong>Read-only.</strong> You’re viewing this device’s saved copy. Sign in with Dropbox to add, edit,
                or delete.
              </p>
              <button className="btn btn-secondary btn-sm" onClick={() => void signIn()} type="button">
                <LogIn aria-hidden size={16} strokeWidth={1.75} />
                Sign in
              </button>
            </div>
          ) : null}

          {filteredEntries.length === 0 ? (
            isEmptyVault && !isSignedIn ? (
              <section className="hero-empty">
                <span className="hero-mark">
                  <Lock aria-hidden size={40} strokeWidth={1.5} />
                </span>
                <h2>Your vault, everywhere.</h2>
                <p>Sign in with Dropbox to load your vault. It stays in your own Dropbox app folder.</p>
                <button
                  className="btn btn-primary btn-lg"
                  onClick={() => void signIn()}
                  type="button"
                >
                  <LogIn aria-hidden size={18} strokeWidth={2} />
                  Sign in with Dropbox
                </button>
              </section>
            ) : (
              <section className="empty">
                <span className="empty-icon">
                  {query ? <SearchX aria-hidden size={26} strokeWidth={1.5} /> : <Inbox aria-hidden size={26} strokeWidth={1.5} />}
                </span>
                <h2>{query ? "No matches" : "Nothing here yet"}</h2>
                <p>{query ? "Try a different search." : isSignedIn ? "Add your first entry to this category." : "Sign in to add entries."}</p>
                {!query && isSignedIn ? (
                  <button
                    className="btn btn-secondary"
                    onClick={() => withEditAccess(() => setEntryModal({ mode: "create" }))}
                    type="button"
                  >
                    <Plus aria-hidden size={16} strokeWidth={2} /> Add entry
                  </button>
                ) : null}
              </section>
            )
          ) : (
            <div className="entry-grid">
              {filteredEntries.map((entry) => (
                <EntryCard
                  canEdit={isSignedIn}
                  category={categoryMap.get(entry.categoryId)}
                  entry={entry}
                  key={entry.id}
                  leaving={Boolean(leavingIds[entry.id])}
                  onDelete={() =>
                    withEditAccess(() => setDeleteTarget({ kind: "entry", id: entry.id, label: entry.label }))
                  }
                  onEdit={() => withEditAccess(() => setEntryModal({ mode: "edit", entry }))}
                  showCategory={activeCategoryId === "all"}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      {isSignedIn ? (
        <button
          aria-label="Add entry"
          className="fab"
          onClick={() => withEditAccess(() => setEntryModal({ mode: "create" }))}
          type="button"
        >
          <Plus aria-hidden size={20} strokeWidth={2} />
          Add entry
        </button>
      ) : null}

      {entryModal ? (
        <EntryModal
          categories={categories}
          defaultCategoryId={activeCategoryId !== "all" ? activeCategoryId : categories[0]?.id}
          initialEntry={entryModal.entry}
          onClose={() => setEntryModal(null)}
          onSave={handleSaveEntry}
        />
      ) : null}

      {categoryModal !== undefined ? (
        <CategoryModal
          initialCategory={categoryModal}
          onClose={() => setCategoryModal(undefined)}
          onSave={handleSaveCategory}
        />
      ) : null}

      {deleteTarget ? (
        <ConfirmDialog
          confirmLabel={deleteTarget.kind === "entry" ? "Delete entry" : "Delete category"}
          description={
            deleteTarget.kind === "entry"
              ? `“${deleteTarget.label}” will be permanently deleted from your vault.`
              : `“${deleteTarget.label}” and every entry in it will be permanently deleted.`
          }
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => handleConfirmDelete(deleteTarget)}
          title={deleteTarget.kind === "entry" ? "Delete this entry?" : "Delete this category?"}
        />
      ) : null}

      <Toasts />
    </div>
  );
}
