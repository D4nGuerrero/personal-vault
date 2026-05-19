import type { VaultCategory, VaultEntry } from './types';

export const DEFAULT_PLATE_IMAGE = 'plate0.png';

export function createId(prefix: string) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function isPlateCategory(category?: VaultCategory) {
  if (!category) return false;
  return Boolean(category.isPlate || /plate|license/i.test(category.name));
}

export function getCategoryVisualLabel(category: VaultCategory) {
  return category.visual.type === 'icon' ? category.visual.value : '🖼️';
}

export function getCategoryVisualNode(category: VaultCategory) {
  if (category.visual.type === 'image') {
    return { type: 'image' as const, src: category.visual.value };
  }
  return { type: 'icon' as const, text: category.visual.value };
}

export function sanitizePlate(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
}

export function splitPlate(value: string) {
  const normalized = sanitizePlate(value);
  return {
    left: normalized ? normalized.slice(0, 3) : 'ABC',
    right: normalized ? normalized.slice(3, 7) : '1234',
  };
}

export function categoryNameMap(categories: VaultCategory[]) {
  return new Map(categories.map((category) => [category.id, category]));
}

export function matchesEntryQuery(entry: VaultEntry, query: string) {
  const haystack = [
    entry.label,
    entry.notes,
    entry.plateNumber,
    ...entry.fields.flatMap((field) => [field.key, field.value]),
  ]
    .join(' ')
    .toLowerCase();

  return haystack.includes(query.toLowerCase());
}
