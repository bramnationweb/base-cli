import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Credential } from './credentials.ts';
import { CliError, EXIT } from './errors.ts';

/** Every scope the CLI's commands use. */
export const SCOPES = [
  'workspaces:read',
  'dashboards:read',
  'connections:read',
  'datasets:read',
  'datasets:write',
  'health-reports:read',
  'health-reports:write',
];

const REQUEST_TIMEOUT_MS = 30_000;

interface ServerMetadata {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint: string;
  revocation_endpoint?: string;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
}

export interface LoginOptions {
  issuer: string;
  timeoutMs: number;
  /** Called with the address the user has to visit. */
  visit(url: string): void;
}

/** OAuth authorization code flow with PKCE and a local callback (RFC 8252). */
export async function login(options: LoginOptions): Promise<Credential> {
  const server = await discover(options.issuer);
  const state = randomBytes(16).toString('base64url');
  const callback = await listenForCallback(state, server.issuer);
  try {
    const clientId = await register(server, callback.redirectUri);
    const verifier = randomBytes(32).toString('base64url');
    const url = new URL(server.authorization_endpoint);
    for (const [name, value] of Object.entries({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: callback.redirectUri,
      scope: SCOPES.join(' '),
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    })) {
      url.searchParams.set(name, value);
    }
    options.visit(url.href);

    const code = await callback.code(options.timeoutMs);
    const token = await requestToken(server.token_endpoint, {
      grant_type: 'authorization_code',
      code,
      client_id: clientId,
      redirect_uri: callback.redirectUri,
      code_verifier: verifier,
    });
    return {
      ...fromToken(token, SCOPES),
      clientId,
      tokenEndpoint: server.token_endpoint,
      ...(server.revocation_endpoint && {
        revocationEndpoint: server.revocation_endpoint,
      }),
    };
  } finally {
    callback.close();
  }
}

/** Returns undefined if the login is no longer valid. */
export async function refresh(
  credential: Credential,
): Promise<Credential | undefined> {
  const { refreshToken, clientId, tokenEndpoint } = credential;
  if (!refreshToken) return undefined;
  try {
    const token = await requestToken(tokenEndpoint, {
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
    });
    return { ...credential, ...fromToken(token, credential.scopes) };
  } catch (error) {
    if (error instanceof OAuthRejection && error.reason === 'invalid_grant') {
      return undefined;
    }
    throw error;
  }
}

/** Returns false if the server could not be told. */
export async function revoke(credential: Credential): Promise<boolean> {
  const { revocationEndpoint, clientId, refreshToken, accessToken } = credential;
  if (!revocationEndpoint) return false;
  try {
    const response = await fetch(revocationEndpoint, {
      method: 'POST',
      body: new URLSearchParams({
        token: refreshToken ?? accessToken,
        client_id: clientId,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return response.ok;
  } catch {
    return false;
  }
}

class OAuthRejection extends CliError {
  readonly reason: string;
  constructor(reason: string, message: string, next: string) {
    super({ message, why: `Reason given: ${reason}`, next, exitCode: EXIT.api });
    this.reason = reason;
  }
}

const loginError = (message: string, why?: string, cause?: unknown) =>
  new CliError(
    {
      message,
      ...(why !== undefined && { why }),
      next: 'Try again, or set DREAM_TOKEN if you already have a token.',
      exitCode: EXIT.api,
    },
    { cause },
  );

async function discover(issuer: string): Promise<ServerMetadata> {
  const url = `${issuer}/.well-known/oauth-authorization-server`;
  const { ok, body } = await requestJson(url);
  const metadata = body as Partial<ServerMetadata>;
  const endpoints = [
    metadata.authorization_endpoint,
    metadata.token_endpoint,
    metadata.registration_endpoint,
  ];
  // RFC 8414: the issuer must match the address the metadata came from.
  if (!ok || metadata.issuer !== issuer || !endpoints.every(isSafe)) {
    throw loginError(
      `${issuer} does not offer a login this tool can use.`,
      'Its OAuth settings are missing or incomplete.',
    );
  }
  return metadata as ServerMetadata;
}

function isSafe(endpoint: unknown): boolean {
  if (typeof endpoint !== 'string' || !URL.canParse(endpoint)) return false;
  const { protocol, hostname } = new URL(endpoint);
  return (
    protocol === 'https:' ||
    (protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(hostname))
  );
}

async function register(
  server: ServerMetadata,
  redirectUri: string,
): Promise<string> {
  const { ok, body } = await requestJson(server.registration_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_name: 'dream CLI (unofficial)',
      application_type: 'native',
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: SCOPES.join(' '),
    }),
  });
  const { client_id: clientId, error } = body as Record<string, unknown>;
  if (!ok || typeof clientId !== 'string') {
    throw loginError(
      'Dreambase did not let this tool register for login.',
      typeof error === 'string' ? `Reason given: ${error}` : undefined,
    );
  }
  return clientId;
}

async function requestToken(
  endpoint: string,
  form: Record<string, string>,
): Promise<TokenResponse> {
  const { ok, body } = await requestJson(endpoint, {
    method: 'POST',
    body: new URLSearchParams(form),
  });
  const token = body as Partial<TokenResponse> & { error?: unknown };
  if (!ok || typeof token.access_token !== 'string') {
    throw new OAuthRejection(
      typeof token.error === 'string' ? token.error : 'none',
      'Dreambase did not issue a token.',
      'Run: dream login',
    );
  }
  return token as TokenResponse;
}

function fromToken(token: TokenResponse, requested: string[]) {
  return {
    accessToken: token.access_token,
    ...(token.refresh_token && { refreshToken: token.refresh_token }),
    ...(typeof token.expires_in === 'number' && {
      expiresAt: new Date(Date.now() + token.expires_in * 1000).toISOString(),
    }),
    // RFC 6749: a missing scope means everything requested was granted.
    scopes: token.scope?.split(' ').filter(Boolean) ?? requested,
  };
}

async function requestJson(url: string, init: RequestInit = {}) {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw loginError(`Could not reach ${new URL(url).host}.`, undefined, error);
  }
  const body: unknown = await response.json().catch(() => undefined);
  return { ok: response.ok, body: body ?? {} };
}

/** Waits on a free local port for the browser to come back with a code. */
async function listenForCallback(state: string, issuer: string) {
  const result = Promise.withResolvers<string>();
  // The result may settle before anyone waits for it.
  result.promise.catch(() => {});

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const reply = (status: number, text: string) => {
      res.writeHead(status, {
        'content-type': 'text/plain; charset=utf-8',
        connection: 'close',
      });
      res.end(text);
    };
    if (url.pathname !== '/callback') return reply(404, 'Not found');

    const query = url.searchParams;
    const from = query.get('iss');
    // Not our login: ignore it and keep waiting for the real one.
    if (query.get('state') !== state || (from !== null && from !== issuer)) {
      return reply(400, 'This link does not belong to the current login.');
    }

    const code = query.get('code');
    if (code) {
      reply(200, 'You are logged in. You can close this tab.');
      result.resolve(code);
    } else {
      const reason = query.get('error') ?? 'none';
      reply(200, 'Login was not completed. You can close this tab.');
      result.reject(
        loginError('Login was not approved.', `Reason given: ${reason}`),
      );
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;

  return {
    redirectUri: `http://127.0.0.1:${port}/callback`,
    async code(timeoutMs: number): Promise<string> {
      const timer = setTimeout(
        () =>
          result.reject(
            loginError(
              `Nobody finished logging in within ${timeoutMs / 1000}s.`,
            ),
          ),
        timeoutMs,
      );
      try {
        return await result.promise;
      } finally {
        clearTimeout(timer);
      }
    },
    close: () => void server.close(),
  };
}
