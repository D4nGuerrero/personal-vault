export interface DriveConfig {
  clientId: string;
  apiKey: string;
  scopes: string[];
}

export interface DriveFileMetadata {
  id: string;
  name: string;
  modifiedTime: string;
  trashed?: boolean;
}

export interface GoogleUserProfile {
  name: string;
  email: string;
  picture?: string;
}

export class DriveRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveRequestError';
    this.status = status;
  }
}

interface DriveListResponse {
  files?: DriveFileMetadata[];
}

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (options?: { prompt?: string }) => void;
}

interface GoogleWindow {
  accounts: {
    oauth2: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (response: GoogleTokenResponse) => void;
      }) => GoogleTokenClient;
      revoke: (token: string, done?: () => void) => void;
    };
  };
}

declare global {
  interface Window {
    google?: GoogleWindow;
  }
}

const DRIVE_FILE_NAME = 'myvault-data.json';
const DRIVE_APP_KEY = 'myvaultApp';
const DRIVE_APP_VALUE = 'license-plates-react';
const GOOGLE_IDENTITY_SRC = 'https://accounts.google.com/gsi/client';

let identityScriptPromise: Promise<void> | null = null;

export function getDriveSyncPlan() {
  return 'Google sign-in, app-owned JSON storage in Drive, and one-click pull or push from the React app.';
}

export function createDriveConfig(): DriveConfig {
  return {
    clientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '',
    apiKey: import.meta.env.VITE_GOOGLE_API_KEY ?? '',
    scopes: ['https://www.googleapis.com/auth/drive.file'],
  };
}

export function isDriveEnvConfigured(config: DriveConfig): boolean {
  return Boolean(config.clientId && config.apiKey);
}

function assertDriveConfig(config: DriveConfig) {
  if (!isDriveEnvConfigured(config)) {
    throw new Error('Missing VITE_GOOGLE_CLIENT_ID or VITE_GOOGLE_API_KEY.');
  }
}

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Identity Services can only load in the browser.'));
  }

  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }

  if (identityScriptPromise) {
    return identityScriptPromise;
  }

  identityScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_IDENTITY_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Identity Services.')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = GOOGLE_IDENTITY_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Identity Services.'));
    document.head.appendChild(script);
  });

  return identityScriptPromise;
}

async function authorizedDriveRequest<T>(input: string, accessToken: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const message = await response.text();
    throw new DriveRequestError(message || `Drive request failed with ${response.status}.`, response.status);
  }

  return (await response.json()) as T;
}

export async function requestDriveAccessToken(
  config: DriveConfig,
  options?: { silent?: boolean },
): Promise<{ accessToken: string; expiresAt: number | null }> {
  assertDriveConfig(config);
  await loadGoogleIdentityScript();

  return await new Promise<{ accessToken: string; expiresAt: number | null }>((resolve, reject) => {
    const tokenClient = window.google?.accounts.oauth2.initTokenClient({
      client_id: config.clientId,
      scope: config.scopes.join(' '),
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error_description ?? response.error ?? 'Google sign-in failed.'));
          return;
        }

        resolve({
          accessToken: response.access_token,
          expiresAt: response.expires_in ? Date.now() + response.expires_in * 1000 : null,
        });
      },
    });

    if (!tokenClient) {
      reject(new Error('Google token client did not initialize.'));
      return;
    }

    tokenClient.requestAccessToken({ prompt: options?.silent ? 'none' : 'consent' });
  });
}

export function revokeDriveAccessToken(accessToken: string) {
  window.google?.accounts.oauth2.revoke(accessToken);
}

function buildDriveQuery() {
  return `trashed = false and appProperties has { key='${DRIVE_APP_KEY}' and value='${DRIVE_APP_VALUE}' }`;
}

export async function findVaultFile(
  accessToken: string,
  preferredFileId?: string,
): Promise<DriveFileMetadata | null> {
  if (preferredFileId) {
    try {
      const preferredFile = await authorizedDriveRequest<DriveFileMetadata>(
        `https://www.googleapis.com/drive/v3/files/${preferredFileId}?fields=id,name,modifiedTime,trashed`,
        accessToken,
      );

      if (preferredFile.trashed) {
        return null;
      }

      return preferredFile;
    } catch {
      // Fall back to the app-owned file search if the remembered id is stale.
    }
  }

  const params = new URLSearchParams({
    q: buildDriveQuery(),
    pageSize: '1',
    fields: 'files(id,name,modifiedTime,trashed)',
    orderBy: 'modifiedTime desc',
    key: createDriveConfig().apiKey,
  });

  const response = await authorizedDriveRequest<DriveListResponse>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken,
  );

  return response.files?.[0] ?? null;
}

export async function downloadVaultDocument<T>(accessToken: string, fileId: string): Promise<T> {
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const message = await response.text();
    throw new DriveRequestError(message || `Drive download failed with ${response.status}.`, response.status);
  }

  return (await response.json()) as T;
}

export async function fetchGoogleUserProfile(accessToken: string): Promise<GoogleUserProfile> {
  return await authorizedDriveRequest<GoogleUserProfile>(
    'https://www.googleapis.com/oauth2/v3/userinfo',
    accessToken,
  );
}

function buildMultipartBody(documentJson: string) {
  const boundary = `myvault-${crypto.randomUUID()}`;
  const metadata = JSON.stringify({
    name: DRIVE_FILE_NAME,
    mimeType: 'application/json',
    appProperties: {
      [DRIVE_APP_KEY]: DRIVE_APP_VALUE,
    },
  });

  const body =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    'Content-Type: application/json\r\n\r\n' +
    `${documentJson}\r\n` +
    `--${boundary}--`;

  return { boundary, body };
}

export async function saveVaultDocumentToDrive<T>(
  accessToken: string,
  document: T,
  fileId?: string,
): Promise<DriveFileMetadata> {
  const { boundary, body } = buildMultipartBody(JSON.stringify(document, null, 2));
  const endpoint = fileId
    ? `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=multipart&fields=id,name,modifiedTime`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime';

  return await authorizedDriveRequest<DriveFileMetadata>(endpoint, accessToken, {
    method: fileId ? 'PATCH' : 'POST',
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });
}
