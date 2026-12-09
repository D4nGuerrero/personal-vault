/**
 * In-memory stand-in for the Dropbox HTTP API, used as `fetch` in tests.
 * It mimics the endpoints the app calls and their real error shapes.
 */
import type { VaultDocument } from '../src/features/vault/types';

interface Call {
  url: string;
  arg?: Record<string, unknown>;
  body?: string;
  auth?: string | null;
}

export class FakeDropbox {
  file: { content: string; rev: string } | null = null;
  backups: Record<string, string> = {};
  calls: Call[] = [];
  validTokens = new Set<string>();
  revokedTokens = new Set<string>();
  refreshTokens = new Set<string>(['refresh-1']);
  issued = 0;
  revCounter = 0;
  /** Number of upcoming uploads that should behave as if another device saved just before. */
  injectConflicts: Array<VaultDocument> = [];

  setFile(document: VaultDocument) {
    this.revCounter += 1;
    this.file = { content: JSON.stringify(document), rev: `rev${this.revCounter}` };
  }

  get document(): VaultDocument | null {
    return this.file ? (JSON.parse(this.file.content) as VaultDocument) : null;
  }

  count(fragment: string) {
    return this.calls.filter((call) => call.url.includes(fragment)).length;
  }

  private json(status: number, body: unknown, headers: Record<string, string> = {}) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', ...headers },
    });
  }

  fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    const headers = new Headers(init.headers);
    const auth = headers.get('Authorization');
    const rawArg = headers.get('Dropbox-API-Arg');
    const arg = rawArg ? (JSON.parse(rawArg) as Record<string, unknown>) : undefined;
    const body = typeof init.body === 'string' ? init.body : undefined;
    this.calls.push({ url, arg, body, auth });

    if (url === 'https://api.dropboxapi.com/oauth2/token') {
      const params = new URLSearchParams(body);
      if (params.get('client_id') !== 'test-app-key') return this.json(400, { error: 'invalid_client' });
      if (params.get('grant_type') === 'authorization_code') {
        if (params.get('code') !== 'good-code' || !params.get('code_verifier')) return this.json(400, { error: 'invalid_grant' });
        return this.issue('refresh-1', true);
      }
      if (params.get('grant_type') === 'refresh_token') {
        const refresh = params.get('refresh_token') ?? '';
        if (!this.refreshTokens.has(refresh)) return this.json(400, { error: 'invalid_grant' });
        return this.issue(refresh, false);
      }
      return this.json(400, { error: 'unsupported_grant_type' });
    }

    const token = auth?.replace('Bearer ', '') ?? '';
    if (!this.validTokens.has(token)) {
      return this.json(401, { error_summary: 'expired_access_token/' });
    }

    if (url.endsWith('/2/auth/token/revoke')) {
      this.validTokens.clear();
      this.refreshTokens.clear();
      this.revokedTokens.add(token);
      return new Response(null, { status: 200 });
    }

    if (url.endsWith('/2/users/get_current_account')) {
      return this.json(200, { name: { display_name: 'Danny G' }, email: 'danny@example.com' });
    }

    if (url.endsWith('/2/files/get_metadata')) {
      if (!this.file) return this.json(409, { error_summary: 'path/not_found/..' });
      return this.json(200, { name: 'myvault-data.json', rev: this.file.rev });
    }

    if (url.endsWith('/2/files/download')) {
      if (!this.file) return this.json(409, { error_summary: 'path/not_found/..' });
      return new Response(this.file.content, {
        status: 200,
        headers: { 'Dropbox-API-Result': JSON.stringify({ rev: this.file.rev }) },
      });
    }

    if (url.endsWith('/2/files/upload')) {
      const path = String(arg?.path);
      const mode = arg?.mode as { '.tag': string; update?: string };
      if (path.startsWith('/backups/')) {
        this.backups[path] = body ?? '';
        return this.json(200, { rev: 'b1', path_display: path });
      }
      const conflict = this.injectConflicts.shift();
      if (conflict) this.setFile(conflict);
      if (mode['.tag'] === 'add' && this.file) return this.json(409, { error_summary: 'path/conflict/file/..' });
      if (mode['.tag'] === 'update' && (!this.file || this.file.rev !== mode.update)) {
        return this.json(409, { error_summary: 'path/conflict/file/..' });
      }
      this.revCounter += 1;
      this.file = { content: body ?? '', rev: `rev${this.revCounter}` };
      return this.json(200, { rev: this.file.rev, path_display: path });
    }

    return this.json(404, { error_summary: 'unknown endpoint' });
  };

  private issue(refresh: string, includeRefresh: boolean) {
    this.issued += 1;
    const access = `access-${this.issued}`;
    this.validTokens.add(access);
    return this.json(200, {
      access_token: access,
      expires_in: 14400,
      token_type: 'bearer',
      account_id: 'dbid:danny',
      ...(includeRefresh ? { refresh_token: refresh } : {}),
    });
  }
}
