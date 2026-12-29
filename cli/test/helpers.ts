import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Mock, startMock } from '@bramnation/dream-spec/mock';
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest';
import type { Io } from '../src/io.ts';
import { run } from '../src/run.ts';

export interface Result {
  code: number;
  stdout: string;
  stderr: string;
}

interface Options {
  env?: Io['env'];
  tty?: boolean;
  /** Defaults to approving the login, like a user who clicks "Allow". */
  openBrowser?: (url: string) => void;
}

/**
 * Runs the CLI in this process against the mock API. Each test gets an empty
 * config folder, and never touches the real one or the system keychain.
 */
export function setup() {
  let mock: Mock;
  let dir: string;

  beforeAll(async () => {
    mock = await startMock({ pollsUntilComplete: 2 });
  }, 40_000);
  afterAll(() => mock?.close());
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'dream-test-'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const environment = (env: Io['env'] = {}) => ({
    DREAM_API_URL: mock.apiUrl,
    DREAM_CONFIG_DIR: dir,
    DREAM_CREDENTIAL_STORE: 'file',
    ...env,
  });

  async function dream(argv: string, options: Options = {}): Promise<Result> {
    const written = { stdout: '', stderr: '' };
    const stream = (name: keyof typeof written) => ({
      isTTY: options.tty ?? false,
      write: (text: string) => void (written[name] += text),
    });
    const code = await run(argv.split(' ').filter(Boolean), {
      env: environment(options.env),
      stdout: stream('stdout'),
      stderr: stream('stderr'),
      openBrowser: options.openBrowser ?? ((url) => void fetch(url)),
    });
    return { code, ...written };
  }

  return {
    /** Runs a command with a token already set. */
    dream: (argv: string, { env, ...rest }: Options = {}) =>
      dream(argv, { env: { DREAM_TOKEN: 'mock_token', ...env }, ...rest }),
    /** Runs a command with only a saved login, if there is one. */
    dreamWithoutToken: dream,
    environment,
    path: (name: string) => join(dir, name),
    readJson: async (name: string) =>
      JSON.parse(await readFile(join(dir, name), 'utf8')),
    writeFile: (name: string, text: string) => writeFile(join(dir, name), text),
  };
}
