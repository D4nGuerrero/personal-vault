import type { VaultDocument } from '../vault/types';

const DB_NAME = 'myvault-cache';
const DB_VERSION = 1;
const STORE_NAME = 'documents';
const PRIMARY_KEY = 'vault-document';

interface CachedVaultRecord {
  id: string;
  document: VaultDocument;
  updatedAt: string;
}

export function getLocalCachePlan() {
  return 'Bootstrap from IndexedDB immediately, then reconcile once the Dropbox file is fetched.';
}

function openCacheDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB cache.'));
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  const database = await openCacheDatabase();

  return await new Promise<T | undefined>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, mode);
    const store = transaction.objectStore(STORE_NAME);
    const request = operation(store);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
    transaction.oncomplete = () => database.close();
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed.'));
  });
}

export async function readCachedVaultDocument(): Promise<VaultDocument | null> {
  const record = await withStore<CachedVaultRecord | undefined>('readonly', (store) =>
    store.get(PRIMARY_KEY),
  );

  return record?.document ?? null;
}

export async function writeCachedVaultDocument(document: VaultDocument): Promise<void> {
  const record: CachedVaultRecord = {
    id: PRIMARY_KEY,
    document,
    updatedAt: new Date().toISOString(),
  };

  await withStore<IDBValidKey>('readwrite', (store) => store.put(record));
}
