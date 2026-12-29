import type { Health, Snapshot } from './health.ts';
import type { Rules } from './inputs.ts';

export type Result = 'passed' | 'failed' | 'inconclusive';

export interface Verdict {
  result: Result;
  reasons: string[];
}

/**
 * Applies the rules. One broken rule fails the check. Otherwise, a rule that
 * couldn't be judged makes it inconclusive rather than passed.
 */
export function evaluate(rules: Rules, health: Health): Verdict {
  const verdicts: Verdict[] = [];
  if (rules.minimum !== undefined) {
    verdicts.push(checkMinimum(rules.minimum, health.current));
  }
  if (rules.regression) verdicts.push(checkRegression(health));

  const result = (['failed', 'inconclusive'] as const).find((worst) =>
    verdicts.some((verdict) => verdict.result === worst),
  );
  return {
    result: result ?? 'passed',
    reasons: verdicts.flatMap(({ reasons }) => reasons),
  };
}

const verdict = (result: Result, ...reasons: string[]): Verdict => ({
  result,
  reasons,
});

function checkMinimum(minimum: number, { score }: Snapshot): Verdict {
  if (score === undefined) {
    return verdict('inconclusive', 'The score has not been measured.');
  }
  return score < minimum
    ? verdict('failed', `The score is ${score}, below the minimum of ${minimum}.`)
    : verdict('passed', `The score is ${score}, and the minimum is ${minimum}.`);
}

function checkRegression({ current, baseline }: Health): Verdict {
  if (current.score === undefined) {
    return verdict('inconclusive', 'The score has not been measured.');
  }
  if (baseline?.score === undefined) {
    return verdict('inconclusive', 'There is no earlier score to compare with.');
  }

  // Overall scores only compare if they cover the same categories: one that was
  // newly measured can move the total without anything getting worse.
  const now = Object.keys(current.categories);
  const before = Object.keys(baseline.categories);
  const shared = now.filter((name) => before.includes(name));
  const comparable =
    now.length === 0 ||
    before.length === 0 ||
    (shared.length === now.length && shared.length === before.length);

  if (comparable) {
    return current.score < baseline.score
      ? verdict('failed', `The score dropped from ${baseline.score} to ${current.score}.`)
      : verdict('passed', `The score went from ${baseline.score} to ${current.score}.`);
  }

  const dropped = shared.filter(
    (name) => current.categories[name]! < baseline.categories[name]!,
  );
  return dropped.length > 0
    ? verdict('failed', `These categories dropped: ${dropped.join(', ')}.`)
    : verdict(
        'inconclusive',
        'The two checks measured different categories, so their scores cannot be compared.',
      );
}
