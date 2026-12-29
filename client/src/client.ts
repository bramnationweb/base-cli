import { setTimeout as sleep } from 'node:timers/promises';
import createFetchClient from 'openapi-fetch';
import {
  DreamApiError,
  DreamError,
  DreamNetworkError,
  DreamResponseError,
  type OperationId,
} from './errors.ts';
import type { components, operations, paths } from './generated/schema.ts';
import { operationScopes } from './generated/scopes.ts';
import { paginate } from './pagination.ts';

type Schemas = components['schemas'];
export type Workspace = Schemas['Workspace'];
export type Dashboard = Schemas['Dashboard'];
export type Connection = Schemas['Connection'];
export type Dataset = Schemas['Dataset'];
export type Monitoring = Schemas['Monitoring'];
export type Finding = Schemas['Finding'];
export type HealthReport = Schemas['HealthReport'];

type Query<Id extends keyof operations> = NonNullable<
  operations[Id]['parameters']['query']
>;
export type MonitoringQuery = Query<'getSupabaseMonitoring'>;

export interface ListOptions {
  /** Items per request, not in total. Use `collect(items, max)` for a total. */
  pageSize?: number;
}

export interface DreamClientOptions {
  /** An access token, or a function that returns a current one. */
  token: string | (() => string | Promise<string>);
  baseUrl?: string;
  /** Per attempt, in milliseconds. */
  timeoutMs?: number;
  /** For tests. */
  fetch?: (request: Request) => Promise<Response>;
}

export const DEFAULT_BASE_URL = 'https://api.dreambase.com/v1';
const RETRY_DELAY_MS = 250;

export type DreamClient = ReturnType<typeof createDreamClient>;

export function createDreamClient(options: DreamClientOptions) {
  const {
    token,
    baseUrl = DEFAULT_BASE_URL,
    timeoutMs = 30_000,
    fetch: send = fetch,
  } = options;
  assertSafeUrl(baseUrl);

  const http = createFetchClient<paths>({
    baseUrl,
    headers: { 'user-agent': 'dream-client/0.1.0 (unofficial)' },
    fetch: attempt,
  });
  http.use({
    async onRequest({ request }) {
      const value = typeof token === 'string' ? token : await callToken(token);
      request.headers.set('authorization', `Bearer ${value}`);
      return request;
    },
  });

  /**
   * Reads are retried once after a network failure or a 5xx. Writes never are:
   * a dataset refresh can cost money or change other systems, and Dreambase's
   * docs say not to retry one blindly.
   */
  async function attempt(request: Request): Promise<Response> {
    const once = (attempted: Request) =>
      send(
        new Request(attempted, {
          signal: AbortSignal.any([
            attempted.signal,
            AbortSignal.timeout(timeoutMs),
          ]),
        }),
      );
    if (request.method !== 'GET') return once(request);

    try {
      const response = await once(request.clone());
      if (response.status < 500) return response;
      await response.body?.cancel();
    } catch (error) {
      // A second full timeout would double the wait for little gain.
      if (isTimeout(error)) throw error;
    }
    await sleep(RETRY_DELAY_MS);
    return once(request);
  }

  /** Turns openapi-fetch's result into a value or one of our errors. */
  async function run<T>(
    operation: OperationId,
    call: () => Promise<{ data?: T; error?: unknown; response: Response }>,
    { write = false } = {},
  ): Promise<T> {
    let result;
    try {
      result = await call();
    } catch (error) {
      if (error instanceof TokenFailure) throw error.cause;
      if (error instanceof SyntaxError) {
        throw new DreamResponseError(operation, 'the body is not JSON', error);
      }
      const timedOut = isTimeout(error);
      const host = new URL(baseUrl).host;
      throw new DreamNetworkError(
        timedOut
          ? `${host} did not answer within ${timeoutMs / 1000}s`
          : `Could not reach ${host}`,
        { cause: error, operation, timedOut, mayHaveSucceeded: write },
      );
    }

    const { data, error, response } = result;
    if (!response.ok) throw apiError(operation, response, error);
    if (typeof data !== 'object' || data === null) {
      throw new DreamResponseError(operation, 'expected a JSON object');
    }
    return data;
  }

  const supabase = (workspace_id: string, connection_id: string) => ({
    workspace_id,
    connection_id,
  });
  const pageQuery = (cursor?: string, limit?: number) => ({
    ...(cursor !== undefined && { cursor }),
    ...(limit !== undefined && { limit }),
  });

  return {
    workspaces: {
      list: ({ pageSize }: ListOptions = {}) =>
        paginate('listWorkspaces', (cursor) =>
          run('listWorkspaces', () =>
            http.GET('/workspaces', {
              params: { query: pageQuery(cursor, pageSize) },
            }),
          ),
        ),
    },

    dashboards: {
      list: (workspaceId: string, { pageSize }: ListOptions = {}) =>
        paginate('listDashboards', (cursor) =>
          run('listDashboards', () =>
            http.GET('/workspaces/{workspace_id}/dashboards', {
              params: {
                path: { workspace_id: workspaceId },
                query: pageQuery(cursor, pageSize),
              },
            }),
          ),
        ),
    },

    connections: {
      list: (
        workspaceId: string,
        { pageSize, type }: ListOptions & { type?: string } = {},
      ) =>
        paginate('listConnections', (cursor) =>
          run('listConnections', () =>
            http.GET('/workspaces/{workspace_id}/connections', {
              params: {
                path: { workspace_id: workspaceId },
                query: {
                  ...pageQuery(cursor, pageSize),
                  ...(type !== undefined && { type }),
                },
              },
            }),
          ),
        ),
    },

    datasets: {
      list: (workspaceId: string, { pageSize }: ListOptions = {}) =>
        paginate('listDatasets', (cursor) =>
          run('listDatasets', () =>
            http.GET('/workspaces/{workspace_id}/datasets', {
              params: {
                path: { workspace_id: workspaceId },
                query: pageQuery(cursor, pageSize),
              },
            }),
          ),
        ),
      get: (workspaceId: string, datasetId: string): Promise<Dataset> =>
        run('getDataset', () =>
          http.GET('/workspaces/{workspace_id}/datasets/{dataset_id}', {
            params: {
              path: { workspace_id: workspaceId, dataset_id: datasetId },
            },
          }),
        ),
      /** Re-runs the real source, which may cost money or have side effects. */
      refresh: (workspaceId: string, datasetId: string): Promise<Dataset> =>
        run(
          'refreshDataset',
          () =>
            http.POST(
              '/workspaces/{workspace_id}/datasets/{dataset_id}/refresh',
              {
                params: {
                  path: { workspace_id: workspaceId, dataset_id: datasetId },
                },
              },
            ),
          { write: true },
        ),
    },

    monitoring: {
      /** Reads the latest stored check. It does not start a new one. */
      get: (
        workspaceId: string,
        connectionId: string,
        query: MonitoringQuery = {},
      ): Promise<Monitoring> =>
        run('getSupabaseMonitoring', () =>
          http.GET(
            '/workspaces/{workspace_id}/connections/supabase/{connection_id}/monitoring',
            { params: { path: supabase(workspaceId, connectionId), query } },
          ),
        ),
    },

    /** @deprecated Replaced by monitoring; see docs/open-questions.md. */
    healthReports: {
      create: (
        workspaceId: string,
        connectionId: string,
      ): Promise<HealthReport> =>
        run(
          'createHealthReport',
          () =>
            http.POST(
              '/workspaces/{workspace_id}/connections/supabase/{connection_id}/health-reports',
              { params: { path: supabase(workspaceId, connectionId) } },
            ),
          { write: true },
        ),
      list: (
        workspaceId: string,
        connectionId: string,
        { pageSize }: ListOptions = {},
      ) =>
        paginate('listHealthReports', (cursor) =>
          run('listHealthReports', () =>
            http.GET(
              '/workspaces/{workspace_id}/connections/supabase/{connection_id}/health-reports',
              {
                params: {
                  path: supabase(workspaceId, connectionId),
                  query: pageQuery(cursor, pageSize),
                },
              },
            ),
          ),
        ),
      get: (
        workspaceId: string,
        connectionId: string,
        reportId: string,
      ): Promise<HealthReport> =>
        run('getHealthReport', () =>
          http.GET(
            '/workspaces/{workspace_id}/connections/supabase/{connection_id}/health-reports/{report_id}',
            {
              params: {
                path: {
                  ...supabase(workspaceId, connectionId),
                  report_id: reportId,
                },
              },
            },
          ),
        ),
    },
  };
}

function apiError(operation: OperationId, response: Response, body: unknown) {
  const envelope = (
    typeof body === 'object' && body !== null ? body : {}
  ) as Record<string, unknown>;
  const { error, code, details } = envelope;
  return new DreamApiError(
    typeof error === 'string' && error
      ? error
      : `The API answered with HTTP ${response.status}`,
    {
      status: response.status,
      code: typeof code === 'string' ? code : undefined,
      details,
      operation,
      requiredScopes: operationScopes[operation],
    },
  );
}

/** Marks an error from the caller's token function, to rethrow it unchanged. */
class TokenFailure extends Error {}

async function callToken(token: () => string | Promise<string>) {
  try {
    return await token();
  } catch (cause) {
    throw new TokenFailure('The token function failed', { cause });
  }
}

/** Tokens must not travel unencrypted, except to this machine. */
function assertSafeUrl(baseUrl: string) {
  const url = URL.canParse(baseUrl) ? new URL(baseUrl) : undefined;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(
    url?.hostname ?? '',
  );
  if (url?.protocol === 'https:' || (url?.protocol === 'http:' && local)) {
    return;
  }
  throw new DreamError(
    `Invalid API URL "${baseUrl}". Use https://, or http:// for localhost.`,
  );
}

function isTimeout(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'TimeoutError';
}
