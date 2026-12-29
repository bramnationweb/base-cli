import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Mock, startMock } from '@bramnation/dream-spec/mock';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GitHub } from '../src/github.ts';
import { main } from '../src/main.ts';

let mock: Mock;
let dir: string;
beforeAll(async () => {
  mock = await startMock({ pollsUntilComplete: 1 });
}, 40_000);
afterAll(() => mock?.close());
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dream-action-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

/** Runs the action the way the runner does: inputs in, files and logs out. */
async function runAction(inputs: Record<string, string> = {}) {
  const all: Record<string, string> = {
    token: 'mock_token',
    'workspace-id': 'ws_demo',
    'connection-id': 'conn_demo',
    'api-url': mock.apiUrl,
    ...inputs,
  };
  const files = {
    GITHUB_OUTPUT: join(dir, 'output'),
    GITHUB_STEP_SUMMARY: join(dir, 'summary'),
  };
  const env = Object.fromEntries(
    Object.entries(all).map(([name, value]) => [`INPUT_${name.toUpperCase()}`, value]),
  );
  const log: string[] = [];
  const github = new GitHub({ ...env, ...files }, (line) => log.push(line));
  const code = await main(github, { intervalMs: 5 });

  const read = (path: string) => readFile(path, 'utf8').catch(() => '');
  const outputs = Object.fromEntries(
    [...(await read(files.GITHUB_OUTPUT)).matchAll(/^(.+)<<(end_.+)\n([^]*?)\n\2$/gm)].map(
      ([, name, , value]) => [name, value],
    ),
  );
  return { code, outputs, log, summary: await read(files.GITHUB_STEP_SUMMARY) };
}

describe('monitoring', () => {
  it('fails by default when the score dropped', async () => {
    const { code, outputs, log, summary } = await runAction();
    expect(code).toBe(1);
    expect(outputs).toEqual({
      result: 'failed',
      score: '87',
      'previous-score': '95',
      source: 'monitoring',
      'checked-at': '2026-12-29T17:00:00Z',
      'report-id': '',
    });
    expect(log.at(-1)).toBe(
      '::error title=Dreambase health::The score dropped from 95 to 87.',
    );
    expect(summary).toContain('| **Overall** | 95 | 87 | -8 |');
    expect(summary).toContain('| security | 100 | 75 | -25 |');
    expect(summary).toContain('| critical | RLS is off on public.events |');
  });

  it.each([
    ['80', 0, 'passed'],
    ['87', 0, 'passed'],
    ['90', 1, 'failed'],
    ['80, regression', 1, 'failed'],
    ['none', 0, 'passed'],
  ])('fail-on "%s" exits %i', async (failOn, code, result) => {
    const run = await runAction({ 'fail-on': failOn });
    expect(run.code).toBe(code);
    expect(run.outputs.result).toBe(result);
  });

  it('does not treat an unmeasured project as a failure', async () => {
    const inputs = {
      'connection-id': 'conn_unmeasured',
      source: 'monitoring',
      'fail-on': '80',
    };
    const warned = await runAction(inputs);
    expect(warned.code).toBe(0);
    expect(warned.outputs).toMatchObject({ result: 'inconclusive', score: '' });
    expect(warned.log.at(-1)).toMatch(/^::warning/);

    const strict = await runAction({ ...inputs, 'on-inconclusive': 'fail' });
    expect(strict.code).toBe(1);
  });
});

describe('health reports', () => {
  it('compares a new report with the previous one', async () => {
    const { code, outputs } = await runAction({
      source: 'health-report',
      'connection-id': 'conn_fresh',
    });
    expect(code).toBe(1);
    expect(outputs).toMatchObject({
      source: 'health-report',
      score: '68',
      'previous-score': '82',
      'report-id': 'hr_demo',
    });
  });

  it('starts its own report if an older one is still running', async () => {
    const url = `${mock.apiUrl}/workspaces/ws_demo/connections/supabase/conn_busy/health-reports`;
    await fetch(url, { method: 'POST', headers: { authorization: 'Bearer x' } });
    const { outputs, log, summary } = await runAction({
      source: 'health-report',
      'connection-id': 'conn_busy',
    });
    expect(log.join('\n')).toContain('already running');
    expect(outputs.score).toBe('68');
    expect(summary).not.toContain('Another report kept running');
  });

  it('is the fallback when monitoring has no score', async () => {
    const { outputs, summary } = await runAction({
      'connection-id': 'conn_unmeasured',
    });
    // The mock's report for this project has grade 0, which is not a score.
    expect(outputs).toMatchObject({
      result: 'inconclusive',
      source: 'health-report',
      score: '',
    });
    expect(summary).toContain('Monitoring had no score');
  });
});

describe('problems', () => {
  it.each([
    [{ token: '' }, 'pull requests from forks'],
    [{ 'fail-on': '101' }, 'Use a score from 0 to 100'],
    [{ 'fail-on': 'none, 80' }, 'Use a score from 0 to 100'],
    [{ source: 'magic' }, 'Use auto or monitoring or health-report'],
    [{ 'baseline-hours': '-1' }, 'Use a number above 0'],
    [{ token: 'mock_401' }, 'Update the secret'],
    [{ token: 'mock_403' }, 'health-reports:read'],
    [{ token: 'mock_404' }, 'Check workspace-id and connection-id'],
    [{ 'api-url': 'http://example.com' }, 'Invalid API URL'],
  ])('%o fails with a useful message', async (inputs, message) => {
    const { code, log } = await runAction(inputs);
    expect(code).toBe(1);
    expect(log.at(-1)).toMatch(/^::error/);
    expect(log.at(-1)).toContain(message);
  });

  it('masks the token and never prints it otherwise', async () => {
    const { log, summary } = await runAction({ token: 'very-secret' });
    expect(log[0]).toBe('::add-mask::very-secret');
    expect(log.slice(1).join() + summary).not.toContain('very-secret');
  });
});
