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

export interface Toast {
  id: number;
  tone: 'error' | 'success' | 'info';
  message: string;
  actionLabel?: string;
  action?: () => void;
}

interface SyncState {
  isConfigured: boolean;
  /** Ids of entries/categories with an edit still being written to Dropbox. */
  pendingIds: Record<string, number>;
  toasts: Toast[];
  pushToast: (toast: Omit<Toast, 'id'>) => number;
  dismissToast: (id: number) => void;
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
  /**
   * Optimistic edit: applies the change to the UI immediately and writes it to
   * Dropbox in the background. Returns false (and changes nothing) when editing
   * is blocked: signed out, offline, or sync not set up.
   */
  commit: (op: VaultOp) => boolean;
  /** Resolves once every queued background write/pull has finished. */
  whenIdle: () => Promise<void>;
  /** Returns true when edits are allowed right now; otherwise explains why (or starts sign-in). */
  ensureCanEdit: () => boolean;
  /** Same checks as ensureCanEdit, without side effects. */
  ensureCanEditSilently: () => boolean;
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

interface PendingOp {
  op: VaultOp;
}

/** Last document known to match Dropbox. The UI shows this plus any pending (optimistic) ops. */
let confirmedDocument: VaultDocument | null = null;
let pendingOps: PendingOp[] = [];

function baseDocument(): VaultDocument {
  return confirmedDocument ?? getLocalDocument();
}

/** Re-renders the vault as: confirmed Dropbox state + edits still being saved. */
function renderLocal() {
  const document = pendingOps.reduce((doc, pending) => applyOp(doc, pending.op), baseDocument());
  useVaultStore.getState().setDocument({ categories: document.categories, entries: document.entries });
  void writeCachedVaultDocument(document).catch(() => undefined);
}

async function setLocalDocument(document: VaultDocument) {
  confirmedDocument = { categories: document.categories, entries: document.entries };
  renderLocal();
}

export function opTargetId(op: VaultOp): string {
  switch (op.type) {
    case 'upsertEntry':
      return op.entry.id;
    case 'upsertCategory':
      return op.category.id;
    default:
      return op.id;
  }
}

function describeOp(op: VaultOp): string {
  switch (op.type) {
    case 'upsertEntry':
      return `“${op.entry.label}”`;
    case 'upsertCategory':
      return `“${op.category.name}”`;
    case 'deleteEntry':
      return 'the deletion';
    case 'deleteCategory':
      return 'the category deletion';
  }
}

class UnresolvedConflictError extends Error {
  constructor() {
    super('Dropbox changed again while saving.');
    this.name = 'UnresolvedConflictError';
  }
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
let toastCounter = 0;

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
    const local = baseDocument();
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

  async function pullIfChanged(reason: string) {
    const meta = readSyncMeta();
    const auth = readStoredAuth();
    if (!meta.rev || (auth?.accountId && meta.accountId && auth.accountId !== meta.accountId)) {
      await connectAndMigrate();
      return;
    }

    set({ phase: 'syncing', message: 'Checking Dropbox for changes…', error: null });

    if (reason === 'open') {
      // On open, always load the Dropbox copy: it also discards any optimistic edit
      // that was still unsaved when the app was last closed.
      const remote = await downloadVault();
      if (remote) {
        await setLocalDocument(remote.document);
        if (remote.rev === meta.rev) markSynced(remote.rev, 'synced', 'Up to date with Dropbox.');
        else markSynced(remote.rev, 'pulled', 'Newer version pulled from Dropbox.');
        return;
      }
    }

    const remoteRev = await getVaultRev();

    if (remoteRev === null) {
      // The file was deleted from Dropbox; restore it from the last synced copy.
      const { rev } = await uploadVault(baseDocument(), null);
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
    const onOffline = () => {
      if (get().isSignedIn) set({ phase: 'offline', message: 'Offline: read-only until Dropbox is reachable.' });
    };
    window.addEventListener('offline', onOffline);
    detachListeners = () => {
      window.removeEventListener('offline', onOffline);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('online', onVisible);
      detachListeners = null;
    };
  }

  function setPending(id: string, delta: number) {
    const pendingIds = { ...get().pendingIds };
    const next = (pendingIds[id] ?? 0) + delta;
    if (next > 0) pendingIds[id] = next;
    else delete pendingIds[id];
    set({ pendingIds });
  }

  async function writePendingOp(pending: PendingOp) {
    const id = opTargetId(pending.op);
    const finish = () => {
      pendingOps = pendingOps.filter((item) => item !== pending);
      setPending(id, -1);
    };

    try {
      if (!get().isSignedIn) throw new DropboxAuthExpiredError();
      set({ phase: 'syncing', message: 'Saving to Dropbox…', error: null });
      const meta = readSyncMeta();
      let next = applyOp(baseDocument(), pending.op);
      let rev: string;
      let pulledNewer = false;

      try {
        ({ rev } = await uploadVault(next, meta.rev));
      } catch (error) {
        if (!(error instanceof DropboxConflictError)) throw error;
        // Someone else saved first: pull their version, re-apply this edit, retry once.
        const remote = await downloadVault();
        if (remote) confirmedDocument = remote.document;
        next = applyOp(remote?.document ?? baseDocument(), pending.op);
        try {
          ({ rev } = await uploadVault(next, remote?.rev ?? null));
        } catch (retryError) {
          if (retryError instanceof DropboxConflictError && remote) {
            markSynced(remote.rev, 'pulled', 'Newer version pulled from Dropbox.');
            throw new UnresolvedConflictError();
          }
          throw retryError;
        }
        pulledNewer = true;
      }

      finish();
      confirmedDocument = next;
      renderLocal();
      markSynced(
        rev,
        pulledNewer ? 'pulled' : 'synced',
        pulledNewer ? 'Newer version pulled from Dropbox and your edit was added on top.' : 'Saved to Dropbox.',
      );
    } catch (error) {
      // Roll back: drop this edit and re-render from the confirmed Dropbox state.
      finish();
      renderLocal();
      handleFailure(error, 'Could not save to Dropbox.');
      const what = describeOp(pending.op);
      if (error instanceof DropboxAuthExpiredError) {
        get().pushToast({ tone: 'error', message: `Couldn’t save ${what}: signed out of Dropbox.`, actionLabel: 'Sign in', action: () => void get().signIn() });
      } else if (error instanceof DropboxNetworkError) {
        set({ error: null });
        get().pushToast({ tone: 'error', message: `Couldn’t save ${what}: you’re offline. Changes were undone.`, actionLabel: 'Retry', action: () => get().commit(pending.op) });
      } else if (error instanceof UnresolvedConflictError) {
        set({ error: null });
        get().pushToast({ tone: 'error', message: `Dropbox changed while saving ${what}. Loaded the latest version.`, actionLabel: 'Retry', action: () => get().commit(pending.op) });
      } else {
        get().pushToast({ tone: 'error', message: `Couldn’t save ${what}. Changes were undone.`, actionLabel: 'Retry', action: () => get().commit(pending.op) });
      }
    }
  }

  return {
    pendingIds: {},
    toasts: [],
    pushToast: (toast) => {
      toastCounter += 1;
      const id = toastCounter;
      set({ toasts: [...get().toasts.slice(-2), { ...toast, id }] });
      return id;
    },
    dismissToast: (id) => set({ toasts: get().toasts.filter((toast) => toast.id !== id) }),
    whenIdle: () => exclusive(async () => undefined),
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
        confirmedDocument = getLocalDocument();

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
        const message = 'Dropbox sign-in isn’t set up in this build (the app key is missing).';
        set({ error: message });
        get().pushToast({ tone: 'error', message });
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
          await pullIfChanged(reason);
        } catch (error) {
          handleFailure(error, reason === 'open' ? 'Could not load the vault from Dropbox.' : 'Could not check Dropbox for changes.');
        }
      });
    },

    ensureCanEdit: () => {
      const { isSignedIn, phase, isConfigured } = get();
      if (!isConfigured) {
        void get().signIn(); // shows the "not set up" error
        return false;
      }
      if (!isSignedIn) {
        void get().signIn();
        return false;
      }
      const offline = phase === 'offline' || (typeof navigator !== 'undefined' && navigator.onLine === false);
      if (offline) {
        get().pushToast({ tone: 'info', message: 'You’re offline, so the vault is read-only right now.' });
        void get().checkForUpdates('edit');
        return false;
      }
      // Refresh in the background so the form is based on the latest copy.
      void get().checkForUpdates('edit');
      return true;
    },

    ensureCanEditSilently: () => {
      const { isSignedIn, phase, isConfigured } = get();
      if (!isConfigured || !isSignedIn) return false;
      return !(phase === 'offline' || (typeof navigator !== 'undefined' && navigator.onLine === false));
    },

    commit: (op) => {
      if (!get().ensureCanEditSilently()) {
        const { isConfigured, isSignedIn } = get();
        if (!isConfigured || !isSignedIn) {
          get().pushToast({
            tone: 'error',
            message: 'Sign in to Dropbox to save changes.',
            actionLabel: isConfigured ? 'Sign in' : undefined,
            action: isConfigured ? () => void get().signIn() : undefined,
          });
        } else {
          get().pushToast({ tone: 'info', message: 'You’re offline, so the vault is read-only right now.' });
        }
        return false;
      }
      const pending: PendingOp = { op };
      pendingOps = [...pendingOps, pending];
      setPending(opTargetId(op), 1);
      renderLocal();
      void exclusive(() => writePendingOp(pending));
      return true;
    },
  };
});

/** Test helper: forget module-level state between tests. */
export function __resetSyncModuleForTests() {
  startPromise = null;
  confirmedDocument = null;
  pendingOps = [];
  detachListeners?.();
  queue = Promise.resolve();
  lastFocusCheck = 0;
}
