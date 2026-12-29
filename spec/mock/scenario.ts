const REPORTS = /\/connections\/supabase\/([^/]+)\/health-reports$/;
const REPORT = /\/connections\/supabase\/([^/]+)\/health-reports\/[^/]+$/;
const MONITORING = /\/connections\/supabase\/([^/]+)\/monitoring$/;

/** This connection answers as a project that has never been measured. */
const UNMEASURED = 'conn_unmeasured';

/**
 * Chooses which of the spec's examples Prism should return, using Prism's
 * `Prefer` header. This is the only place the mock keeps API state.
 */
export class Scenario {
  /** Polls left before each connection's report completes. */
  readonly #pending = new Map<string, number>();
  readonly #pollsUntilComplete: number;

  constructor(pollsUntilComplete: number) {
    this.#pollsUntilComplete = pollsUntilComplete;
  }

  prefer(
    method: string,
    path: string,
    query: URLSearchParams,
    authorization: string | undefined,
  ): string | undefined {
    const forced = authorization?.match(/^Bearer mock_(\d{3})$/i)?.[1];
    if (forced) return `code=${forced}`;
    // Let Prism reject requests without a token.
    if (!authorization) return undefined;

    if (path.endsWith('/datasets')) {
      return example(query.has('cursor') ? 'lastPage' : 'firstPage');
    }
    if (path.endsWith('/connections') && query.get('type') === 'supabase') {
      return example('supabaseOnly');
    }

    const monitored = path.match(MONITORING)?.[1];
    if (monitored) {
      if (monitored === UNMEASURED) return example('unmeasured');
      if (query.has('asOf')) return example('previous');
      return example(query.get('view') === 'detail' ? 'detail' : 'summary');
    }

    const listed = path.match(REPORTS)?.[1];
    if (listed) {
      const generating = this.#pending.has(listed);
      if (method === 'POST') return generating ? 'code=409' : undefined;
      return example(generating ? 'generating' : 'default');
    }

    const polled = path.match(REPORT)?.[1];
    if (polled) {
      if (this.#pollsLeft(polled) > 0) return example('generating');
      return example(polled === UNMEASURED ? 'unmeasured' : 'completed');
    }

    return undefined;
  }

  /** Updates state once Prism has accepted or rejected the request. */
  observe(method: string, path: string, status: number): void {
    const created = path.match(REPORTS)?.[1];
    if (created && method === 'POST' && status === 202) {
      this.#pending.set(created, this.#pollsUntilComplete);
    }

    const polled = path.match(REPORT)?.[1];
    if (polled && method === 'GET' && status === 200) {
      const left = this.#pollsLeft(polled);
      if (left > 0) this.#pending.set(polled, left - 1);
      else this.#pending.delete(polled);
    }
  }

  #pollsLeft(connection: string): number {
    return this.#pending.get(connection) ?? 0;
  }
}

const example = (name: string) => `example=${name}`;
