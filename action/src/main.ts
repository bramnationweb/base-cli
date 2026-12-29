import {
  createDreamClient,
  DreamApiError,
  DreamError,
} from '@bramnation/dream-client';
import { evaluate } from './evaluate.ts';
import type { GitHub } from './github.ts';
import { readHealth } from './health.ts';
import { InputError, readInputs } from './inputs.ts';
import { renderSummary } from './summary.ts';

/** Runs the check and returns the process exit code. */
export async function main(
  github: GitHub,
  { intervalMs = 3000 } = {},
): Promise<number> {
  try {
    // First, so nothing later can print it.
    github.mask(github.input('token'));
    const inputs = readInputs(github);
    const client = createDreamClient({
      token: inputs.token,
      baseUrl: inputs.apiUrl,
    });

    const health = await readHealth(client, {
      ...inputs,
      intervalMs,
      log: (text) => github.info(text),
    });
    const verdict = evaluate(inputs.rules, health);
    const failed =
      verdict.result === 'failed' ||
      (verdict.result === 'inconclusive' && inputs.failWhenInconclusive);

    await github.summary(renderSummary(verdict, health));
    await github.output('result', verdict.result);
    await github.output('score', health.current.score);
    await github.output('previous-score', health.baseline?.score);
    await github.output('source', health.source);
    await github.output('checked-at', health.current.at);
    await github.output('report-id', health.reportId);

    const message = verdict.reasons.join(' ') || 'Nothing to check: fail-on is "none".';
    if (failed) github.annotate('error', message);
    else if (verdict.result === 'inconclusive') github.annotate('warning', message);
    else github.info(message);
    return failed ? 1 : 0;
  } catch (error) {
    github.annotate('error', explain(error));
    return 1;
  }
}

function explain(error: unknown): string {
  if (error instanceof DreamApiError) {
    const { status, code, message, requiredScopes } = error;
    const what = `Dreambase answered ${status}${code ? ` ${code}` : ''}: ${message}.`;
    const next: Record<number, string> = {
      401: 'The token may have expired. Update the secret.',
      403: `The token needs ${requiredScopes.join(' and ')}, from a workspace owner or admin.`,
      404: 'Check workspace-id and connection-id.',
    };
    return [what, next[status]].filter(Boolean).join(' ');
  }
  if (error instanceof DreamError || error instanceof InputError) {
    return error.message;
  }
  return `Unexpected error: ${error instanceof Error ? error.message : String(error)}`;
}
