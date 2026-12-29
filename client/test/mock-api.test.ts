import { startMock, type Mock } from '@bramnation/dream-spec/mock';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { collect, createDreamClient, DreamApiError } from '../src/index.ts';

let mock: Mock;
beforeAll(async () => {
  mock = await startMock({ pollsUntilComplete: 1 });
}, 40_000);
afterAll(() => mock?.close());

const connect = (token = 'mock_token') =>
  createDreamClient({ token, baseUrl: mock.apiUrl });

describe('lists', () => {
  it('follows cursors across pages', async () => {
    const datasets = await collect(connect().datasets.list('ws_demo'));
    expect(datasets.map((dataset) => dataset.id)).toEqual([
      'ds_signups',
      'ds_mrr',
      'ds_scratch',
    ]);
  });

  it('reads the single-page lists', async () => {
    const client = connect();
    const [workspaces, dashboards, connections] = await Promise.all([
      collect(client.workspaces.list()),
      collect(client.dashboards.list('ws_demo')),
      collect(client.connections.list('ws_demo', { type: 'supabase' })),
    ]);
    expect(workspaces).toHaveLength(2);
    expect(dashboards).toHaveLength(2);
    expect(connections).toHaveLength(2);
  });
});

it('gets and refreshes a dataset', async () => {
  const { datasets } = connect();
  const before = await datasets.get('ws_demo', 'ds_signups');
  const after = await datasets.refresh('ws_demo', 'ds_signups');
  expect(before.columns?.[1]?.profile).toBeDefined();
  expect(after.rowCount).toBeGreaterThan(before.rowCount ?? 0);
});

it('reads monitoring, with and without history', async () => {
  const { monitoring } = connect();
  const summary = await monitoring.get('ws_demo', 'conn_demo');
  expect(summary).toMatchObject({ score: 87, grade: 'B' });
  expect(summary.history).toBeUndefined();

  const detail = await monitoring.get('ws_demo', 'conn_demo', {
    view: 'detail',
    range: '7D',
  });
  expect(detail.history).not.toHaveLength(0);
});

it('creates, polls and lists legacy health reports', async () => {
  const { healthReports } = connect();
  const report = await healthReports.create('ws_demo', 'conn_demo');
  const poll = () => healthReports.get('ws_demo', 'conn_demo', report.id);
  expect((await poll()).status).toBe('generating');
  expect((await poll()).status).toBe('completed');
  const all = await collect(healthReports.list('ws_demo', 'conn_demo'));
  expect(all).toHaveLength(2);
});

describe('API errors', () => {
  it.each([
    [401, 'UNAUTHENTICATED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [429, 'RATE_LIMITED'],
    [500, 'INTERNAL_ERROR'],
  ])('maps %i to a typed %s error', async (status, code) => {
    const request = connect(`mock_${status}`).datasets.get('ws_demo', 'ds_x');
    await expect(request).rejects.toBeInstanceOf(DreamApiError);
    await expect(request).rejects.toMatchObject({ status, code });
  });

  it('names every scope a write needs', async () => {
    const request = connect('mock_403').datasets.refresh('ws_demo', 'ds_x');
    await expect(request).rejects.toMatchObject({
      operation: 'refreshDataset',
      requiredScopes: ['datasets:read', 'datasets:write'],
    });
  });

  it('reports a conflict while a report is generating', async () => {
    const { healthReports } = connect();
    await healthReports.create('ws_demo', 'conn_busy');
    await expect(
      healthReports.create('ws_demo', 'conn_busy'),
    ).rejects.toMatchObject({ status: 409, code: 'CONFLICT' });
  });
});
