import { useMemo, useState } from "react";
import { Sidebar } from "../../../components/layout/Sidebar";
import { useDriveSyncStore } from "../../drive/store/useDriveSyncStore";
import { CategoryModal } from "../../categories/components/CategoryModal";
import { EntryModal } from "../../entries/components/EntryModal";
import { useVaultStore } from "../store/useVaultStore";
import type { VaultCategory, VaultEntry } from "../types";
import {
  categoryNameMap,
  createId,
  getCategoryVisualLabel,
  isPlateCategory,
  matchesEntryQuery,
} from "../utils";
import { PlatePreview } from "./PlatePreview";
import { ConfirmDialog } from "./ConfirmDialog";

type DeleteTarget =
  | { kind: "entry"; id: string; label: string }
  | { kind: "category"; id: string; label: string }
  | null;

export function VaultWorkspace() {
  const categories = useVaultStore((state) => state.categories);
  const entries = useVaultStore((state) => state.entries);
  const upsertCategory = useVaultStore((state) => state.upsertCategory);
  const deleteCategory = useVaultStore((state) => state.deleteCategory);
  const upsertEntry = useVaultStore((state) => state.upsertEntry);
  const deleteEntry = useVaultStore((state) => state.deleteEntry);
  const isDriveSignedIn = useDriveSyncStore((state) => state.isSignedIn);
  const driveStatus = useDriveSyncStore((state) => state.status);
  const pushToDrive = useDriveSyncStore((state) => state.pushToDrive);
  const signIn = useDriveSyncStore((state) => state.signIn);

  const [activeCategoryId, setActiveCategoryId] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [entryModal, setEntryModal] = useState<{
    mode: "create" | "edit";
    entry?: VaultEntry;
  } | null>(null);
  const [categoryModal, setCategoryModal] = useState<
    VaultCategory | null | undefined
  >(undefined);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);

  const categoryMap = useMemo(() => categoryNameMap(categories), [categories]);
  const filteredEntries = useMemo(() => {
    const byCategory =
      activeCategoryId === "all"
        ? entries
        : entries.filter((entry) => entry.categoryId === activeCategoryId);

    return query.trim()
      ? byCategory.filter((entry) => matchesEntryQuery(entry, query.trim()))
      : byCategory;
  }, [activeCategoryId, entries, query]);

  const activeCategory =
    activeCategoryId === "all" ? undefined : categoryMap.get(activeCategoryId);

  async function ensureDriveWriteAccess() {
    if (useDriveSyncStore.getState().isSignedIn) return true;
    await signIn();
    return useDriveSyncStore.getState().isSignedIn;
  }

  async function syncToDriveAfterMutation() {
    if (!isDriveSignedIn) return;
    await pushToDrive();
  }

  async function handleSaveEntry(nextEntry: VaultEntry) {
    const canWrite = await ensureDriveWriteAccess();
    if (!canWrite) return;

    upsertEntry({
      ...nextEntry,
      id: nextEntry.id || createId("entry"),
    });
    setEntryModal(null);
    await syncToDriveAfterMutation();
  }

  async function handleSaveCategory(nextCategory: VaultCategory) {
    const canWrite = await ensureDriveWriteAccess();
    if (!canWrite) return;

    upsertCategory({
      ...nextCategory,
      id: nextCategory.id || createId("category"),
    });
    setCategoryModal(undefined);
    await syncToDriveAfterMutation();
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    const canWrite = await ensureDriveWriteAccess();
    if (!canWrite) return;

    if (deleteTarget.kind === "entry") {
      deleteEntry(deleteTarget.id);
    } else {
      if (activeCategoryId === deleteTarget.id) setActiveCategoryId("all");
      deleteCategory(deleteTarget.id);
    }
    setDeleteTarget(null);
    await syncToDriveAfterMutation();
  }

  return (
    <div className="vault-layout">
      <Sidebar
        activeCategoryId={activeCategoryId}
        cacheModeLabel="Viewing cached local data. Sign in when you want to add, edit, delete, or sync."
        onDeleteCategory={async (categoryId, label) => {
          const canWrite = await ensureDriveWriteAccess();
          if (!canWrite) return;
          setDeleteTarget({ kind: "category", id: categoryId, label });
        }}
        onEditCategory={async (categoryId) => {
          const canWrite = await ensureDriveWriteAccess();
          if (!canWrite) return;
          const category = categories.find((item) => item.id === categoryId);
          if (category) setCategoryModal(category);
        }}
        onNewCategory={async () => {
          const canWrite = await ensureDriveWriteAccess();
          if (!canWrite) return;
          setCategoryModal(null);
        }}
        onSelectCategory={setActiveCategoryId}
        showCategories
      />

      <section className="vault-main">
        <>
          <div className="vault-topbar">
            <div>
              <h1>
                {activeCategory
                  ? `${getCategoryVisualLabel(activeCategory)} ${activeCategory.name}`
                  : "All Entries"}
              </h1>
              <p>
                {filteredEntries.length === 0
                  ? "No results"
                  : `${filteredEntries.length} item${filteredEntries.length === 1 ? "" : "s"}`}
              </p>
            </div>

            <div className="toolbar-row">
              <label className="search-shell">
                <span>🔍</span>
                <input
                  placeholder="Search…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              <button
                className="primary-button"
                onClick={async () => {
                  const canWrite = await ensureDriveWriteAccess();
                  if (!canWrite) return;
                  setEntryModal({ mode: "create" });
                }}
                type="button"
              >
                + Add Entry
              </button>
            </div>
          </div>

          <div className="entries-grid">
            {filteredEntries.length === 0 ? (
              <div className="empty-card">
                <div className="empty-big">{query ? "🔍" : "📭"}</div>
                <h3>{query ? "No results found" : "Nothing here yet"}</h3>
                <p>
                  {query
                    ? "Try a different search term."
                    : "Create an entry to get started."}
                </p>
              </div>
            ) : (
              filteredEntries.map((entry) => {
                const category = categoryMap.get(entry.categoryId);
                const showPlate =
                  isPlateCategory(category) &&
                  entry.showPlate &&
                  entry.plateNumber;

                return (
                  <article className="entry-card" key={entry.id}>
                    <div className="entry-card-header">
                      <h3>{entry.label}</h3>
                      <div className="entry-actions">
                        <button
                          onClick={async () => {
                            const canWrite = await ensureDriveWriteAccess();
                            if (!canWrite) return;
                            setEntryModal({ mode: "edit", entry });
                          }}
                          type="button"
                        >
                          ✏️
                        </button>
                        <button
                          onClick={async () => {
                            const canWrite = await ensureDriveWriteAccess();
                            if (!canWrite) return;
                            setDeleteTarget({
                              kind: "entry",
                              id: entry.id,
                              label: entry.label,
                            });
                          }}
                          type="button"
                        >
                          🗑️
                        </button>
                      </div>
                    </div>

                    <div className="entry-card-body">
                      {activeCategoryId === "all" && category && (
                        <div className="category-pill">
                          {category.visual.type === "icon"
                            ? `${category.visual.value} `
                            : ""}
                          {category.name}
                        </div>
                      )}

                      {showPlate && (
                        <PlatePreview
                          className="card-plate"
                          plateImage={entry.plateImage}
                          plateNumber={entry.plateNumber}
                        />
                      )}

                      {entry.fields.map((field, index) => (
                        <div
                          className="entry-field"
                          key={`${field.key}-${index}`}
                        >
                          <span>{field.key || "Field"}</span>
                          <strong>{field.value}</strong>
                        </div>
                      ))}

                      {entry.notes && (
                        <div className="entry-field">
                          <span>Notes</span>
                          <strong>{entry.notes}</strong>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </>
      </section>

      {entryModal && (
        <EntryModal
          categories={categories}
          defaultCategoryId={
            activeCategoryId !== "all" ? activeCategoryId : categories[0]?.id
          }
          initialEntry={entryModal.entry}
          onClose={() => setEntryModal(null)}
          onSave={(entry) => {
            void handleSaveEntry(entry);
          }}
        />
      )}

      {categoryModal !== undefined && (
        <CategoryModal
          initialCategory={categoryModal}
          onClose={() => setCategoryModal(undefined)}
          onSave={(category) => {
            void handleSaveCategory(category);
          }}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          confirmLabel={
            deleteTarget.kind === "entry" ? "Delete Entry" : "Delete Category"
          }
          description={`"${deleteTarget.label}" will be permanently deleted.`}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => {
            void handleConfirmDelete();
          }}
          title={
            deleteTarget.kind === "entry" ? "Delete Entry?" : "Delete Category?"
          }
        />
      )}
    </div>
  );
}
