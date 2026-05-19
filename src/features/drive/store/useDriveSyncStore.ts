import { create } from 'zustand';
import {
  createDriveConfig,
  downloadVaultDocument,
  DriveRequestError,
  fetchGoogleUserProfile,
  findVaultFile,
  getDriveSyncPlan,
  type GoogleUserProfile,
  isDriveEnvConfigured,
  requestDriveAccessToken,
  revokeDriveAccessToken,
  saveVaultDocumentToDrive,
  type DriveFileMetadata,
} from '../services/driveClient';
import { useVaultStore } from '../../vault/store/useVaultStore';
import { readCachedVaultDocument, writeCachedVaultDocument } from '../../storage/indexedDbCache';
import type { VaultDocument } from '../../vault/types';

const METADATA_STORAGE_KEY = 'myvault-drive-sync-metadata';
const DRIVE_SESSION_STORAGE_KEY = 'myvault-drive-session';

interface PersistedDriveMetadata {
  fileId: string;
  fileName: string;
  modifiedTime: string;
  lastSyncedAt: string;
}

interface PersistedDriveSession {
  accessToken: string;
  expiresAt: number | null;
}

interface DriveSyncState {
  isConfigured: boolean;
  isReady: boolean;
  isSignedIn: boolean;
  isBusy: boolean;
  status: string;
  error: string | null;
  fileId: string | null;
  fileName: string | null;
  remoteModifiedTime: string | null;
  lastSyncedAt: string | null;
  accessToken: string | null;
  userProfile: GoogleUserProfile | null;
  initialize: () => Promise<void>;
  signIn: () => Promise<void>;
  signOut: () => void;
  pullFromDrive: () => Promise<void>;
  pushToDrive: () => Promise<void>;
  hydrateFromCache: () => Promise<void>;
}

function readPersistedMetadata(): PersistedDriveMetadata | null {
  try {
    const raw = window.localStorage.getItem(METADATA_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as PersistedDriveMetadata) : null;
  } catch {
    return null;
  }
}

function readRememberedSession(): boolean {
  return window.localStorage.getItem(DRIVE_SESSION_STORAGE_KEY) === 'connected';
}

function persistRememberedSession(remember: boolean) {
  if (remember) {
    window.localStorage.setItem(DRIVE_SESSION_STORAGE_KEY, 'connected');
    return;
  }

  window.localStorage.removeItem(DRIVE_SESSION_STORAGE_KEY);
}

function readPersistedDriveSession(): PersistedDriveSession | null {
  try {
    const raw = window.localStorage.getItem(`${DRIVE_SESSION_STORAGE_KEY}-token`);
    return raw ? (JSON.parse(raw) as PersistedDriveSession) : null;
  } catch {
    return null;
  }
}

function persistDriveSession(session: PersistedDriveSession | null) {
  const key = `${DRIVE_SESSION_STORAGE_KEY}-token`;
  if (!session) {
    window.localStorage.removeItem(key);
    return;
  }

  window.localStorage.setItem(key, JSON.stringify(session));
}

function persistMetadata(metadata: PersistedDriveMetadata | null) {
  if (!metadata) {
    window.localStorage.removeItem(METADATA_STORAGE_KEY);
    return;
  }

  window.localStorage.setItem(METADATA_STORAGE_KEY, JSON.stringify(metadata));
}

function describeFile(metadata: DriveFileMetadata | null): Pick<
  DriveSyncState,
  'fileId' | 'fileName' | 'remoteModifiedTime'
> {
  return {
    fileId: metadata?.id ?? null,
    fileName: metadata?.name ?? null,
    remoteModifiedTime: metadata?.modifiedTime ?? null,
  };
}

function clearPersistedRemoteReference() {
  persistMetadata(null);
}

async function resolveVaultFile(accessToken: string, preferredFileId: string | null) {
  const located = await findVaultFile(accessToken, preferredFileId ?? undefined);
  return located;
}

function hasUsableSession(session: PersistedDriveSession | null): session is PersistedDriveSession {
  if (!session) return false;
  if (session.expiresAt === null) return true;
  return session.expiresAt > Date.now() + 30_000;
}

export const useDriveSyncStore = create<DriveSyncState>((set, get) => ({
  isConfigured: isDriveEnvConfigured(createDriveConfig()),
  isReady: false,
  isSignedIn: false,
  isBusy: false,
  status: getDriveSyncPlan(),
  error: null,
  fileId: null,
  fileName: null,
  remoteModifiedTime: null,
  lastSyncedAt: null,
  accessToken: null,
  userProfile: null,

  initialize: async () => {
    const config = createDriveConfig();
    const metadata = readPersistedMetadata();
    const shouldRestoreSession = readRememberedSession();
    const persistedSession = readPersistedDriveSession();

    set({
      isConfigured: isDriveEnvConfigured(config),
      isReady: true,
      status: isDriveEnvConfigured(config)
        ? 'Ready to connect Google Drive.'
        : 'Add VITE_GOOGLE_CLIENT_ID and VITE_GOOGLE_API_KEY to enable Drive sync.',
      error: null,
      fileId: metadata?.fileId ?? null,
      fileName: metadata?.fileName ?? null,
      remoteModifiedTime: metadata?.modifiedTime ?? null,
      lastSyncedAt: metadata?.lastSyncedAt ?? null,
    });

    if (!isDriveEnvConfigured(config) || !shouldRestoreSession) {
      return;
    }

    try {
      const session = hasUsableSession(persistedSession)
        ? persistedSession
        : await requestDriveAccessToken(config, { silent: true });

      persistDriveSession(session);

      const metadata = await resolveVaultFile(session.accessToken, get().fileId);
      const userProfile = await fetchGoogleUserProfile(session.accessToken);
      if (metadata) {
        const document = await downloadVaultDocument<VaultDocument>(session.accessToken, metadata.id);
        useVaultStore.getState().setDocument(document);
        await writeCachedVaultDocument(document);

        const lastSyncedAt = new Date().toISOString();
        persistMetadata({
          fileId: metadata.id,
          fileName: metadata.name,
          modifiedTime: metadata.modifiedTime,
          lastSyncedAt,
        });

        set({
          isSignedIn: true,
          accessToken: session.accessToken,
          userProfile,
          error: null,
          status: `Connected to Google Drive. Synced ${metadata.name}.`,
          lastSyncedAt,
          ...describeFile(metadata),
        });
        return;
      }

      const document = useVaultStore.getState().getDocument();
      const savedFile = await saveVaultDocumentToDrive(session.accessToken, document, get().fileId ?? undefined);
      const lastSyncedAt = new Date().toISOString();
      await writeCachedVaultDocument(document);
      persistMetadata({
        fileId: savedFile.id,
        fileName: savedFile.name,
        modifiedTime: savedFile.modifiedTime,
        lastSyncedAt,
      });

      set({
        isSignedIn: true,
        accessToken: session.accessToken,
        userProfile,
        error: null,
        status: `Connected to Google Drive. Created ${savedFile.name}.`,
        lastSyncedAt,
        ...describeFile(savedFile),
      });
    } catch {
      persistRememberedSession(false);
      persistDriveSession(null);
      set({
        isSignedIn: false,
        accessToken: null,
        userProfile: null,
        status: 'Ready to connect Google Drive.',
      });
    }
  },

  hydrateFromCache: async () => {
    const cached = await readCachedVaultDocument();
    if (!cached) return;

    useVaultStore.getState().setDocument(cached);
    set({ status: 'Loaded the latest cached vault from this browser.' });
  },

  signIn: async () => {
    const config = createDriveConfig();
    if (!isDriveEnvConfigured(config)) {
      set({
        isConfigured: false,
        error: 'Missing VITE_GOOGLE_CLIENT_ID or VITE_GOOGLE_API_KEY.',
        status: 'Drive sync is not configured yet.',
      });
      return;
    }

    set({ isBusy: true, error: null, status: 'Connecting to Google Drive...' });

    try {
      const session = await requestDriveAccessToken(config);
      const metadata = await resolveVaultFile(session.accessToken, get().fileId);
      const userProfile = await fetchGoogleUserProfile(session.accessToken);
      persistRememberedSession(true);
      persistDriveSession(session);

      if (metadata) {
        const document = await downloadVaultDocument<VaultDocument>(session.accessToken, metadata.id);
        useVaultStore.getState().setDocument(document);
        await writeCachedVaultDocument(document);

        const lastSyncedAt = new Date().toISOString();
        persistMetadata({
          fileId: metadata.id,
          fileName: metadata.name,
          modifiedTime: metadata.modifiedTime,
          lastSyncedAt,
        });

        set({
          isBusy: false,
          isConfigured: true,
          isSignedIn: true,
          accessToken: session.accessToken,
          userProfile,
          status: `Connected to Google Drive. Synced ${metadata.name}.`,
          lastSyncedAt,
          ...describeFile(metadata),
        });
        return;
      }

      const document = useVaultStore.getState().getDocument();
      const savedFile = await saveVaultDocumentToDrive(session.accessToken, document, get().fileId ?? undefined);
      const lastSyncedAt = new Date().toISOString();
      await writeCachedVaultDocument(document);
      persistMetadata({
        fileId: savedFile.id,
        fileName: savedFile.name,
        modifiedTime: savedFile.modifiedTime,
        lastSyncedAt,
      });

      set({
        isBusy: false,
        isConfigured: true,
        isSignedIn: true,
        accessToken: session.accessToken,
        userProfile,
        status: `Connected to Google Drive. Created ${savedFile.name}.`,
        lastSyncedAt,
        ...describeFile(savedFile),
      });
    } catch (error) {
      set({
        isBusy: false,
        error: error instanceof Error ? error.message : 'Google sign-in failed.',
        status: 'Google sign-in did not complete.',
      });
    }
  },

  signOut: () => {
    const token = get().accessToken;
    if (token) revokeDriveAccessToken(token);
    persistRememberedSession(false);
    persistDriveSession(null);

    set({
      accessToken: null,
      userProfile: null,
      isSignedIn: false,
      isBusy: false,
      error: null,
      status: 'Disconnected from Google Drive.',
    });
  },

  pullFromDrive: async () => {
    const accessToken = get().accessToken;
    if (!accessToken) {
      set({ error: 'Sign in first to pull from Drive.' });
      return;
    }

    set({ isBusy: true, error: null, status: 'Downloading the latest vault JSON...' });

    try {
      const metadata = await resolveVaultFile(accessToken, get().fileId);
      if (!metadata) {
        clearPersistedRemoteReference();
        set({
          isBusy: false,
          error: 'No Drive vault file exists yet. Push once to create it.',
          status: 'Nothing to pull from Google Drive yet.',
          fileId: null,
          fileName: null,
          remoteModifiedTime: null,
          lastSyncedAt: null,
        });
        return;
      }

      const document = await downloadVaultDocument<VaultDocument>(accessToken, metadata.id);
      useVaultStore.getState().setDocument(document);
      await writeCachedVaultDocument(document);

      const lastSyncedAt = new Date().toISOString();
      persistMetadata({
        fileId: metadata.id,
        fileName: metadata.name,
        modifiedTime: metadata.modifiedTime,
        lastSyncedAt,
      });

      set({
        isBusy: false,
        status: `Pulled ${metadata.name} from Google Drive.`,
        lastSyncedAt,
        ...describeFile(metadata),
      });
    } catch (error) {
      const missingFile = error instanceof DriveRequestError && error.status === 404;
      if (missingFile) {
        clearPersistedRemoteReference();
      }

      set({
        isBusy: false,
        error: missingFile
          ? 'The remembered Drive JSON was deleted. Push once to create a new file.'
          : error instanceof Error
            ? error.message
            : 'Drive download failed.',
        status: missingFile ? 'Drive file is missing.' : 'Unable to pull the latest Drive copy.',
        ...(missingFile
          ? {
              fileId: null,
              fileName: null,
              remoteModifiedTime: null,
              lastSyncedAt: null,
            }
          : {}),
      });
    }
  },

  pushToDrive: async () => {
    const accessToken = get().accessToken;
    if (!accessToken) {
      set({ error: 'Sign in first to push to Drive.' });
      return;
    }

    set({ isBusy: true, error: null, status: 'Uploading the current vault JSON...' });

    try {
      const document = useVaultStore.getState().getDocument();
      const savedFile = await saveVaultDocumentToDrive(accessToken, document, get().fileId ?? undefined);
      const lastSyncedAt = new Date().toISOString();

      await writeCachedVaultDocument(document);
      persistMetadata({
        fileId: savedFile.id,
        fileName: savedFile.name,
        modifiedTime: savedFile.modifiedTime,
        lastSyncedAt,
      });

      set({
        isBusy: false,
        status: `Pushed ${savedFile.name} to Google Drive.`,
        lastSyncedAt,
        ...describeFile(savedFile),
      });
    } catch (error) {
      set({
        isBusy: false,
        error: error instanceof Error ? error.message : 'Drive upload failed.',
        status: 'Unable to push the current vault to Drive.',
      });
    }
  },
}));
