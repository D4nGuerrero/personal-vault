import { seedDocument } from '../vault/seed';
import type { VaultCategory, VaultDocument, VaultEntry } from '../vault/types';

/**
 * A single user edit. Edits are kept as operations (not whole documents) so that
 * when Dropbox reports a conflict we can pull the newer file and re-apply just
 * this edit on top of it, instead of overwriting the other device's changes.
 */
export type VaultOp =
  | { type: 'upsertEntry'; entry: VaultEntry }
  | { type: 'deleteEntry'; id: string }
  | { type: 'upsertCategory'; category: VaultCategory }
  | { type: 'deleteCategory'; id: string };

function upsertById<T extends { id: string; updatedAt?: number }>(items: T[], next: T): T[] {
  const existing = items.find((item) => item.id === next.id);
  if (!existing) return [...items, next];
  // Per-item merge: if the copy already in the document was edited later than
  // this edit (another device saved a newer version of the same item), keep it.
  if ((existing.updatedAt ?? 0) > (next.updatedAt ?? 0)) return items;
  return items.map((item) => (item.id === next.id ? next : item));
}

export function applyOp(document: VaultDocument, op: VaultOp): VaultDocument {
  switch (op.type) {
    case 'upsertEntry':
      return { ...document, entries: upsertById(document.entries, op.entry) };
    case 'deleteEntry':
      return { ...document, entries: document.entries.filter((entry) => entry.id !== op.id) };
    case 'upsertCategory':
      return { ...document, categories: upsertById(document.categories, op.category) };
    case 'deleteCategory':
      return {
        categories: document.categories.filter((category) => category.id !== op.id),
        entries: document.entries.filter((entry) => entry.categoryId !== op.id),
      };
  }
}

function normalize(document: VaultDocument) {
  const byId = <T extends { id: string }>(items: T[]) => [...items].sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify({ categories: byId(document.categories ?? []), entries: byId(document.entries ?? []) });
}

export function documentsEqual(a: VaultDocument, b: VaultDocument) {
  return normalize(a) === normalize(b);
}

/** True when the local vault is still just the built-in starter categories. */
export function isSeedDocument(document: VaultDocument) {
  return documentsEqual(document, seedDocument);
}

export function isVaultDocument(value: unknown): value is VaultDocument {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<VaultDocument>;
  return Array.isArray(candidate.categories) && Array.isArray(candidate.entries);
}
