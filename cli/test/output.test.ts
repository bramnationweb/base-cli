import { expect, it } from 'vitest';
import { clean } from '../src/output.ts';

it('strips control characters that could rewrite the terminal', () => {
  expect(clean('ok\u001B[2K\rfake\u202Etxt')).toBe('ok [2K fake txt');
});

it('shows a dash for nothing, but keeps zero and false', () => {
  expect([undefined, null, '', 0, false].map(clean)).toEqual([
    '-',
    '-',
    '-',
    '0',
    'false',
  ]);
});
