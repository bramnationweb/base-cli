import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { setup } from './helpers.ts';

const { environment } = setup();
const bin = fileURLToPath(new URL('../bin/dream.js', import.meta.url));

/** Runs the built file as a real process, the way a user would. */
function dream(args: string[], env = {}) {
  return new Promise<{ code: unknown; stdout: string; stderr: string }>((resolve) =>
    execFile(
      process.execPath,
      [bin, ...args],
      { env: { ...process.env, ...environment(env) } },
      (error, stdout, stderr) => resolve({ code: error?.code ?? 0, stdout, stderr }),
    ),
  );
}

it('uses exit codes 0, 1 and 2', async () => {
  const list = ['workspaces', 'list'];
  const [ok, usage, api] = await Promise.all([
    dream(list, { DREAM_TOKEN: 'mock_token' }),
    dream(['workspaces', 'list', '--limit', 'x']),
    dream(list, { DREAM_TOKEN: 'mock_500' }),
  ]);
  expect([ok.code, usage.code, api.code]).toEqual([0, 1, 2]);
  expect(ok.stdout).toContain('ws_demo');
});
