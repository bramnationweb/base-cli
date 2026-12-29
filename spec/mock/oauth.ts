import { createHash, randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import { sendJson } from './respond.ts';

interface Grant {
  clientId: string;
  redirectUri: string;
  challenge: string;
  scope: string;
}

/**
 * A stand-in for Dreambase's authorization server, following the metadata at
 * https://app.dreambase.com/.well-known/oauth-authorization-server.
 *
 * It approves every request without asking, but checks redirect URIs, PKCE and
 * single use of codes, so a broken login flow fails here too.
 */
export class MockOAuth {
  readonly #clients = new Map<string, string[]>();
  readonly #codes = new Map<string, Grant>();
  readonly #refreshTokens = new Map<string, { clientId: string; scope: string }>();

  /** Returns false when the request isn't for the OAuth server. */
  async handle(
    method: string,
    url: URL,
    body: string,
    res: ServerResponse,
  ): Promise<boolean> {
    switch (`${method} ${url.pathname}`) {
      case 'GET /.well-known/oauth-authorization-server':
        sendJson(res, 200, metadata(url.origin));
        return true;
      case 'POST /oauth/register':
        this.#register(body, res);
        return true;
      case 'GET /oauth/authorize':
        this.#authorize(url, res);
        return true;
      case 'POST /oauth/token':
        this.#token(new URLSearchParams(body), res);
        return true;
      case 'POST /oauth/revoke': {
        const token = new URLSearchParams(body).get('token');
        if (token) this.#refreshTokens.delete(token);
        res.writeHead(200).end();
        return true;
      }
      default:
        return false;
    }
  }

  #register(body: string, res: ServerResponse) {
    const redirectUris = parseRedirectUris(body);
    if (!redirectUris) {
      return oauthError(res, 'invalid_redirect_uri', 'redirect_uris is required');
    }
    const clientId = `client_${randomUUID()}`;
    this.#clients.set(clientId, redirectUris);
    sendJson(res, 201, {
      client_id: clientId,
      redirect_uris: redirectUris,
      token_endpoint_auth_method: 'none',
    });
  }

  #authorize(url: URL, res: ServerResponse) {
    const query = url.searchParams;
    const clientId = query.get('client_id') ?? '';
    const redirectUri = query.get('redirect_uri') ?? '';
    // Never redirect to an address the client didn't register.
    if (!this.#clients.get(clientId)?.includes(redirectUri)) {
      return oauthError(res, 'invalid_request', 'Unknown client or redirect_uri');
    }

    const redirect = new URL(redirectUri);
    const state = query.get('state');
    if (state) redirect.searchParams.set('state', state);
    redirect.searchParams.set('iss', url.origin);

    const challenge = query.get('code_challenge');
    if (
      query.get('response_type') !== 'code' ||
      !challenge ||
      query.get('code_challenge_method') !== 'S256'
    ) {
      redirect.searchParams.set('error', 'invalid_request');
    } else {
      const code = randomUUID();
      const scope = query.get('scope') ?? '';
      this.#codes.set(code, { clientId, redirectUri, challenge, scope });
      redirect.searchParams.set('code', code);
    }
    res.writeHead(302, { location: redirect.href }).end();
  }

  #token(form: URLSearchParams, res: ServerResponse) {
    const clientId = form.get('client_id') ?? '';

    if (form.get('grant_type') === 'authorization_code') {
      const code = form.get('code') ?? '';
      const grant = this.#codes.get(code);
      this.#codes.delete(code);
      const challenge = createHash('sha256')
        .update(form.get('code_verifier') ?? '')
        .digest('base64url');
      if (
        !grant ||
        grant.clientId !== clientId ||
        grant.redirectUri !== form.get('redirect_uri') ||
        grant.challenge !== challenge
      ) {
        return oauthError(res, 'invalid_grant', 'Code or verifier is not valid');
      }
      return this.#issue(res, clientId, grant.scope);
    }

    if (form.get('grant_type') === 'refresh_token') {
      const token = form.get('refresh_token') ?? '';
      const session = this.#refreshTokens.get(token);
      if (!session || session.clientId !== clientId) {
        return oauthError(res, 'invalid_grant', 'Refresh token is not valid');
      }
      this.#refreshTokens.delete(token);
      return this.#issue(res, clientId, session.scope);
    }

    return oauthError(res, 'unsupported_grant_type', 'Unsupported grant type');
  }

  #issue(res: ServerResponse, clientId: string, scope: string) {
    const refreshToken = `mock_refresh_${randomUUID()}`;
    this.#refreshTokens.set(refreshToken, { clientId, scope });
    sendJson(res, 200, {
      access_token: `mock_access_${randomUUID()}`,
      token_type: 'Bearer',
      expires_in: 3600,
      refresh_token: refreshToken,
      scope,
    });
  }
}

function metadata(issuer: string) {
  return {
    issuer,
    authorization_endpoint: `${issuer}/oauth/authorize`,
    token_endpoint: `${issuer}/oauth/token`,
    registration_endpoint: `${issuer}/oauth/register`,
    revocation_endpoint: `${issuer}/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    authorization_response_iss_parameter_supported: true,
  };
}

function parseRedirectUris(body: string): string[] | undefined {
  try {
    const { redirect_uris: uris } = JSON.parse(body) as {
      redirect_uris?: unknown;
    };
    const valid =
      Array.isArray(uris) &&
      uris.length > 0 &&
      uris.every((uri) => typeof uri === 'string' && URL.canParse(uri));
    return valid ? (uris as string[]) : undefined;
  } catch {
    return undefined;
  }
}

function oauthError(res: ServerResponse, error: string, description: string) {
  sendJson(res, 400, { error, error_description: description });
}
