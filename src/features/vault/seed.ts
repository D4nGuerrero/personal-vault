import type { VaultDocument } from './types';

export const seedDocument: VaultDocument = {
  categories: [
    {
      id: 'cat_plates',
      name: 'License Plates',
      visual: { type: 'icon', value: '🚗' },
      isPlate: true,
    },
    {
      id: 'cat_accounts',
      name: 'Account Info',
      visual: { type: 'icon', value: '📋' },
    },
  ],
  entries: [],
};
