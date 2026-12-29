import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startMock, type Mock } from '../mock/server.ts';

const WORKSPACE = '/workspaces/ws_demo';
const supabase = (id: string) => `${WORKSPACE}/connections/supabase/${id}`;

let mock: Mock;
beforeAll(async () => {
  mock = await startMock({ pollsUntilComplete: 2 });
}, 40_000);
afterAll(() => mock?.close());

// The mock's bodies are asserted on, not trusted, so they stay untyped here.
const json = (response: Response): Promise<any> => response.json();

async function api(
  path: string,
  { method = 'GET', token = 'mock_token' as string | null } = {},
) {
  const response = await fetch(`${mock.apiUrl}${path}`, {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  return { status: response.status, body: await json(response) };
}

describe('endpoints', () => {
  it.each([
    ['GET', '/workspaces', 200],
    ['GET', `${WORKSPACE}/dashboards`, 200],
    ['GET', `${WORKSPACE}/connections`, 200],
    ['GET', `${WORKSPACE}/datasets`, 200],
    ['GET', `${WORKSPACE}/datasets/ds_signups`, 200],
    ['POST', `${WORKSPACE}/datasets/ds_signups/refresh`, 200],
    ['GET', `${supabase('conn_smoke')}/monitoring`, 200],
    ['POST', `${supabase('conn_smoke')}/health-reports`, 202],
    ['GET', `${supabase('conn_smoke')}/health-reports`, 200],
    ['GET', `${supabase('conn_smoke')}/health-reports/hr_demo`, 200],
  ])('%s %s answers %i', async (method, path, status) => {
    expect((await api(path, { method })).status).toBe(status);
  });

  it('answers 404 for routes outside the spec', async () => {
    expect((await api('/nope')).status).toBe(404);
  });
});

describe('errors', () => {
  it('requires a token', async () => {
    const { status, body } = await api('/workspaces', { token: null });
    expect(status).toBe(401);
    expect(body).toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it('rejects invalid parameters', async () => {
    const { status, body } = await api(`${WORKSPACE}/datasets?limit=0`);
    expect(status).toBe(400);
    expect(body).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it.each([
    [401, 'UNAUTHENTICATED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [429, 'RATE_LIMITED'],
    [500, 'INTERNAL_ERROR'],
  ])('a mock_%i token forces %s', async (status, code) => {
    const result = await api(`${WORKSPACE}/datasets`, {
      token: `mock_${status}`,
    });
    expect(result).toMatchObject({ status, body: { code } });
  });
});

it('serves datasets as two pages', async () => {
  const first = await api(`${WORKSPACE}/datasets`);
  const cursor = first.body.nextCursor;
  expect(cursor).toBeTypeOf('string');

  const last = await api(`${WORKSPACE}/datasets?cursor=${cursor}`);
  expect(last.body.data).toHaveLength(1);
  expect(last.body).not.toHaveProperty('nextCursor');
});

it('narrows connections by type', async () => {
  const { body } = await api(`${WORKSPACE}/connections?type=supabase`);
  const types = body.data.map((c: { type: string }) => c.type);
  expect(new Set(types)).toEqual(new Set(['supabase']));
});

describe('monitoring', () => {
  const path = `${supabase('conn_demo')}/monitoring`;

  it('adds history to the detail view only', async () => {
    expect((await api(path)).body).not.toHaveProperty('history');
    const detail = await api(`${path}?view=detail&range=7D`);
    expect(detail.body.history).not.toHaveLength(0);
  });

  it('reads an earlier state with asOf', async () => {
    const now = await api(path);
    const before = await api(`${path}?asOf=2026-12-29T16:00:00Z`);
    expect(before.body.score).toBeGreaterThan(now.body.score);
  });

  it('distinguishes unmeasured from zero', async () => {
    const { body } = await api(`${supabase('conn_unmeasured')}/monitoring`);
    expect(body).toMatchObject({ score: null, categoryScores: {} });
  });
});

it('runs a health report from generating to completed', async () => {
  const reports = `${supabase('conn_lifecycle')}/health-reports`;
  const created = await api(reports, { method: 'POST' });
  expect(created).toMatchObject({ status: 202, body: { status: 'generating' } });

  const conflict = await api(reports, { method: 'POST' });
  expect(conflict).toMatchObject({ status: 409, body: { code: 'CONFLICT' } });
  expect((await api(reports)).body.data[0].status).toBe('generating');

  const statuses: string[] = [];
  for (let poll = 0; poll < 3; poll++) {
    const { body } = await api(`${reports}/${created.body.id}`);
    statuses.push(body.status);
  }
  expect(statuses).toEqual(['generating', 'generating', 'completed']);

  const again = await api(reports, { method: 'POST' });
  expect(again.status).toBe(202);
});

describe('OAuth', () => {
  const redirectUri = 'http://127.0.0.1:53682/callback';

  async function authorize(redirect = redirectUri) {
    const discovery = await fetch(
      `${mock.url}/.well-known/oauth-authorization-server`,
    );
    const server = await json(discovery);
    const registration = await fetch(server.registration_endpoint, {
      method: 'POST',
      body: JSON.stringify({ redirect_uris: [redirectUri] }),
    });
    const { client_id: clientId } = await json(registration);
    const verifier = randomBytes(32).toString('base64url');
    const url = new URL(server.authorization_endpoint);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirect,
      scope: 'workspaces:read',
      state: 'state-1',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    }).toString();
    const response = await fetch(url, { redirect: 'manual' });
    return { server, clientId, verifier, response };
  }

  async function exchange(endpoint: string, form: Record<string, string>) {
    const response = await fetch(endpoint, {
      method: 'POST',
      body: new URLSearchParams(form),
    });
    return { status: response.status, body: await json(response) };
  }

  async function codeGrant() {
    const { server, clientId, verifier, response } = await authorize();
    const callback = new URL(response.headers.get('location') ?? '');
    expect(callback.searchParams.get('state')).toBe('state-1');
    return {
      endpoint: server.token_endpoint as string,
      form: {
        grant_type: 'authorization_code',
        code: callback.searchParams.get('code') ?? '',
        client_id: clientId as string,
        redirect_uri: redirectUri,
        code_verifier: verifier,
      },
    };
  }

  it('issues, uses and refreshes a token', async () => {
    const { endpoint, form } = await codeGrant();
    const issued = await exchange(endpoint, form);
    expect(issued.status).toBe(200);
    const { status } = await api('/workspaces', {
      token: issued.body.access_token,
    });
    expect(status).toBe(200);

    const refresh = {
      grant_type: 'refresh_token',
      refresh_token: issued.body.refresh_token,
      client_id: form.client_id,
    };
    expect((await exchange(endpoint, refresh)).status).toBe(200);
    expect((await exchange(endpoint, refresh)).status).toBe(400);
  });

  it('accepts a code only once', async () => {
    const { endpoint, form } = await codeGrant();
    expect((await exchange(endpoint, form)).status).toBe(200);
    expect((await exchange(endpoint, form)).status).toBe(400);
  });

  it('rejects a wrong PKCE verifier', async () => {
    const { endpoint, form } = await codeGrant();
    const result = await exchange(endpoint, { ...form, code_verifier: 'wrong' });
    expect(result).toMatchObject({
      status: 400,
      body: { error: 'invalid_grant' },
    });
  });

  it('never redirects to an unregistered address', async () => {
    const { response } = await authorize('http://127.0.0.1:1/elsewhere');
    expect(response.status).toBe(400);
  });
});
