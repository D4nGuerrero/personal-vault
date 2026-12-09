import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDropbox } from './fakeDropbox';
import { applyOp } from '../src/features/sync/vaultOps';
import type { VaultDocument, VaultEntry } from '../src/features/vault/types';

type SyncModule = typeof import('../src/features/sync/useSyncStore');

let fake: FakeDropbox;
let current: SyncModule | null = null;

function entry(id: string, label: string, updatedAt = 1): VaultEntry {
  return { id, categoryId: 'cat_accounts', label, notes: '', fields: [], createdAt: 1, updatedAt };
}

const seedCategories = [
  { id: 'cat_plates', name: 'License Plates', visual: { type: 'icon' as const, value: '🚗' }, isPlate: true },
  { id: 'cat_accounts', name: 'Account Info', visual: { type: 'icon' as const, value: '📋' } },
];

function doc(...entries: VaultEntry[]): VaultDocument {
  return { categories: seedCategories, entries };
}

async function load() {
  current?.__resetSyncModuleForTests();
  vi.resetModules();
  const sync = await import('../src/features/sync/useSyncStore');
  const vault = await import('../src/features/vault/store/useVaultStore');
  const auth = await import('../src/features/sync/dropboxAuth');
  current = sync;
  return { sync, vault, auth, store: sync.useSyncStore };
}

function signedInDevice(accessToken = 'access-0', expiresAt = Date.now() + 3_600_000) {
  localStorage.setItem(
    'myvault-dropbox-auth',
    JSON.stringify({ refreshToken: 'refresh-1', accessToken, expiresAt, accountId: 'dbid:danny' }),
  );
  fake.validTokens.add(accessToken);
}

function syncedAt(rev: string) {
  localStorage.setItem('myvault-dropbox-sync', JSON.stringify({ rev, lastSyncedAt: null, accountId: 'dbid:danny' }));
}

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/personal-vault/');
  fake = new FakeDropbox();
  vi.stubGlobal('fetch', vi.fn(fake.fetch));
});

afterEach(() => {
  current?.__resetSyncModuleForTests();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('page load', () => {
  it('never starts a sign-in or calls Dropbox when signed out, and clears old Drive keys', async () => {
    localStorage.setItem('myvault-drive-session', 'connected');
    localStorage.setItem('myvault-drive-session-token', '{"accessToken":"x","expiresAt":0}');
    const { store, auth } = await load();
    const navigate = vi.spyOn(auth.browserNavigation, 'assign').mockImplementation(() => undefined);

    await store.getState().start();

    expect(navigate).not.toHaveBeenCalled();
    expect(fake.calls).toHaveLength(0);
    expect(store.getState().phase).toBe('signed-out');
    expect(store.getState().isSignedIn).toBe(false);
    expect(localStorage.getItem('myvault-drive-session')).toBeNull();
    expect(localStorage.getItem('myvault-drive-session-token')).toBeNull();
  });
});

describe('sign-in redirect (PKCE, offline access)', () => {
  it('redirects the whole page to Dropbox with a PKCE challenge and offline token access', async () => {
    const { store, auth } = await load();
    const navigate = vi.spyOn(auth.browserNavigation, 'assign').mockImplementation(() => undefined);

    await store.getState().signIn();

    expect(navigate).toHaveBeenCalledTimes(1);
    const url = new URL(navigate.mock.calls[0][0]);
    expect(url.origin + url.pathname).toBe('https://www.dropbox.com/oauth2/authorize');
    expect(url.searchParams.get('client_id')).toBe('test-app-key');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('token_access_type')).toBe('offline');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:5173/personal-vault/');
    expect(url.searchParams.has('client_secret')).toBe(false);

    const pending = JSON.parse(localStorage.getItem('myvault-dropbox-pkce') ?? '{}');
    expect(url.searchParams.get('state')).toBe(pending.state);
    expect(await auth.createCodeChallenge(pending.verifier)).toBe(url.searchParams.get('code_challenge'));
  });

  it('finishes sign-in on return, stores the refresh token, cleans the URL, and uploads the local vault to an empty Dropbox', async () => {
    let { store, auth, vault } = await load();
    vault.useVaultStore.getState().setDocument(doc(entry('e1', 'From Google Drive')));
    const navigate = vi.spyOn(auth.browserNavigation, 'assign').mockImplementation(() => undefined);
    await store.getState().signIn();
    const state = new URL(navigate.mock.calls[0][0]).searchParams.get('state');

    // Dropbox sends the browser back to the app (a fresh page load).
    window.history.replaceState(null, '', `/personal-vault/?code=good-code&state=${state}`);
    ({ store, auth, vault } = await load());
    await store.getState().start();

    const tokenCall = fake.calls.find((call) => call.url.endsWith('/oauth2/token'));
    const tokenBody = new URLSearchParams(tokenCall?.body);
    expect(tokenBody.get('grant_type')).toBe('authorization_code');
    expect(tokenBody.get('code_verifier')).toBeTruthy();
    expect(tokenBody.has('client_secret')).toBe(false);
    expect(auth.readStoredAuth()?.refreshToken).toBe('refresh-1');
    expect(window.location.search).toBe('');

    const upload = fake.calls.find((call) => call.url.endsWith('/files/upload'));
    expect(upload?.arg?.mode).toEqual({ '.tag': 'add' });
    expect(fake.document?.entries.map((e) => e.label)).toEqual(['From Google Drive']);
    expect(store.getState().isSignedIn).toBe(true);
    expect(store.getState().phase).toBe('synced');
  });

  it('rejects a callback whose state does not match', async () => {
    window.history.replaceState(null, '', '/personal-vault/?code=good-code&state=forged');
    const { store, auth } = await load();
    await store.getState().start();
    expect(auth.readStoredAuth()).toBeNull();
    expect(store.getState().error).toMatch(/could not be verified/);
    expect(fake.count('/oauth2/token')).toBe(0);
  });
});

describe('migration on first connect', () => {
  it('keeps the Dropbox version and backs up a different local copy instead of overwriting', async () => {
    fake.setFile(doc(entry('r1', 'Already in Dropbox')));
    signedInDevice();
    const { store, vault } = await load();
    vault.useVaultStore.getState().setDocument(doc(entry('l1', 'Only on this phone')));

    await store.getState().start();

    expect(vault.useVaultStore.getState().entries.map((e) => e.label)).toEqual(['Already in Dropbox']);
    const backupPaths = Object.keys(fake.backups);
    expect(backupPaths).toHaveLength(1);
    expect(backupPaths[0]).toMatch(/^\/backups\/local-before-dropbox-.*\.json$/);
    expect(JSON.parse(fake.backups[backupPaths[0]]).entries[0].label).toBe('Only on this phone');
    expect(JSON.parse(localStorage.getItem('myvault-local-backup') ?? '{}').document.entries[0].label).toBe('Only on this phone');
    expect(fake.document?.entries.map((e) => e.label)).toEqual(['Already in Dropbox']);
    expect(store.getState().phase).toBe('pulled');
  });
});

describe('token refresh', () => {
  it('silently refreshes an expired access token before calling Dropbox', async () => {
    fake.setFile(doc());
    syncedAt('rev1');
    signedInDevice('access-old', Date.now() - 1000);
    fake.validTokens.delete('access-old');
    const { store, auth } = await load();

    await store.getState().start();

    const first = fake.calls[0];
    expect(first.url).toBe('https://api.dropboxapi.com/oauth2/token');
    expect(new URLSearchParams(first.body).get('grant_type')).toBe('refresh_token');
    expect(auth.readStoredAuth()?.accessToken).toBe('access-1');
    expect(store.getState().phase).toBe('synced');
  });

  it('refreshes and retries once when Dropbox answers 401', async () => {
    fake.setFile(doc());
    syncedAt('rev1');
    signedInDevice('access-revoked-early');
    fake.validTokens.delete('access-revoked-early');
    const { store } = await load();

    await store.getState().start();

    // On open the app downloads the file; the first try gets a 401, then refresh + retry.
    expect(fake.count('/files/download')).toBe(2);
    expect(fake.count('/oauth2/token')).toBe(1);
    expect(store.getState().phase).toBe('synced');
  });

  it('drops to read-only when the refresh token was revoked', async () => {
    fake.setFile(doc());
    syncedAt('rev1');
    signedInDevice('access-old', Date.now() - 1000);
    fake.refreshTokens.clear();
    const { store, auth } = await load();

    await store.getState().start();

    expect(auth.readStoredAuth()).toBeNull();
    expect(store.getState().isSignedIn).toBe(false);
    expect(store.getState().phase).toBe('signed-out');
  });
});

describe('version-based sync', () => {
  it('pulls a newer version when the app comes back into view', async () => {
    fake.setFile(doc(entry('e1', 'Old')));
    syncedAt('rev1');
    signedInDevice();
    const { store, vault } = await load();
    vault.useVaultStore.getState().setDocument(doc(entry('e1', 'Old')));
    await store.getState().start();
    expect(store.getState().phase).toBe('synced');
    expect(fake.count('/files/download')).toBe(1); // the open-time load
    expect(fake.count('/files/get_metadata')).toBe(0);

    // The PC saves a change while the phone app is in the background.
    fake.setFile(doc(entry('e1', 'Edited on PC')));
    document.dispatchEvent(new Event('visibilitychange'));

    await vi.waitFor(() => expect(store.getState().phase).toBe('pulled'));
    // On focus it checks the rev first (cheap) and only then downloads.
    expect(fake.count('/files/get_metadata')).toBe(1);
    expect(fake.count('/files/download')).toBe(2);
    expect(vault.useVaultStore.getState().entries[0].label).toBe('Edited on PC');
    expect(JSON.parse(localStorage.getItem('myvault-dropbox-sync') ?? '{}').rev).toBe('rev2');
  });

  it('writes with mode update + last-known rev', async () => {
    fake.setFile(doc());
    syncedAt('rev1');
    signedInDevice();
    const { store } = await load();
    await store.getState().start();

    const ok = store.getState().commit({ type: 'upsertEntry', entry: entry('n1', 'New') });
    await store.getState().whenIdle();

    expect(ok).toBe(true);
    const upload = fake.calls.find((call) => call.url.endsWith('/files/upload'));
    expect(upload?.arg).toMatchObject({ mode: { '.tag': 'update', update: 'rev1' }, autorename: false, strict_conflict: true });
    expect(store.getState().phase).toBe('synced');
  });

  it('on a conflict pulls, re-applies the edit on top, and retries once', async () => {
    fake.setFile(doc(entry('e1', 'Shared')));
    syncedAt('rev1');
    signedInDevice();
    const { store, vault } = await load();
    vault.useVaultStore.getState().setDocument(doc(entry('e1', 'Shared')));
    await store.getState().start();

    // The PC adds an entry just before the phone's save reaches Dropbox.
    fake.injectConflicts.push(doc(entry('e1', 'Shared'), entry('pc', 'Added on PC')));
    const ok = store.getState().commit({ type: 'upsertEntry', entry: entry('phone', 'Added on phone', Date.now()) });
    await store.getState().whenIdle();

    expect(ok).toBe(true);
    expect(fake.count('/files/upload')).toBe(2);
    const labels = fake.document?.entries.map((e) => e.label).sort();
    expect(labels).toEqual(['Added on PC', 'Added on phone', 'Shared']);
    expect(vault.useVaultStore.getState().entries.map((e) => e.label).sort()).toEqual(labels);
    expect(store.getState().phase).toBe('pulled');
    expect(store.getState().pendingIds).toEqual({});
  });

  it('rolls back and offers Retry when the conflict cannot be resolved, keeping the other device’s data', async () => {
    fake.setFile(doc());
    syncedAt('rev1');
    signedInDevice();
    const { store, vault } = await load();
    await store.getState().start();

    fake.injectConflicts.push(doc(entry('pc1', 'PC 1')), doc(entry('pc1', 'PC 1'), entry('pc2', 'PC 2')));
    store.getState().commit({ type: 'upsertEntry', entry: entry('phone', 'Phone') });
    await store.getState().whenIdle();

    expect(fake.count('/files/upload')).toBe(2);
    expect(fake.document?.entries.map((e) => e.label)).toEqual(['PC 1', 'PC 2']);
    // The optimistic "Phone" entry was rolled back; the pulled PC data is shown.
    expect(vault.useVaultStore.getState().entries.map((e) => e.label)).toEqual(['PC 1']);
    const toast = store.getState().toasts.at(-1);
    expect(toast?.tone).toBe('error');
    expect(toast?.actionLabel).toBe('Retry');

    // Retry re-applies the same edit on top of the latest Dropbox version.
    toast?.action?.();
    await store.getState().whenIdle();
    expect(fake.document?.entries.map((e) => e.label).sort()).toEqual(['PC 1', 'PC 2', 'Phone']);
  });
});

describe('optimistic updates', () => {
  it('shows the edit immediately with a pending marker, then confirms it', async () => {
    fake.setFile(doc(entry('e1', 'Keep')));
    syncedAt('rev1');
    signedInDevice();
    const { store, vault } = await load();
    await store.getState().start();

    store.getState().commit({ type: 'upsertEntry', entry: entry('n1', 'Instant') });

    // Before Dropbox answers: already in the list and marked pending.
    expect(vault.useVaultStore.getState().entries.map((e) => e.label)).toEqual(['Keep', 'Instant']);
    expect(store.getState().pendingIds).toEqual({ n1: 1 });

    await store.getState().whenIdle();
    expect(store.getState().pendingIds).toEqual({});
    expect(fake.document?.entries.map((e) => e.label)).toEqual(['Keep', 'Instant']);
  });

  it('removes a deleted item immediately and restores it if the save fails', async () => {
    fake.setFile(doc(entry('e1', 'Survivor'), entry('e2', 'Doomed')));
    syncedAt('rev1');
    signedInDevice();
    const { store, vault } = await load();
    await store.getState().start();

    const realFetch = fake.fetch;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/files/upload')) throw new TypeError('Failed to fetch');
      return realFetch(input, init);
    }));

    store.getState().commit({ type: 'deleteEntry', id: 'e2' });
    expect(vault.useVaultStore.getState().entries.map((e) => e.label)).toEqual(['Survivor']);

    await store.getState().whenIdle();
    expect(vault.useVaultStore.getState().entries.map((e) => e.label)).toEqual(['Survivor', 'Doomed']);
    expect(store.getState().phase).toBe('offline');
    expect(store.getState().toasts.at(-1)?.actionLabel).toBe('Retry');
    expect(store.getState().pendingIds).toEqual({});
  });

  it('keeps later optimistic edits when an earlier one fails', async () => {
    fake.setFile(doc());
    syncedAt('rev1');
    signedInDevice();
    const { store, vault } = await load();
    await store.getState().start();

    let uploads = 0;
    const realFetch = fake.fetch;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith('/files/upload') && ++uploads === 1) {
        return new Response(JSON.stringify({ error_summary: 'too_many_write_operations/' }), { status: 429 });
      }
      return realFetch(input, init);
    }));

    store.getState().commit({ type: 'upsertEntry', entry: entry('a', 'First (fails)') });
    store.getState().commit({ type: 'upsertEntry', entry: entry('b', 'Second (saves)') });
    expect(vault.useVaultStore.getState().entries.map((e) => e.label)).toEqual(['First (fails)', 'Second (saves)']);

    await store.getState().whenIdle();
    expect(vault.useVaultStore.getState().entries.map((e) => e.label)).toEqual(['Second (saves)']);
    expect(fake.document?.entries.map((e) => e.label)).toEqual(['Second (saves)']);
  });

  it('blocks edits while offline: nothing changes and a toast explains why', async () => {
    fake.setFile(doc());
    syncedAt('rev1');
    signedInDevice();
    const { store, vault } = await load();
    await store.getState().start();

    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }));
    await store.getState().checkForUpdates('focus');
    expect(store.getState().phase).toBe('offline');

    const ok = store.getState().commit({ type: 'upsertEntry', entry: entry('n1', 'New') });
    expect(ok).toBe(false);
    expect(vault.useVaultStore.getState().entries).toHaveLength(0);
    expect(store.getState().ensureCanEdit()).toBe(false);
    expect(store.getState().toasts.at(-1)?.message).toMatch(/offline/i);
  });

  it('blocks edits while signed out', async () => {
    const { store, vault, auth } = await load();
    vi.spyOn(auth.browserNavigation, 'assign').mockImplementation(() => undefined);
    await store.getState().start();

    expect(store.getState().commit({ type: 'upsertEntry', entry: entry('n1', 'New') })).toBe(false);
    expect(vault.useVaultStore.getState().entries).toHaveLength(0);
    expect(fake.count('/files/upload')).toBe(0);
  });

  it('drops an unsaved optimistic edit left over from a closed tab on the next open', async () => {
    fake.setFile(doc(entry('e1', 'In Dropbox')));
    syncedAt('rev1');
    signedInDevice();
    const { store, vault } = await load();
    // Local cache still holds an edit that never reached Dropbox.
    vault.useVaultStore.getState().setDocument(doc(entry('e1', 'In Dropbox'), entry('ghost', 'Never saved')));
    await store.getState().start();
    expect(vault.useVaultStore.getState().entries.map((e) => e.label)).toEqual(['In Dropbox']);
    expect(store.getState().phase).toBe('synced');
  });
});

describe('unconfigured build', () => {
  it('shows a visible error when Sign in is tapped without an app key', async () => {
    vi.stubEnv('VITE_DROPBOX_APP_KEY', '');
    const { store, auth } = await load();
    const navigate = vi.spyOn(auth.browserNavigation, 'assign').mockImplementation(() => undefined);
    await store.getState().start();
    await store.getState().signIn();

    expect(navigate).not.toHaveBeenCalled();
    expect(store.getState().phase).toBe('unconfigured');
    expect(store.getState().error).toMatch(/app key is missing/);
    expect(store.getState().toasts.at(-1)?.tone).toBe('error');
    vi.unstubAllEnvs();
  });
});

describe('sign-out', () => {
  it('revokes the token at Dropbox and keeps the read-only cache', async () => {
    fake.setFile(doc(entry('e1', 'Kept for viewing')));
    syncedAt('rev0');
    signedInDevice();
    const { store, auth, vault } = await load();
    await store.getState().start();

    await store.getState().signOut();

    expect(fake.count('/auth/token/revoke')).toBe(1);
    expect(fake.revokedTokens.has('access-0')).toBe(true);
    expect(auth.readStoredAuth()).toBeNull();
    expect(store.getState().phase).toBe('signed-out');
    expect(vault.useVaultStore.getState().entries[0].label).toBe('Kept for viewing');
  });
});

describe('per-item merge', () => {
  it('keeps the newer copy of the same item by updatedAt', () => {
    const remote = doc(entry('e1', 'Newer on PC', 200));
    expect(applyOp(remote, { type: 'upsertEntry', entry: entry('e1', 'Older on phone', 100) }).entries[0].label).toBe('Newer on PC');
    expect(applyOp(remote, { type: 'upsertEntry', entry: entry('e1', 'Newest on phone', 300) }).entries[0].label).toBe('Newest on phone');
  });

  it('deleting a category removes its entries', () => {
    const result = applyOp(doc(entry('e1', 'x')), { type: 'deleteCategory', id: 'cat_accounts' });
    expect(result.entries).toHaveLength(0);
    expect(result.categories.map((c) => c.id)).toEqual(['cat_plates']);
  });
});
