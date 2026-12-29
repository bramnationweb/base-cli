import { stat } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

const { dream, dreamWithoutToken, path, readJson, writeFile } = setup();

async function editCredential(change: (credential: any) => void) {
  const all = await readJson('credentials.json');
  for (const credential of Object.values(all)) change(credential);
  await writeFile('credentials.json', JSON.stringify(all));
}

describe('login', () => {
  it('logs in, and later commands use the login', async () => {
    const login = await dreamWithoutToken('login');
    expect(login).toMatchObject({ code: 0 });
    expect(login.stdout).toContain('Logged in.');

    const list = await dreamWithoutToken('workspaces list');
    expect(list).toMatchObject({ code: 0 });
    expect(list.stdout).toContain('ws_demo');
  });

  it('never prints a token', async () => {
    const outputs = [
      await dreamWithoutToken('login --json'),
      await dreamWithoutToken('whoami --json'),
      await dreamWithoutToken('whoami'),
      await dream('whoami', { env: { DREAM_TOKEN: 'very-secret' } }),
      await dream('datasets get x', { env: { DREAM_TOKEN: 'mock_401' } }),
    ];
    const printed = outputs.map((o) => o.stdout + o.stderr).join('');
    const [saved] = Object.values<any>(await readJson('credentials.json'));
    for (const secret of [
      saved.accessToken,
      saved.refreshToken,
      'very-secret',
      'mock_401',
    ]) {
      expect(printed).not.toContain(secret);
    }
  });

  it('keeps the login private to its owner', async () => {
    await dreamWithoutToken('login');
    const { mode } = await stat(path('credentials.json'));
    expect(mode & 0o777).toBe(0o600);
  });

  it('--no-browser only prints the address', async () => {
    let opened = false;
    const result = await dreamWithoutToken('login --no-browser --timeout 0.05', {
      openBrowser: () => (opened = true),
    });
    expect(opened).toBe(false);
    expect(result.stderr).toContain('/oauth/authorize?');
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('Nobody finished logging in');
  });

  it('ignores a callback from a different login', async () => {
    const statuses: number[] = [];
    const result = await dreamWithoutToken('login', {
      openBrowser: async (address) => {
        const callback = new URL(address).searchParams.get('redirect_uri');
        const forged = await fetch(`${callback}?code=stolen&state=wrong`);
        statuses.push(forged.status);
        const real = await fetch(address);
        statuses.push(real.status);
      },
    });
    expect(statuses[0]).toBe(400);
    expect(result.code).toBe(0);
  });

  it('explains a refusal', async () => {
    const result = await dreamWithoutToken('login', {
      openBrowser: (address) => {
        const { searchParams } = new URL(address);
        const callback = new URL(searchParams.get('redirect_uri')!);
        callback.searchParams.set('state', searchParams.get('state')!);
        callback.searchParams.set('error', 'access_denied');
        void fetch(callback);
      },
    });
    expect(result.code).toBe(2);
    expect(result.stderr).toContain('Login was not approved');
    expect(result.stderr).toContain('access_denied');
  });
});

describe('expired logins', () => {
  const expire = (credential: any) =>
    (credential.expiresAt = '2020-01-01T00:00:00Z');

  it('renews the token and saves the new one', async () => {
    await dreamWithoutToken('login');
    const [before] = Object.values<any>(await readJson('credentials.json'));
    await editCredential(expire);

    expect((await dreamWithoutToken('workspaces list')).code).toBe(0);
    const [after] = Object.values<any>(await readJson('credentials.json'));
    expect(after.accessToken).not.toBe(before.accessToken);
    expect(after.refreshToken).not.toBe(before.refreshToken);
  });

  it('asks for a new login when it cannot be renewed', async () => {
    await dreamWithoutToken('login');
    await editCredential((credential) => {
      expire(credential);
      credential.refreshToken = 'revoked';
    });
    const result = await dreamWithoutToken('workspaces list');
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('Your login has expired.');
    expect(result.stderr).toContain('dream login');
  });
});

describe('logout', () => {
  it('deletes the login', async () => {
    await dreamWithoutToken('login');
    expect((await dreamWithoutToken('logout')).stdout).toBe('Logged out.\n');
    expect(await readJson('credentials.json')).toEqual({});

    const after = await dreamWithoutToken('workspaces list');
    expect(after.code).toBe(1);
    expect(after.stderr).toContain('You are not logged in.');
  });

  it('is fine when already logged out', async () => {
    const result = await dreamWithoutToken('logout');
    expect(result).toMatchObject({ code: 0, stdout: 'You were not logged in.\n' });
  });
});

describe('whoami', () => {
  it('shows scopes and expiry for a login', async () => {
    await dreamWithoutToken('login');
    const { stdout } = await dreamWithoutToken('whoami --json');
    expect(JSON.parse(stdout)).toMatchObject({
      source: 'login',
      scopes: expect.arrayContaining(['health-reports:read']),
      expiresAt: expect.any(String),
      workspaces: [{ id: 'ws_demo' }, { id: 'ws_sandbox' }],
    });
  });

  it('says what it cannot know about DREAM_TOKEN', async () => {
    const { stdout } = await dream('whoami --json');
    expect(JSON.parse(stdout)).toMatchObject({
      source: 'environment',
      scopes: null,
      expiresAt: null,
    });
  });
});

it('prefers DREAM_TOKEN over a saved login', async () => {
  await dreamWithoutToken('login');
  const result = await dream('workspaces list', {
    env: { DREAM_TOKEN: 'mock_401' },
  });
  expect(result.code).toBe(2);
  expect(result.stderr).toContain('Set DREAM_TOKEN to a current token');
});

it('names the scope a login is missing', async () => {
  await dreamWithoutToken('login');
  await editCredential((credential) => {
    credential.scopes = ['workspaces:read'];
    credential.accessToken = 'mock_403';
  });
  const result = await dreamWithoutToken('datasets refresh ds_signups -w ws_demo');
  expect(result.code).toBe(2);
  expect(result.stderr).toContain(
    'Your login is missing datasets:read and datasets:write.',
  );
});
