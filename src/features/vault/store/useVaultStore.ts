import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { writeCachedVaultDocument } from '../../storage/indexedDbCache';
import { seedDocument } from '../seed';
import type { VaultDocument } from '../types';

interface VaultState extends VaultDocument {
  getDocument: () => VaultDocument;
  setDocument: (document: VaultDocument) => void;
  resetToSeed: () => void;
}

// Edits go through useSyncStore.commit(), which writes to Dropbox first and only
// then updates this local cache, so Dropbox stays the single source of truth.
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
