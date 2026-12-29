import { randomUUID } from 'node:crypto';
import { appendFile } from 'node:fs/promises';

/**
 * The few runner features this action needs. `@actions/core` would also bundle
 * an HTTP client and OIDC support into a file that reviewers have to read.
 */
export class GitHub {
  readonly #env: Record<string, string | undefined>;
  readonly #write: (line: string) => void;

  constructor(
    env: Record<string, string | undefined>,
    write: (line: string) => void,
  ) {
    this.#env = env;
    this.#write = write;
  }

  input(name: string): string {
    return this.#env[`INPUT_${name.toUpperCase()}`]?.trim() ?? '';
  }

  mask(secret: string) {
    for (const line of secret.split(/\r?\n/)) {
      if (line) this.#write(`::add-mask::${escape(line)}`);
    }
  }

  /**
   * Prints text that may contain API values. A line starting with "::" would be
   * run as a command by the runner, so every line is made harmless.
   */
  info(text: string) {
    this.#write(text.replace(/[\r\n]+/g, ' ').replace(/::/g, ': :'));
  }

  annotate(level: 'notice' | 'warning' | 'error', text: string) {
    this.#write(`::${level} title=Dreambase health::${escape(text)}`);
  }

  async output(name: string, value: string | number | undefined) {
    // A random delimiter, so a value can't end early and set other outputs.
    const end = `end_${randomUUID()}`;
    await this.#append('GITHUB_OUTPUT', `${name}<<${end}\n${value ?? ''}\n${end}\n`);
  }

  async summary(markdown: string) {
    await this.#append('GITHUB_STEP_SUMMARY', `${markdown}\n`);
  }

  async #append(variable: string, text: string) {
    const file = this.#env[variable];
    if (file) await appendFile(file, text);
  }
}

const escape = (text: string) =>
  text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
