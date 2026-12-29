import {
  DreamApiError,
  DreamNetworkError,
  DreamResponseError,
} from '@bramnation/dream-client';

export const EXIT = { ok: 0, usage: 1, api: 2 } as const;

/** What happened, why, and what to do next. */
export interface Problem {
  message: string;
  why?: string;
  next?: string;
  exitCode: number;
  status?: number;
  code?: string;
}

/** An error the CLI raises itself, already written for the user. */
export class CliError extends Error {
  readonly problem: Problem;

  constructor(problem: Problem, options?: ErrorOptions) {
    super(problem.message, options);
    this.problem = problem;
  }
}

/** The command or local setup needs fixing before any request can work. */
export const usageError = (message: string, next: string, why?: string) =>
  new CliError({
    message,
    next,
    ...(why !== undefined && { why }),
    exitCode: EXIT.usage,
  });

export interface AuthState {
  source: 'environment' | 'login' | 'none';
  /** Undefined when we can't tell, as with a token from the environment. */
  scopes?: readonly string[];
}

const WRITES = new Set(['refreshDataset', 'createHealthReport']);
const HEALTH = /Monitoring|HealthReport/;

export function describe(error: unknown, auth: AuthState): Problem {
  if (error instanceof CliError) return error.problem;
  if (error instanceof DreamApiError) return describeApiError(error, auth);

  if (error instanceof DreamNetworkError) {
    return {
      message: `${error.message}.`,
      ...(error.mayHaveSucceeded && {
        why: 'The request may still have reached Dreambase and started work.',
      }),
      next: error.mayHaveSucceeded
        ? 'Check your connection, then check the current state before running this again.'
        : 'Check your connection and DREAM_API_URL, then try again.',
      exitCode: EXIT.api,
    };
  }
  if (error instanceof DreamResponseError) {
    return {
      message: error.message,
      next: 'Check for a newer version of this tool, or report the problem to its maintainer.',
      exitCode: EXIT.api,
    };
  }
  return {
    message: error instanceof Error ? error.message : String(error),
    why: 'This looks like a bug in dream, not something you did.',
    exitCode: EXIT.api,
  };
}

function describeApiError(error: DreamApiError, auth: AuthState): Problem {
  const { status, code, operation } = error;
  const base = {
    exitCode: EXIT.api,
    status,
    ...(code !== undefined && { code }),
  };
  const said = `Dreambase said: ${error.message}`;

  switch (status) {
    case 400:
      return {
        ...base,
        message: 'Dreambase rejected the request as invalid.',
        why: said,
        next: 'Check the values you passed. Every command has examples in --help.',
      };
    case 401:
      return {
        ...base,
        message: 'Dreambase did not accept your token.',
        why: 'It may have expired or been revoked.',
        next:
          auth.source === 'environment'
            ? 'Set DREAM_TOKEN to a current token, or unset it and run: dream login'
            : 'Run: dream login',
      };
    case 403:
      return { ...base, ...describeForbidden(error, auth) };
    case 404:
      return {
        ...base,
        message: 'Dreambase could not find that.',
        why: 'The id may be wrong, or belong to a workspace you are not in.',
        next: 'List what you can see with: dream workspaces list, dream connections list or dream datasets list',
      };
    case 409:
      return {
        ...base,
        message: 'That is already in progress.',
        why: said,
        next: 'Wait for it to finish, then try again.',
      };
    case 429:
      return {
        ...base,
        message: 'Dreambase is limiting how often you can make requests.',
        next: 'Wait a minute, then try again.',
      };
    default:
      return {
        ...base,
        message: `Dreambase had a problem (HTTP ${status}).`,
        why: said,
        next: WRITES.has(operation)
          ? 'It may have started anyway, so check the current state before running this again.'
          : 'Try again in a few minutes.',
      };
  }
}

function describeForbidden(
  { requiredScopes, operation }: DreamApiError,
  { source, scopes }: AuthState,
): Pick<Problem, 'message' | 'why' | 'next'> {
  const message = "You don't have access to that.";
  const role = HEALTH.test(operation)
    ? 'Health data is limited to workspace owners and admins.'
    : 'Your role in this workspace may not allow it.';
  const list = (names: readonly string[]) => names.join(' and ');

  if (source === 'login' && scopes) {
    const missing = requiredScopes.filter((scope) => !scopes.includes(scope));
    if (missing.length > 0) {
      return {
        message,
        why: `Your login is missing ${list(missing)}.`,
        next: 'Run dream login again to grant it.',
      };
    }
    return {
      message,
      why: `Your login has the right scope. ${role}`,
      next: 'Ask a workspace owner to check your role, or pass a different --workspace.',
    };
  }
  return {
    message,
    why: `This needs ${list(requiredScopes)}. ${role}`,
    next: 'Check the scopes of the token in DREAM_TOKEN, and your role in the workspace.',
  };
}
