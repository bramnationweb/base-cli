import type { Command } from 'commander';
import { describe, expect, it } from 'vitest';
import { buildProgram } from '../src/run.ts';
import { setup } from './helpers.ts';

const { dream, dreamWithoutToken, path, readJson, writeFile } = setup();
const DEMO = '-w ws_demo -c conn_demo';

describe('every command', () => {
  const quiet = { write() {} };
  const program = buildProgram({
    env: {},
    stdout: quiet,
    stderr: quiet,
    openBrowser() {},
  });
  const walk = (command: Command, parents: string[] = []): string[] => {
    const names = command.parent ? [...parents, command.name()] : parents;
    return [
      names.join(' '),
      ...command.commands.flatMap((child) => walk(child, names)),
    ];
  };

  it.each(walk(program))('"dream %s" has examples in --help', async (name) => {
    const { code, stdout } = await dreamWithoutToken(`${name} --help`);
    expect(code).toBe(0);
    expect(stdout).toContain('Examples:\n  $ dream');
    expect(stdout).toContain('--json');
  });

  it.each([
    'whoami',
    'workspaces list',
    'connections list -w ws_demo',
    'dashboards list -w ws_demo',
    'datasets list -w ws_demo',
    'datasets get ds_signups -w ws_demo',
    'datasets refresh ds_signups -w ws_demo',
    `health status ${DEMO}`,
    `health run ${DEMO}`,
    `health list ${DEMO}`,
    `health get hr_demo ${DEMO}`,
  ])('"dream %s --json" prints only JSON', async (command) => {
    const { code, stdout } = await dream(`${command} --json`);
    expect(code).toBe(0);
    expect(() => JSON.parse(stdout)).not.toThrow();
  });
});

describe('lists', () => {
  it('prints a table', async () => {
    const { stdout } = await dream('datasets list -w ws_demo');
    expect(stdout).toBe(
      [
        'ID          NAME                       ROWS  COLUMNS  EXPIRES',
        'ds_signups  daily_signups               365        2  never',
        'ds_mrr      monthly_recurring_revenue    24        2  never',
        'ds_scratch  churn_exploration           118        2  2027-01-04T09:00:00Z',
        '',
      ].join('\n'),
    );
  });

  it('stops at --limit', async () => {
    const { stdout } = await dream('datasets list -w ws_demo --limit 1 --json');
    expect(JSON.parse(stdout)).toHaveLength(1);
  });

  it('filters connections', async () => {
    const { stdout } = await dream('connections list -w ws_demo --type supabase');
    expect(stdout).not.toContain('conn_stripe');
  });
});

describe('choosing a workspace and connection', () => {
  it('asks when there are several, and lists them', async () => {
    const workspace = await dream('datasets list');
    expect(workspace.code).toBe(1);
    expect(workspace.stderr).toContain('ws_demo (Acme Demo), ws_sandbox');

    const connection = await dream('health status -w ws_demo');
    expect(connection.code).toBe(1);
    expect(connection.stderr).toContain('conn_demo (acme-production)');
    expect(connection.stderr).not.toContain('conn_stripe');
  });

  it('remembers the last ones used', async () => {
    await dream(`health status ${DEMO}`);
    const { code, stdout } = await dream('health status');
    expect(code).toBe(0);
    expect(stdout).toContain('Health of conn_demo in ws_demo');
  });

  it('does not carry a connection into another workspace', async () => {
    await dream(`health status ${DEMO}`);
    const { code, stderr } = await dream('health status -w ws_sandbox');
    expect(code).toBe(1);
    expect(stderr).toContain('Which connection?');
  });

  it('does not remember a value that failed', async () => {
    await dream('datasets list -w typo', { env: { DREAM_TOKEN: 'mock_404' } });
    expect((await dream('datasets list')).stderr).toContain('Which workspace?');
  });

  it('puts flags before variables before memory, and keeps variables out of memory', async () => {
    const env = { DREAM_WORKSPACE: 'ws_env', DREAM_CONNECTION: 'conn_env' };
    await dream(`health status ${DEMO}`);
    const fromEnv = await dream('health status', { env });
    expect(fromEnv.stdout).toContain('Health of conn_env in ws_env');
    const fromFlag = await dream('health status -c conn_flag', { env });
    expect(fromFlag.stdout).toContain('Health of conn_flag in ws_env');
    const remembered = await dream('health status');
    expect(remembered.stdout).toContain('Health of conn_demo in ws_demo');
  });

  it('explains a damaged settings file', async () => {
    await writeFile('config.json', '{ nope');
    const { code, stderr } = await dream('datasets list');
    expect(code).toBe(1);
    expect(stderr).toContain(path('config.json'));
  });
});

describe('health status', () => {
  it('shows the score, categories and findings', async () => {
    const { stdout } = await dream(`health status ${DEMO}`);
    expect(stdout).toContain('Score    87/100 (B)');
    expect(stdout).toMatch(/security +75/);
    expect(stdout).toMatch(/critical +security +RLS is off on public\.events/);
    expect(stdout).not.toContain('2026-12-28');
  });

  it('adds history on request', async () => {
    const { stdout } = await dream(`health status ${DEMO} --history 7D`);
    expect(stdout).toMatch(/2026-12-28T16:00:00Z +95/);
  });

  it('looks back with --as-of', async () => {
    const { stdout } = await dream(`health status ${DEMO} --as-of 2026-12-29`);
    expect(stdout).toContain('Score    95/100 (A)');
  });

  it('never shows an unmeasured project as zero', async () => {
    const { stdout } = await dream('health status -w ws_demo -c conn_unmeasured');
    expect(stdout).toContain('Score    not measured yet');
    expect(stdout).toMatch(/security +not measured/);
    expect(stdout).not.toMatch(/\b0\b/);
  });
});

describe('legacy health reports', () => {
  it('starts a report without waiting', async () => {
    const { code, stdout, stderr } = await dream('health run -w ws_demo -c conn_a');
    expect(code).toBe(0);
    expect(stdout).toContain('generating');
    expect(stderr).toContain('dream health get hr_demo');
  });

  it('waits for the result', async () => {
    const { code, stdout, stderr } = await dream(
      'health run -w ws_demo -c conn_b --wait --interval 0.01',
    );
    expect(code).toBe(0);
    expect(stdout).toContain('Grade   68');
    expect(stdout).toMatch(/high +Enable RLS/);
    expect(stderr).toContain('legacy');
  });

  it('follows a report that is already running', async () => {
    await dream('health run -w ws_demo -c conn_c');
    const { code, stdout, stderr } = await dream(
      'health run -w ws_demo -c conn_c --wait --interval 0.01',
    );
    expect(code).toBe(0);
    expect(stderr).toContain('already running');
    expect(stdout).toContain('completed');
  });

  it('gives up after --timeout, and says how to check later', async () => {
    const { code, stderr } = await dream(
      'health run -w ws_demo -c conn_d --wait --interval 0.05 --timeout 0.01',
    );
    expect(code).toBe(2);
    expect(stderr).toContain('not ready after 0.01s');
    expect(stderr).toContain('dream health get hr_demo');
  });

  it('shows a grade of 0 as not measured', async () => {
    const { stdout } = await dream('health get hr_demo -w ws_demo -c conn_unmeasured');
    expect(stdout).toContain('Grade   not measured');
  });
});

describe('errors', () => {
  it.each([
    [400, 'rejected the request', '--help'],
    [401, 'did not accept your token', 'DREAM_TOKEN'],
    [403, "don't have access", 'health-reports:read'],
    [404, 'could not find that', 'dream connections list'],
    [429, 'limiting how often', 'Wait a minute'],
    [500, 'had a problem', 'Try again'],
  ])('explains a %i and what to do', async (status, what, next) => {
    const { code, stdout, stderr } = await dream(`health status ${DEMO}`, {
      env: { DREAM_TOKEN: `mock_${status}` },
    });
    expect(code).toBe(2);
    expect(stdout).toBe('');
    expect(stderr).toContain(what);
    expect(stderr).toContain(next);
  });

  it('prints errors as JSON with --json', async () => {
    const { code, stderr } = await dream(`health status ${DEMO} --json`, {
      env: { DREAM_TOKEN: 'mock_403' },
    });
    expect(code).toBe(2);
    expect(JSON.parse(stderr).error).toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
      exitCode: 2,
      next: expect.any(String),
    });
  });

  it('warns that a failed write may have started', async () => {
    const down = { DREAM_API_URL: 'http://127.0.0.1:9/v1' };
    const dropped = await dream('datasets refresh ds -w ws', { env: down });
    expect(dropped.code).toBe(2);
    expect(dropped.stderr).toContain('may still have reached Dreambase');

    const read = await dream('datasets get ds -w ws', { env: down });
    expect(read.stderr).toContain('Could not reach 127.0.0.1:9');
    expect(read.stderr).not.toContain('may still');
  });

  it.each([
    ['datasets get', 'missing required argument'],
    ['datasets list --limit 0', 'whole number above 0'],
    ['health status --history 1Y', '7D, 30D, 90D'],
    ['health status --as-of someday', 'Use a date'],
    ['workspace', 'Did you mean workspaces?'],
    ['workspaces list --jsno', 'Did you mean --json?'],
  ])('"dream %s" is a usage error', async (command, message) => {
    const { code, stderr } = await dream(command);
    expect(code).toBe(1);
    expect(stderr).toContain(message);
  });

  it('refuses to use an insecure API address', async () => {
    const { code, stderr } = await dream('workspaces list', {
      env: { DREAM_API_URL: 'http://api.example.com' },
    });
    expect(code).toBe(1);
    expect(stderr).toContain('DREAM_API_URL');
  });
});

describe('color', () => {
  const ESCAPE = '\u001B[';

  it('is used only on a terminal, and never with NO_COLOR', async () => {
    const command = `health status ${DEMO}`;
    expect((await dream(command, { tty: true })).stdout).toContain(ESCAPE);
    expect((await dream(command)).stdout).not.toContain(ESCAPE);
    const env = { NO_COLOR: '1' };
    expect((await dream(command, { tty: true, env })).stdout).not.toContain(ESCAPE);
  });

  it('draws no progress line when output is piped', async () => {
    const { stderr } = await dream('datasets refresh ds_signups -w ws_demo');
    expect(stderr).not.toContain('\r');
  });
});

it('saves settings for each API address separately', async () => {
  await dream(`health status ${DEMO}`);
  expect(Object.keys(await readJson('config.json'))).toEqual([
    expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+\/v1$/),
  ]);
});
