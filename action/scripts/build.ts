/**
 * Bundles the action into dist/index.js. With --check, writes nothing and fails
 * if the committed bundle is out of date.
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const check = process.argv.includes('--check');
const outfile = fileURLToPath(new URL('../dist/index.js', import.meta.url));

const { outputFiles } = await build({
  absWorkingDir: fileURLToPath(new URL('..', import.meta.url)),
  entryPoints: ['src/index.ts'],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  logLevel: 'warning',
  write: !check,
});

if (check) {
  const committed = await readFile(outfile, 'utf8').catch(() => '');
  if (committed !== outputFiles?.[0]?.text) {
    console.error('action/dist is out of date. Run: pnpm build');
    process.exitCode = 1;
  }
}
