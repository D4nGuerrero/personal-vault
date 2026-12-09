import { create } from 'zustand';
import {
  beginDropboxSignIn,
  completeDropboxRedirect,
  DropboxAuthExpiredError,
  DropboxNetworkError,
  isDropboxConfigured,
  readStoredAuth,
  signOutOfDropbox,
} from './dropboxAuth';
import {
  DropboxConflictError,
  downloadVault,
  getAccountName,
  getVaultRev,
  uploadBackup,
  uploadVault,
  VAULT_FILE_PATH,
} from './dropboxClient';
import { applyOp, documentsEqual, isSeedDocument, type VaultOp } from './vaultOps';
import { readCachedVaultDocument, writeCachedVaultDocument } from '../storage/indexedDbCache';
import { useVaultStore } from '../vault/store/useVaultStore';
import type { VaultDocument } from '../vault/types';

const SYNC_META_KEY = 'myvault-dropbox-sync';
const LOCAL_BACKUP_KEY = 'myvault-local-backup';
/** Keys left behind by the old Google Drive version of the app. */
const LEGACY_DRIVE_KEYS = ['myvault-drive-session', 'myvault-drive-session-token', 'myvault-drive-sync-metadata'];
const FOCUS_CHECK_MIN_INTERVAL_MS = 3_000;

export type SyncPhase =
  | 'unconfigured' // no app key in this build
  | 'signed-out' // read-only, viewing the local cache
  | 'syncing'
  | 'synced'
  | 'pulled' // a newer version was just downloaded
  | 'offline' // signed in but Dropbox unreachable: read-only
  | 'error';

interface SyncMeta {
  /** Dropbox rev of the vault file this device last pulled or pushed. */
  rev: string | null;
  lastSyncedAt: string | null;
  /** Which Dropbox account that rev belongs to. */
  accountId: string | null;
}

interface SyncState {
  isConfigured: boolean;
  isSignedIn: boolean;
  phase: SyncPhase;
  message: string;
  error: string | null;
  accountName: string | null;
  accountEmail: string | null;
  lastSyncedAt: string | null;
  start: () => Promise<void>;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  checkForUpdates: (reason?: 'open' | 'focus' | 'manual' | 'edit') => Promise<void>;
  commit: (op: VaultOp) => Promise<boolean>;
  /** Returns true when edits are allowed right now (signed in, reachable, up to date). */
  ensureCanEdit: () => Promise<boolean>;
}

function readSyncMeta(): SyncMeta {
  try {
    const raw = window.localStorage.getItem(SYNC_META_KEY);
    if (raw) return JSON.parse(raw) as SyncMeta;
  } catch {
    // fall through
  }
  return { rev: null, lastSyncedAt: null, accountId: null };
}

function writeSyncMeta(meta: SyncMeta) {
  window.localStorage.setItem(SYNC_META_KEY, JSON.stringify(meta));
}

function getLocalDocument(): VaultDocument {
  return useVaultStore.getState().getDocument();
}

async function setLocalDocument(document: VaultDocument) {
  useVaultStore.getState().setDocument({ categories: document.categories, entries: document.entries });
  await writeCachedVaultDocument(document);
}

function backupName() {
  return `local-before-dropbox-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
}

/** Runs sync work one at a time so a pull can never interleave with a save. */
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

let startPromise: Promise<void> | null = null;
let detachListeners: (() => void) | null = null;
let lastFocusCheck = 0;

export const useSyncStore = create<SyncState>((set, get) => {
  function markSynced(rev: string, phase: SyncPhase, message: string) {
    const auth = readStoredAuth();
    const lastSyncedAt = new Date().toISOString();
    writeSyncMeta({ rev, lastSyncedAt, accountId: auth?.accountId ?? null });
    set({ phase, message, error: null, lastSyncedAt });
  }

  function handleFailure(error: unknown, context: string) {
    if (error instanceof DropboxAuthExpiredError) {
      set({ isSignedIn: false, phase: 'signed-out', message: 'Read-only. Sign in to Dropbox to edit.', error: error.message });
      return;
    }
    if (error instanceof DropboxNetworkError) {
      set({ phase: 'offline', message: 'Offline: read-only until Dropbox is reachable.', error: null });
      return;
    }
    set({ phase: 'error', message: context, error: error instanceof Error ? error.message : String(error) });
  }

  /** First connection of this device (or a different account): migrate local data. */
  async function connectAndMigrate() {
    set({ phase: 'syncing', message: 'Connecting to Dropbox…', error: null });
    const local = getLocalDocument();
    const remote = await downloadVault();

    if (!remote) {
      const { rev } = await uploadVault(local, null);
      markSynced(rev, 'synced', `Created ${VAULT_FILE_PATH.slice(1)} in Dropbox from this device's vault.`);
      return;
    }

    if (documentsEqual(remote.document, local) || isSeedDocument(local)) {
      await setLocalDocument(remote.document);
      markSynced(remote.rev, documentsEqual(remote.document, local) ? 'synced' : 'pulled', 'Loaded your vault from Dropbox.');
      return;
    }

    // Both exist and differ: never overwrite silently. Dropbox wins, local copy is backed up.
    window.localStorage.setItem(LOCAL_BACKUP_KEY, JSON.stringify({ savedAt: new Date().toISOString(), document: local }));
    let backupPath = 'this browser (myvault-local-backup)';
    try {
      backupPath = await uploadBackup(local, backupName());
    } catch (error) {
      if (error instanceof DropboxAuthExpiredError) throw error;
      // The browser copy above is still kept.
    }
    await setLocalDocument(remote.document);
    markSynced(remote.rev, 'pulled', `Kept the Dropbox version. This device's old copy was saved to ${backupPath}.`);
  }

  async function pullIfChanged() {
    const meta = readSyncMeta();
    const auth = readStoredAuth();
    if (!meta.rev || (auth?.accountId && meta.accountId && auth.accountId !== meta.accountId)) {
      await connectAndMigrate();
      return;
    }

    set({ phase: 'syncing', message: 'Checking Dropbox for changes…', error: null });
    const remoteRev = await getVaultRev();

    if (remoteRev === null) {
      // The file was deleted from Dropbox; restore it from the last synced copy.
      const { rev } = await uploadVault(getLocalDocument(), null);
      markSynced(rev, 'synced', 'The Dropbox file was missing, so it was recreated from this device.');
      return;
    }

    if (remoteRev === meta.rev) {
      markSynced(remoteRev, 'synced', 'Up to date with Dropbox.');
      return;
    }

    const remote = await downloadVault();
    if (!remote) return;
    await setLocalDocument(remote.document);
    markSynced(remote.rev, 'pulled', 'Newer version pulled from Dropbox.');
  }

  function attachListeners() {
    if (detachListeners || typeof window === 'undefined') return;

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastFocusCheck < FOCUS_CHECK_MIN_INTERVAL_MS) return;
      lastFocusCheck = now;
      void get().checkForUpdates('focus');
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('online', onVisible);
    detachListeners = () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
      detachListeners = null;
    };
  }

  return {
    isConfigured: isDropboxConfigured(),
    isSignedIn: false,
    phase: isDropboxConfigured() ? 'signed-out' : 'unconfigured',
    message: 'Read-only. Sign in to Dropbox to edit.',
    error: null,
    accountName: null,
    accountEmail: null,
    lastSyncedAt: readSyncMeta().lastSyncedAt,

    start: () => {
      // React StrictMode mounts twice in dev; the OAuth code can only be exchanged once.
      if (startPromise) return startPromise;
      startPromise = (async () => {
        LEGACY_DRIVE_KEYS.forEach((key) => window.localStorage.removeItem(key));

        const cached = await readCachedVaultDocument().catch(() => null);
        if (cached) useVaultStore.getState().setDocument(cached);

        if (!isDropboxConfigured()) {
          set({
            isConfigured: false,
            phase: 'unconfigured',
            message: 'Dropbox sync is not set up in this build (missing VITE_DROPBOX_APP_KEY).',
          });
          return;
        }

        // Never starts a sign-in by itself: this only finishes one the user tapped.
        const redirect = await completeDropboxRedirect().catch((error: unknown) => ({
          kind: 'error' as const,
          message: error instanceof Error ? error.message : 'Dropbox sign-in failed.',
        }));
        if (redirect.kind === 'error') set({ error: redirect.message });

        if (!readStoredAuth()) {
          set({ isSignedIn: false, phase: 'signed-out', message: 'Read-only. Sign in to Dropbox to edit.' });
          return;
        }

        set({ isSignedIn: true });
        attachListeners();
        await get().checkForUpdates('open');
        void getAccountName()
          .then((account) => {
            if (account) set({ accountName: account.name, accountEmail: account.email });
          })
          .catch(() => undefined);
      })();
      return startPromise;
    },

    signIn: async () => {
      if (!isDropboxConfigured()) {
        set({ error: 'Missing VITE_DROPBOX_APP_KEY.' });
        return;
      }
      set({ phase: 'syncing', message: 'Opening Dropbox sign-in…', error: null });
      try {
        await beginDropboxSignIn();
      } catch (error) {
        handleFailure(error, 'Could not start Dropbox sign-in.');
      }
    },

    signOut: async () => {
      await exclusive(async () => {
        await signOutOfDropbox();
        set({
          isSignedIn: false,
          phase: 'signed-out',
          message: 'Signed out. Viewing this device’s cached copy (read-only).',
          error: null,
          accountName: null,
          accountEmail: null,
        });
      });
    },

    checkForUpdates: async (reason = 'manual') => {
      if (!get().isSignedIn) return;
      await exclusive(async () => {
        if (!get().isSignedIn) return;
        try {
          await pullIfChanged();
        } catch (error) {
          handleFailure(error, reason === 'open' ? 'Could not load the vault from Dropbox.' : 'Could not check Dropbox for changes.');
        }
      });
    },

    ensureCanEdit: async () => {
      if (!get().isSignedIn) {
        await get().signIn();
        return false;
      }
      // Make sure we are editing the latest version before opening a form.
      await get().checkForUpdates('edit');
      const { phase, isSignedIn } = get();
      return isSignedIn && phase !== 'offline' && phase !== 'error';
    },

    commit: (op) =>
      exclusive(async () => {
        if (!get().isSignedIn) {
          set({ error: 'Sign in to Dropbox to edit.' });
          return false;
        }

        set({ phase: 'syncing', message: 'Saving to Dropbox…', error: null });
        const meta = readSyncMeta();
        let next = applyOp(getLocalDocument(), op);

        try {
          let result: { rev: string };
          let pulledNewer = false;
          try {
            result = await uploadVault(next, meta.rev);
          } catch (error) {
            if (!(error instanceof DropboxConflictError)) throw error;
            // Someone else saved first: pull their version, re-apply this edit, retry once.
            const remote = await downloadVault();
            next = applyOp(remote?.document ?? getLocalDocument(), op);
            try {
              result = await uploadVault(next, remote?.rev ?? null);
            } catch (retryError) {
              if (retryError instanceof DropboxConflictError && remote) {
                await setLocalDocument(remote.document);
                markSynced(remote.rev, 'pulled', 'Newer version pulled from Dropbox.');
                set({ error: 'Dropbox changed again while saving. Your edit was not saved; please try again.' });
                return false;
              }
              throw retryError;
            }
            pulledNewer = true;
          }

          await setLocalDocument(next);
          markSynced(
            result.rev,
            pulledNewer ? 'pulled' : 'synced',
            pulledNewer ? 'Newer version pulled from Dropbox and your edit was added on top.' : 'Saved to Dropbox.',
          );
          return true;
        } catch (error) {
          handleFailure(error, 'Could not save to Dropbox. Your edit was not saved.');
          if (error instanceof DropboxNetworkError) {
            set({ error: 'You are offline, so the edit was not saved. Try again when you are back online.' });
          }
          return false;
        }
      }),
  };
});

/** Test helper: forget module-level state between tests. */
export function __resetSyncModuleForTests() {
  startPromise = null;
  detachListeners?.();
  queue = Promise.resolve();
  lastFocusCheck = 0;
}
