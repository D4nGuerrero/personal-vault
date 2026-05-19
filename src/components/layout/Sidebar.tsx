import { useEffect, useRef, useState } from "react";
import { useDriveSyncStore } from "../../features/drive/store/useDriveSyncStore";
import { useVaultStore } from "../../features/vault/store/useVaultStore";
import { getCategoryVisualNode } from "../../features/vault/utils";

interface SidebarProps {
  activeCategoryId?: string;
  onSelectCategory?: (categoryId: string) => void;
  onNewCategory?: () => void;
  onEditCategory?: (categoryId: string) => void;
  onDeleteCategory?: (categoryId: string, label: string) => void;
  cacheModeLabel?: string | null;
  showCategories?: boolean;
}

export function Sidebar({
  activeCategoryId = "all",
  onSelectCategory,
  onNewCategory,
  onEditCategory,
  onDeleteCategory,
  cacheModeLabel,
  showCategories = false,
}: SidebarProps) {
  const categories = useVaultStore((state) => state.categories);
  const entries = useVaultStore((state) => state.entries);
  const isConfigured = useDriveSyncStore((state) => state.isConfigured);
  const isSignedIn = useDriveSyncStore((state) => state.isSignedIn);
  const isBusy = useDriveSyncStore((state) => state.isBusy);
  const status = useDriveSyncStore((state) => state.status);
  const error = useDriveSyncStore((state) => state.error);
  const fileName = useDriveSyncStore((state) => state.fileName);
  const userProfile = useDriveSyncStore((state) => state.userProfile);
  const signIn = useDriveSyncStore((state) => state.signIn);
  const signOut = useDriveSyncStore((state) => state.signOut);
  const [openCategoryMenuId, setOpenCategoryMenuId] = useState<string | null>(
    null,
  );
  const sidebarRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!openCategoryMenuId) return;

    function handlePointerDown(event: MouseEvent) {
      if (!sidebarRef.current?.contains(event.target as Node)) {
        setOpenCategoryMenuId(null);
        return;
      }

      const target = event.target as HTMLElement;
      if (!target.closest(".category-menu-wrap")) {
        setOpenCategoryMenuId(null);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [openCategoryMenuId]);

  return (
    <aside className="vault-sidebar" ref={sidebarRef}>
      <div className="brand-block">
        <h2>MyVault</h2>
        <span>Personal Info Store</span>
      </div>

      {showCategories ? (
        <>
          <div className="sidebar-heading">Categories</div>
          <div className="category-list">
            <button
              className={
                activeCategoryId === "all"
                  ? "category-item active"
                  : "category-item"
              }
              onClick={() => onSelectCategory?.("all")}
              type="button"
            >
              <span className="category-visual">📂</span>
              <span className="category-name">All Entries</span>
              <span className="category-count">{entries.length}</span>
              <span aria-hidden="true" className="category-menu-slot" />
            </button>

            {categories.map((category) => {
              const count = entries.filter(
                (entry) => entry.categoryId === category.id,
              ).length;
              const visual = getCategoryVisualNode(category);

              return (
                <div
                  className={
                    activeCategoryId === category.id
                      ? "category-item active"
                      : "category-item"
                  }
                  key={category.id}
                  onClick={() => onSelectCategory?.(category.id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ")
                      onSelectCategory?.(category.id);
                  }}
                  role="button"
                  tabIndex={0}
                >
                  <span className="category-visual">
                    {visual.type === "image" ? (
                      <img alt={category.name} src={visual.src} />
                    ) : (
                      visual.text
                    )}
                  </span>
                  <span className="category-name">{category.name}</span>
                  <span className="category-count">{count}</span>
                  <div className="category-menu-wrap">
                    <button
                      aria-expanded={openCategoryMenuId === category.id}
                      className="category-action"
                      onClick={(event) => {
                        event.stopPropagation();
                        setOpenCategoryMenuId((current) =>
                          current === category.id ? null : category.id,
                        );
                      }}
                      type="button"
                    >
                      ⋮
                    </button>

                    {openCategoryMenuId === category.id ? (
                      <div
                        className="category-menu"
                        onClick={(event) => event.stopPropagation()}
                      >
                        <button
                          className="category-menu-item"
                          onClick={() => {
                            setOpenCategoryMenuId(null);
                            onEditCategory?.(category.id);
                          }}
                          type="button"
                        >
                          Edit
                        </button>
                        <button
                          className="category-menu-item danger"
                          onClick={() => {
                            setOpenCategoryMenuId(null);
                            onDeleteCategory?.(category.id, category.name);
                          }}
                          type="button"
                        >
                          Delete
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="sidebar-actions">
            <button
              className="sidebar-add-button"
              onClick={onNewCategory}
              type="button"
            >
              New Category
            </button>
          </div>
        </>
      ) : null}

      <div className="sidebar-drive">
        <div className="sidebar-drive-header">
          <strong>
            {isSignedIn
              ? "Google Drive connected"
              : "Local cache mode"}
          </strong>
          <span>{isSignedIn ? (fileName ? `File: ${fileName}` : status) : (cacheModeLabel ?? status)}</span>
        </div>

        {error ? <p className="sidebar-drive-error">{error}</p> : null}

        <div className="sidebar-drive-actions">
          {!isSignedIn ? (
            <button
              className="primary-button"
              disabled={!isConfigured || isBusy}
              onClick={() => void signIn()}
              type="button"
            >
              {isBusy ? "Connecting..." : "Sign In to Google"}
            </button>
          ) : (
            <>
              <div className="sidebar-user-card">
                {userProfile?.picture ? (
                  <img
                    alt={userProfile.name}
                    className="sidebar-user-avatar"
                    src={userProfile.picture}
                  />
                ) : (
                  <div className="sidebar-user-avatar sidebar-user-avatar-fallback">
                    {userProfile?.name?.slice(0, 1).toUpperCase() ?? "G"}
                  </div>
                )}
                <div className="sidebar-user-meta">
                  <strong>{userProfile?.name ?? "Google account"}</strong>
                  <span>{userProfile?.email ?? "Signed in"}</span>
                </div>
              </div>
              <button
                className="ghost-button"
                disabled={isBusy}
                onClick={signOut}
                type="button"
              >
                Sign Out
              </button>
            </>
          )}
        </div>

        {!isConfigured ? (
          <p className="sidebar-drive-help">
            Add <code>VITE_GOOGLE_CLIENT_ID</code> and{" "}
            <code>VITE_GOOGLE_API_KEY</code> to enable sync.
          </p>
        ) : null}
      </div>
    </aside>
  );
}
