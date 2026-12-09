export type CategoryVisual =
  | { type: 'icon'; value: string }
  | { type: 'image'; value: string };

export interface VaultCategory {
  id: string;
  name: string;
  visual: CategoryVisual;
  isPlate?: boolean;
  /** Epoch ms of the last edit. Used to merge per item when two devices save at once. */
  updatedAt?: number;
}

export interface VaultField {
  key: string;
  value: string;
}

export interface VaultEntry {
  id: string;
  categoryId: string;
  label: string;
  notes: string;
  fields: VaultField[];
  plateNumber?: string;
  plateImage?: 'plate0.png' | 'plate1.png';
  showPlate?: boolean;
  createdAt: number;
  /** Epoch ms of the last edit. Used to merge per item when two devices save at once. */
  updatedAt?: number;
}

export interface VaultDocument {
  categories: VaultCategory[];
  entries: VaultEntry[];
}
