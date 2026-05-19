import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { writeCachedVaultDocument } from '../../storage/indexedDbCache';
import { seedDocument } from '../seed';
import type { VaultCategory, VaultDocument, VaultEntry } from '../types';

interface VaultState extends VaultDocument {
  getDocument: () => VaultDocument;
  setDocument: (document: VaultDocument) => void;
  upsertCategory: (category: VaultCategory) => void;
  deleteCategory: (categoryId: string) => void;
  upsertEntry: (entry: VaultEntry) => void;
  deleteEntry: (entryId: string) => void;
  resetToSeed: () => void;
}

export const useVaultStore = create<VaultState>()(
  persist(
    (set, get) => ({
      categories: seedDocument.categories,
      entries: seedDocument.entries,
      getDocument: () => ({
        categories: get().categories,
        entries: get().entries,
      }),
      setDocument: (document) => set(document),
      upsertCategory: (category) =>
        set((state) => ({
          categories: state.categories.some((item) => item.id === category.id)
            ? state.categories.map((item) => (item.id === category.id ? category : item))
            : [...state.categories, category],
        })),
      deleteCategory: (categoryId) =>
        set((state) => ({
          categories: state.categories.filter((item) => item.id !== categoryId),
          entries: state.entries.filter((item) => item.categoryId !== categoryId),
        })),
      upsertEntry: (entry) =>
        set((state) => ({
          entries: state.entries.some((item) => item.id === entry.id)
            ? state.entries.map((item) => (item.id === entry.id ? entry : item))
            : [...state.entries, entry],
        })),
      deleteEntry: (entryId) =>
        set((state) => ({
          entries: state.entries.filter((item) => item.id !== entryId),
        })),
      resetToSeed: () => set(seedDocument),
    }),
    {
      name: 'myvault-react-store',
      storage: createJSONStorage(() => localStorage),
    },
  ),
);

useVaultStore.subscribe((state) => {
  void writeCachedVaultDocument({
    categories: state.categories,
    entries: state.entries,
  });
});
