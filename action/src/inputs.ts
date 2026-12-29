import type { ReportTarget } from '@bramnation/dream-client';
import type { GitHub } from './github.ts';

export type SourceChoice = 'auto' | 'monitoring' | 'health-report';

export interface Rules {
  minimum?: number;
  regression: boolean;
}

export interface Inputs {
  token: string;
  target: ReportTarget;
  rules: Rules;
  source: SourceChoice;
  baselineHours: number;
  failWhenInconclusive: boolean;
  timeoutMs: number;
  apiUrl: string;
}

export class InputError extends Error {}

export function readInputs(github: GitHub): Inputs {
  const required = (name: string, hint: string) => {
    const value = github.input(name);
    if (!value) throw new InputError(`The "${name}" input is empty. ${hint}`);
    return value;
  };
  return {
    token: required(
      'token',
      'Check that the secret exists. GitHub does not give secrets to pull requests from forks.',
    ),
    target: {
      workspaceId: required('workspace-id', 'Find it with: dream workspaces list'),
      connectionId: required(
        'connection-id',
        'Find it with: dream connections list',
      ),
    },
    rules: parseFailOn(github.input('fail-on') || 'regression'),
    source: choice(github, 'source', ['auto', 'monitoring', 'health-report']),
    baselineHours: positive(github, 'baseline-hours', 24),
    failWhenInconclusive:
      choice(github, 'on-inconclusive', ['warn', 'fail']) === 'fail',
    timeoutMs: positive(github, 'timeout-seconds', 300) * 1000,
    apiUrl: github.input('api-url') || 'https://api.dreambase.com/v1',
  };
}

export function parseFailOn(text: string): Rules {
  const parts = text.toLowerCase().split(/[\s,]+/).filter(Boolean);
  if (parts.length === 1 && parts[0] === 'none') return { regression: false };

  const rules: Rules = { regression: false };
  for (const part of parts) {
    const score = Number(part);
    if (part === 'regression') {
      rules.regression = true;
    } else if (score >= 0 && score <= 100 && rules.minimum === undefined) {
      rules.minimum = score;
    } else {
      throw new InputError(
        `"fail-on" is "${text}". Use a score from 0 to 100, "regression", ` +
          'both as "80, regression", or "none".',
      );
    }
  }
  return rules;
}

/** The first option is the default. */
function choice<T extends string>(
  github: GitHub,
  name: string,
  options: readonly [T, ...T[]],
): T {
  const value = github.input(name) || options[0];
  const match = options.find((option) => option === value);
  if (!match) {
    throw new InputError(`"${name}" is "${value}". Use ${options.join(' or ')}.`);
  }
  return match;
}

function positive(github: GitHub, name: string, fallback: number): number {
  const text = github.input(name);
  const value = text ? Number(text) : fallback;
  if (!Number.isFinite(value) || value <= 0) {
    throw new InputError(`"${name}" is "${text}". Use a number above 0.`);
  }
  return value;
}
