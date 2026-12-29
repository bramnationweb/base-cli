import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

it('the provenance rule reports everything without a declared origin', () => {
  const { stdout } = spawnSync(
    'redocly',
    ['lint', 'test/fixtures/undeclared.yaml', '--format=json'],
    { cwd: root, encoding: 'utf8' },
  );
  const { problems } = JSON.parse(stdout) as {
    problems: { ruleId: string; message: string }[];
  };
  const messages = problems
    .filter((problem) => problem.ruleId === 'provenance/declared')
    .map((problem) => problem.message)
    .sort();

  expect(messages).toEqual([
    'Operation listThings needs x-source (a docs URL) or x-inferred: true.',
    'Parameter "page" is inferred, so its description must start with "Assumed".',
    'Property "undeclared" needs x-source (a docs URL) or x-inferred: true.',
    'Response 200 x-source must be a dreambase.com URL.',
  ]);
});
