import { readFile } from 'node:fs/promises';
import { createDreamClient } from '@bramnation/dream-client';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { evaluate } from '../src/evaluate.ts';
import { GitHub } from '../src/github.ts';
import { type Health, readHealth, type Snapshot } from '../src/health.ts';
import { renderSummary } from '../src/summary.ts';

const regression = { regression: true };
const health = (current: Snapshot, baseline?: Snapshot): Health => ({
  source: 'monitoring',
  current,
  ...(baseline && { baseline }),
  issues: [],
  notes: [],
});
const resultOf = (current: Snapshot, baseline?: Snapshot) =>
  evaluate(regression, health(current, baseline)).result;

describe('regression', () => {
  it('compares overall scores when the same categories were measured', () => {
    const at = (score: number) => ({ score, categories: { security: score } });
    expect(resultOf(at(80), at(80))).toBe('passed');
    expect(resultOf(at(79), at(80))).toBe('failed');
  });

  it('does not blame a newly measured category for a lower total', () => {
    const before = { score: 100, categories: { security: 100 } };
    const now = { score: 80, categories: { security: 100, errors: 40 } };
    expect(resultOf(now, before)).toBe('inconclusive');
  });

  it('still fails if a category measured both times dropped', () => {
    const before = { score: 90, categories: { security: 90 } };
    const now = { score: 95, categories: { security: 80, errors: 100 } };
    expect(resultOf(now, before)).toBe('failed');
  });

  it('is inconclusive without an earlier score', () => {
    expect(resultOf({ score: 80, categories: {} })).toBe('inconclusive');
  });

  it('lets a broken rule outweigh one that cannot be judged', () => {
    const rules = { minimum: 90, regression: true };
    const { result } = evaluate(rules, health({ score: 80, categories: {} }));
    expect(result).toBe('failed');
  });
});

function clientWith(reply: (request: Request) => Response) {
  return createDreamClient({ token: 't', fetch: async (r) => reply(r) });
}
const options = {
  target: { workspaceId: 'ws', connectionId: 'conn' },
  rules: regression,
  source: 'auto' as const,
  baselineHours: 24,
  timeoutMs: 1000,
  intervalMs: 1,
  log() {},
};

it('has no baseline if the API returns the same check for an earlier time', async () => {
  const client = clientWith(() =>
    Response.json({ score: 80, checkedAt: '2026-01-01T00:00:00Z' }),
  );
  const { baseline } = await readHealth(client, options);
  expect(baseline).toBeUndefined();
});

it('is inconclusive, not broken, if legacy reports are gone', async () => {
  const client = clientWith((request) =>
    request.method === 'POST'
      ? Response.json({ error: 'Gone', code: 'NOT_FOUND' }, { status: 404 })
      : Response.json({ score: null }),
  );
  const result = await readHealth(client, options);
  expect(evaluate(regression, result).result).toBe('inconclusive');
  expect(result.notes.join()).toContain('a health report failed: Gone');
});

describe('text from the API', () => {
  const nasty = 'x\n::error::pwned | <img src=x> [link](http://evil) @someone';

  it('cannot run workflow commands', () => {
    const lines: string[] = [];
    const github = new GitHub({}, (line) => lines.push(line));
    github.info(nasty);
    github.annotate('error', nasty);
    expect(lines).toHaveLength(2);
    expect(lines[0]).not.toContain('::');
    expect(lines.join('')).not.toContain('\n');
  });

  it('is plain text in the summary', () => {
    const summary = renderSummary(
      { result: 'passed', reasons: [] },
      {
        ...health({ score: 1, categories: {} }),
        issues: [{ severity: 'critical', title: nasty }],
      },
    );
    const row = summary.split('\n').find((line) => line.includes('pwned'))!;
    expect(row.match(/\|/g)).toHaveLength(3);
    expect(row).not.toMatch(/<img|\[link\]|@someone/);
  });
});

it('lists the worst issues first, and at most ten', () => {
  const issues = [
    ...Array.from({ length: 11 }, (_, i) => ({ severity: 'note', title: `n${i}` })),
    { severity: 'critical', title: 'worst' },
  ];
  const summary = renderSummary(
    { result: 'passed', reasons: [] },
    { ...health({ score: 1, categories: {} }), issues },
  );
  expect(summary.indexOf('worst')).toBeLessThan(summary.indexOf('n0'));
  expect(summary).toContain('And 2 more');
});

it('action.yml declares every input the code reads, with matching defaults', async () => {
  const url = new URL('../action.yml', import.meta.url);
  const { inputs } = parse(await readFile(url, 'utf8'));
  const source = await readFile(new URL('../src/inputs.ts', import.meta.url), 'utf8');
  const names = [...source.matchAll(/(?:input|required|choice|positive)\(\s*(?:github,\s*)?'([a-z-]+)'/g)];
  expect(new Set(names.map(([, name]) => name))).toEqual(new Set(Object.keys(inputs)));
  expect(inputs['fail-on'].default).toBe('regression');
  expect(inputs.source.default).toBe('auto');
  expect(inputs['on-inconclusive'].default).toBe('warn');
});
