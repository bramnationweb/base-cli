import type { operationScopes } from './generated/scopes.ts';

export type OperationId = keyof typeof operationScopes;

/** Base class, so callers can catch everything this client throws on purpose. */
export class DreamError extends Error {
  override name = 'DreamError';
}

/** The API answered with an error status. */
export class DreamApiError extends DreamError {
  override name = 'DreamApiError';
  readonly status: number;
  /** For example `FORBIDDEN`. Undefined if the body wasn't the usual envelope. */
  readonly code: string | undefined;
  readonly details: unknown;
  readonly operation: OperationId;
  /** Every scope this operation needs. The API may not say which is missing. */
  readonly requiredScopes: readonly string[];

  constructor(
    message: string,
    fields: Pick<
      DreamApiError,
      'status' | 'code' | 'details' | 'operation' | 'requiredScopes'
    >,
  ) {
    super(message);
    this.status = fields.status;
    this.code = fields.code;
    this.details = fields.details;
    this.operation = fields.operation;
    this.requiredScopes = fields.requiredScopes;
  }
}

/** No usable answer arrived: DNS, refused or dropped connection, or timeout. */
export class DreamNetworkError extends DreamError {
  override name = 'DreamNetworkError';
  readonly operation: OperationId;
  readonly timedOut: boolean;
  /** True for writes: the server may have acted, so check before retrying. */
  readonly mayHaveSucceeded: boolean;

  constructor(
    message: string,
    options: Pick<
      DreamNetworkError,
      'operation' | 'timedOut' | 'mayHaveSucceeded'
    > & { cause: unknown },
  ) {
    super(message, { cause: options.cause });
    this.operation = options.operation;
    this.timedOut = options.timedOut;
    this.mayHaveSucceeded = options.mayHaveSucceeded;
  }
}

/** The API reported success, but the body doesn't fit the spec. */
export class DreamResponseError extends DreamError {
  override name = 'DreamResponseError';
  readonly operation: OperationId;

  constructor(operation: OperationId, problem: string, cause?: unknown) {
    super(
      `Unexpected response from ${operation}: ${problem}. ` +
        'The API may have changed, or the spec may have guessed wrong.',
      { cause },
    );
    this.operation = operation;
  }
}
