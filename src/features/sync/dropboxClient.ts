import { DropboxNetworkError, getDropboxAccessToken } from './dropboxAuth';
import { isVaultDocument } from './vaultOps';
import type { VaultDocument } from '../vault/types';

/** Path inside the app's own folder (Dropbox/Apps/<app name>/). */
export const VAULT_FILE_PATH = '/myvault-data.json';
export const BACKUP_FOLDER = '/backups';

const API = 'https://api.dropboxapi.com/2';
const CONTENT = 'https://content.dropboxapi.com/2';

export class DropboxApiError extends Error {
  status: number;
  summary: string;

  constructor(status: number, summary: string) {
    super(summary || `Dropbox request failed (${status}).`);
    this.name = 'DropboxApiError';
    this.status = status;
    this.summary = summary;
  }
}

/** The file changed in Dropbox since our last-known rev, so the write was rejected. */
export class DropboxConflictError extends Error {
  constructor() {
    super('The vault changed in Dropbox since this device last synced.');
    this.name = 'DropboxConflictError';
  }
}

/** Dropbox-API-Arg must be ASCII-only JSON. */
function headerSafeJson(value: unknown) {
  return JSON.stringify(value).replace(/[\u007f-\uffff]/g, (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

async function readErrorSummary(response: Response) {
  try {
    const text = await response.text();
    try {
      const parsed = JSON.parse(text) as { error_summary?: string };
      return parsed.error_summary ?? text;
    } catch {
      return text;
    }
  } catch {
    return '';
  }
}

/** Authorized fetch that refreshes the access token once on a 401. */
async function dropboxFetch(url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = await getDropboxAccessToken(attempt > 0);
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
      });
    } catch {
      throw new DropboxNetworkError();
    }
    if (response.status === 401 && attempt === 0) continue;
    return response;
  }
  throw new DropboxApiError(401, 'Dropbox rejected the access token.');
}

function isNotFound(summary: string) {
  return summary.startsWith('path/not_found') || summary.startsWith('path_lookup/not_found');
}

/** Current rev of the vault file, or null when it doesn't exist yet. */
export async function getVaultRev(): Promise<string | null> {
  const response = await dropboxFetch(`${API}/files/get_metadata`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: VAULT_FILE_PATH }),
  });
  if (response.status === 409) {
    const summary = await readErrorSummary(response);
    if (isNotFound(summary)) return null;
    throw new DropboxApiError(409, summary);
  }
  if (!response.ok) throw new DropboxApiError(response.status, await readErrorSummary(response));
  const metadata = (await response.json()) as { rev?: string };
  return metadata.rev ?? null;
}

/** Downloads the vault file, or returns null when it doesn't exist yet. */
export async function downloadVault(): Promise<{ document: VaultDocument; rev: string } | null> {
  const response = await dropboxFetch(`${CONTENT}/files/download`, {
    method: 'POST',
    headers: { 'Dropbox-API-Arg': headerSafeJson({ path: VAULT_FILE_PATH }) },
  });
  if (response.status === 409) {
    const summary = await readErrorSummary(response);
    if (isNotFound(summary)) return null;
    throw new DropboxApiError(409, summary);
  }
  if (!response.ok) throw new DropboxApiError(response.status, await readErrorSummary(response));

  const resultHeader = response.headers.get('Dropbox-API-Result');
  const document = (await response.json()) as unknown;
  if (!isVaultDocument(document)) {
    throw new DropboxApiError(422, 'The Dropbox vault file is not valid vault JSON.');
  }
  let rev = resultHeader ? ((JSON.parse(resultHeader) as { rev?: string }).rev ?? null) : null;
  if (!rev) rev = await getVaultRev();
  if (!rev) throw new DropboxApiError(500, 'Dropbox did not return a file version.');
  return { document, rev };
}

async function upload(path: string, body: string, mode: unknown, autorename: boolean) {
  const response = await dropboxFetch(`${CONTENT}/files/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'Dropbox-API-Arg': headerSafeJson({ path, mode, autorename, mute: true, strict_conflict: true }),
    },
    body,
  });
  if (response.status === 409) {
    const summary = await readErrorSummary(response);
    if (summary.startsWith('path/conflict') || isNotFound(summary)) throw new DropboxConflictError();
    throw new DropboxApiError(409, summary);
  }
  if (!response.ok) throw new DropboxApiError(response.status, await readErrorSummary(response));
  return (await response.json()) as { rev: string; path_display?: string };
}

/**
 * Writes the vault. With a known rev this is `mode: update`, so Dropbox rejects the
 * write (DropboxConflictError) if anyone changed the file since. With no rev it is
 * `mode: add`, which fails if a file appeared in the meantime.
 */
export async function uploadVault(document: VaultDocument, knownRev: string | null): Promise<{ rev: string }> {
  const mode = knownRev ? { '.tag': 'update', update: knownRev } : { '.tag': 'add' };
  const result = await upload(VAULT_FILE_PATH, JSON.stringify(document, null, 2), mode, false);
  return { rev: result.rev };
}

/** Saves a copy next to the vault, e.g. /backups/local-before-dropbox-2026-12-09T10-00-00Z.json */
export async function uploadBackup(document: VaultDocument, name: string): Promise<string> {
  const result = await upload(`${BACKUP_FOLDER}/${name}`, JSON.stringify(document, null, 2), { '.tag': 'add' }, true);
  return result.path_display ?? `${BACKUP_FOLDER}/${name}`;
}

/** Display name of the signed-in Dropbox account. */
export async function getAccountName(): Promise<{ name: string; email: string } | null> {
  const response = await dropboxFetch(`${API}/users/get_current_account`, { method: 'POST' });
  if (!response.ok) return null;
  const account = (await response.json()) as { name?: { display_name?: string }; email?: string };
  return { name: account.name?.display_name ?? 'Dropbox account', email: account.email ?? '' };
}
