/**
 * Records docs/demo.svg by running real commands against the mock server. With
 * --check, writes nothing and fails if the recording is out of date.
 *
 * The output is what the CLI printed, except for two things that change on
 * every run: the login address is cut short, and the temporary config folder is
 * shown as the default one. Pauses and typing speed are made up.
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMock } from '@bramnation/dream-spec/mock';
import { run } from '../src/run.ts';
import { renderTerminal, type Scene } from './terminal-svg.ts';

const COMMANDS: { argv: string; token?: string }[] = [
  { argv: 'login' },
  { argv: 'health status --workspace ws_demo --connection conn_demo' },
  { argv: 'health status', token: 'mock_403' },
];

const outfile = fileURLToPath(new URL('../../docs/demo.svg', import.meta.url));

const svg = renderTerminal(await record());
if (!process.argv.includes('--check')) {
  await writeFile(outfile, svg);
} else if ((await readFile(outfile, 'utf8').catch(() => '')) !== svg) {
  console.error('docs/demo.svg is out of date. Run: pnpm demo');
  process.exitCode = 1;
}

async function record(): Promise<Scene[]> {
  const dir = await mkdtemp(join(tmpdir(), 'dream-demo-'));
  const mock = await startMock();
  try {
    const scenes: Scene[] = [];
    for (const { argv, token } of COMMANDS) {
      let output = '';
      const stream = {
        isTTY: true,
        write: (text: string) => void (output += text),
      };
      await run(argv.split(' '), {
        env: {
          DREAM_API_URL: mock.apiUrl,
          DREAM_CONFIG_DIR: dir,
          DREAM_CREDENTIAL_STORE: 'file',
          ...(token && { DREAM_TOKEN: token }),
        },
        stdout: stream,
        stderr: stream,
        // The mock approves every login, so following the link is enough.
        openBrowser: (url) => void fetch(url),
      });
      scenes.push({
        command: `${token ? `DREAM_TOKEN=${token} ` : ''}dream ${argv}`,
        output: output
          .replaceAll(mock.url, 'http://127.0.0.1:4010')
          .replace(/\?response_type=[^\s\u001B]+/, '?…')
          .replaceAll(dir, '~/.config/dream'),
      });
    }
    return scenes;
  } finally {
    await mock.close();
    await rm(dir, { recursive: true, force: true });
  }
}
