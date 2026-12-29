import { join } from 'node:path';
import { configDir, readJson, writeJson } from './files.ts';
import type { Io } from './io.ts';

export interface Credential {
  accessToken: string;
  refreshToken?: string;
  /** ISO 8601. */
  expiresAt?: string;
  scopes: string[];
  clientId: string;
  tokenEndpoint: string;
  revocationEndpoint?: string;
}

const SERVICE = 'dream-cli';
/** Long enough to answer an unlock prompt, short enough not to look stuck. */
const KEYCHAIN_TIMEOUT_MS = 60_000;

/**
 * Stores one login per API URL, so a token for the mock server is never sent to
 * the real API or the other way round.
 *
 * Uses the OS keychain when there is one, and otherwise a file that only the
 * owner can read.
 */
export class CredentialStore {
  readonly #io: Io;
  readonly #apiUrl: string;
  readonly #file: string;

  constructor(io: Io, apiUrl: string) {
    this.#io = io;
    this.#apiUrl = apiUrl;
    this.#file = join(configDir(io), 'credentials.json');
  }

  async load(): Promise<Credential | undefined> {
    const stored = await this.#keychain((entry, signal) =>
      entry.getPassword(signal),
    );
    if (stored) {
      try {
        return JSON.parse(stored) as Credential;
      } catch {
        return undefined;
      }
    }
    return (await readJson<Credential>(this.#file))[this.#apiUrl];
  }

  /** Returns where the login was saved, for telling the user. */
  async save(credential: Credential): Promise<string> {
    const saved = await this.#keychain(async (entry, signal) => {
      await entry.setPassword(JSON.stringify(credential), signal);
      return true;
    });
    if (saved) {
      await this.#removeFromFile();
      return 'your system keychain';
    }
    const all = await readJson<Credential>(this.#file);
    await writeJson(this.#file, { ...all, [this.#apiUrl]: credential });
    return this.#file;
  }

  async delete(): Promise<void> {
    await this.#keychain((entry, signal) => entry.deletePassword(signal));
    await this.#removeFromFile();
  }

  async #removeFromFile() {
    const { [this.#apiUrl]: removed, ...rest } = await readJson<Credential>(
      this.#file,
    );
    if (removed) await writeJson(this.#file, rest);
  }

  /** Returns undefined if there is no usable keychain. */
  async #keychain<T>(
    use: (
      entry: import('@napi-rs/keyring').AsyncEntry,
      signal: AbortSignal,
    ) => Promise<T>,
  ): Promise<T | undefined> {
    if (this.#io.env.DREAM_CREDENTIAL_STORE === 'file') return undefined;
    try {
      // Loaded only when needed: it is a native module, and optional.
      const { AsyncEntry } = await import('@napi-rs/keyring');
      return await use(
        new AsyncEntry(SERVICE, this.#apiUrl),
        AbortSignal.timeout(KEYCHAIN_TIMEOUT_MS),
      );
    } catch {
      return undefined;
    }
  }
}
