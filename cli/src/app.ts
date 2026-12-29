import { join } from 'node:path';
import {
  collect,
  type Connection,
  createDreamClient,
  DEFAULT_BASE_URL,
  type DreamClient,
  DreamError,
} from '@bramnation/dream-client';
import { type Credential, CredentialStore } from './credentials.ts';
import { type AuthState, usageError } from './errors.ts';
import { configDir, readJson, writeJson } from './files.ts';
import type { Io } from './io.ts';
import { refresh } from './oauth.ts';
import { Output } from './output.ts';

const DEFAULT_AUTH_URL = 'https://app.dreambase.com';
/** Refresh slightly early, so a token can't expire on its way to the API. */
const EXPIRY_MARGIN_MS = 60_000;

/** The last workspace used, and the last connection used in each workspace. */
interface Remembered {
  workspace?: string;
  connections?: Record<string, string>;
}

export interface GlobalOptions {
  json?: boolean;
}

export interface ScopeOptions {
  workspace?: string;
  connection?: string;
}

/** Shared state for one run of the CLI. */
export class App {
  readonly io: Io;
  readonly out: Output;
  readonly apiUrl: string;
  readonly credentials: CredentialStore;
  readonly client: DreamClient;
  readonly #settingsFile: string;
  #token: Promise<string> | undefined;

  constructor(io: Io, { json = false }: GlobalOptions) {
    this.io = io;
    this.out = new Output(io, json);
    this.apiUrl = (io.env.DREAM_API_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.credentials = new CredentialStore(io, this.apiUrl);
    this.#settingsFile = join(configDir(io), 'config.json');
    try {
      this.client = createDreamClient({
        baseUrl: this.apiUrl,
        token: () => this.#currentToken(),
      });
    } catch (error) {
      if (!(error instanceof DreamError)) throw error;
      throw usageError(error.message, 'Fix or unset DREAM_API_URL.');
    }
  }

  /** The mock server hosts its own login, so other API URLs use their origin. */
  get issuer(): string {
    return this.apiUrl === DEFAULT_BASE_URL
      ? DEFAULT_AUTH_URL
      : new URL(this.apiUrl).origin;
  }

  get environmentToken(): string | undefined {
    return this.io.env.DREAM_TOKEN?.trim() || undefined;
  }

  async authState(): Promise<AuthState> {
    if (this.environmentToken) return { source: 'environment' };
    const credential = await this.credentials.load().catch(() => undefined);
    return credential
      ? { source: 'login', scopes: credential.scopes }
      : { source: 'none' };
  }

  /** --workspace, then DREAM_WORKSPACE, then the last used, then the only one. */
  async workspace(options: ScopeOptions): Promise<string> {
    const chosen =
      options.workspace ||
      this.io.env.DREAM_WORKSPACE ||
      (await this.#remembered()).workspace;
    if (chosen) return chosen;

    const workspaces = await collect(this.client.workspaces.list());
    return onlyOne('workspace', workspaces);
  }

  /** The same order as `workspace`, within that workspace. */
  async connection(
    workspaceId: string,
    options: ScopeOptions,
  ): Promise<string> {
    const { connections = {} } = await this.#remembered();
    const chosen =
      options.connection ||
      this.io.env.DREAM_CONNECTION ||
      (Object.hasOwn(connections, workspaceId)
        ? connections[workspaceId]
        : undefined);
    if (chosen) return chosen;

    // Filtered here as well, because the values `type` accepts are a guess.
    const all = await collect(this.client.connections.list(workspaceId));
    return onlyOne('connection', all.filter(isSupabase));
  }

  /**
   * Remembers ids given as flags. Call it after the request worked, so a typo
   * doesn't stick. Environment variables are not remembered: they usually
   * belong to one shell or CI job.
   */
  async remember(workspaceId: string, options: ScopeOptions): Promise<void> {
    if (!options.workspace && !options.connection) return;
    const all = await readJson<Remembered>(this.#settingsFile);
    const current = all[this.apiUrl] ?? {};
    const next: Remembered = {
      ...current,
      ...(options.workspace && { workspace: options.workspace }),
      ...(options.connection && {
        connections: {
          ...current.connections,
          [workspaceId]: options.connection,
        },
      }),
    };
    if (JSON.stringify(next) !== JSON.stringify(current)) {
      await writeJson(this.#settingsFile, { ...all, [this.apiUrl]: next });
    }
  }

  async #remembered(): Promise<Remembered> {
    return (await readJson<Remembered>(this.#settingsFile))[this.apiUrl] ?? {};
  }

  /** Parallel requests share one lookup, so a login is refreshed only once. */
  #currentToken(): Promise<string> {
    if (this.environmentToken) return Promise.resolve(this.environmentToken);
    this.#token ??= this.#storedToken().finally(() => {
      this.#token = undefined;
    });
    return this.#token;
  }

  async #storedToken(): Promise<string> {
    const stored = await this.credentials.load();
    if (!stored) {
      throw usageError(
        'You are not logged in.',
        'Run dream login, or set DREAM_TOKEN.',
      );
    }
    if (!expiresSoon(stored)) return stored.accessToken;

    const renewed = await refresh(stored);
    if (renewed) {
      await this.credentials.save(renewed);
      return renewed.accessToken;
    }
    // Another dream process may have used the refresh token first.
    const latest = await this.credentials.load();
    if (latest && latest.accessToken !== stored.accessToken) {
      return latest.accessToken;
    }
    throw usageError('Your login has expired.', 'Run: dream login');
  }
}

export const isSupabase = ({ type }: Connection) =>
  type?.toLowerCase() === 'supabase';

function expiresSoon({ expiresAt }: Credential): boolean {
  return (
    expiresAt !== undefined &&
    Date.parse(expiresAt) - Date.now() < EXPIRY_MARGIN_MS
  );
}

function onlyOne(
  kind: 'workspace' | 'connection',
  items: { id: string; name?: string }[],
): string {
  const [first, ...others] = items;
  if (!first) {
    throw kind === 'workspace'
      ? usageError(
          'You are not in any workspace.',
          'Create one in the Dreambase app, or ask to be invited.',
        )
      : usageError(
          'This workspace has no Supabase connection.',
          'Connect a Supabase project in the Dreambase app, or pass a different --workspace.',
        );
  }
  if (others.length === 0) return first.id;

  const choices = items.map(({ id, name }) => (name ? `${id} (${name})` : id));
  throw usageError(
    `Which ${kind}? You have ${items.length}.`,
    `Pass one with --${kind} <id>. It will be remembered.`,
    `Choose from: ${choices.join(', ')}`,
  );
}
