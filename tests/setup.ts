import { IDBFactory } from 'fake-indexeddb';
import { beforeEach } from 'vitest';

beforeEach(() => {
  const factory = new IDBFactory();
  (globalThis as unknown as { indexedDB: IDBFactory }).indexedDB = factory;
  (window as unknown as { indexedDB: IDBFactory }).indexedDB = factory;
});
