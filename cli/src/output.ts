import type { Problem } from './errors.ts';
import type { Io, Stream } from './io.ts';

const CODES = { bold: 1, dim: 2, red: 31, green: 32, yellow: 33 } as const;
export type Style = keyof typeof CODES;

export interface Column<T> {
  header: string;
  value: (row: T) => unknown;
  align?: 'right';
}

/**
 * Results go to stdout. Notes, progress and errors go to stderr, so piping a
 * command never mixes them.
 */
export class Output {
  readonly json: boolean;
  readonly #io: Io;

  constructor(io: Io, json: boolean) {
    this.#io = io;
    this.json = json;
  }

  /** Prints `data` with --json, and otherwise whatever `human` prints. */
  result(data: unknown, human: () => void) {
    if (this.json) {
      this.#io.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
    } else {
      human();
    }
  }

  line(text = '') {
    this.#io.stdout.write(`${text}\n`);
  }

  note(text: string) {
    this.#io.stderr.write(`${this.#paint(this.#io.stderr, 'dim', text)}\n`);
  }

  table<T>(rows: readonly T[], columns: Column<T>[], empty: string) {
    if (rows.length === 0) {
      this.note(empty);
      return;
    }
    const cells = rows.map((row) => columns.map(({ value }) => clean(value(row))));
    const widths = columns.map(({ header }, index) =>
      Math.max(header.length, ...cells.map((row) => row[index]!.length)),
    );
    const format = (row: string[]) =>
      row
        .map((cell, index) =>
          columns[index]!.align === 'right'
            ? cell.padStart(widths[index]!)
            : cell.padEnd(widths[index]!),
        )
        .join('  ')
        .trimEnd();

    this.line(this.style('dim', format(columns.map(({ header }) => header))));
    for (const row of cells) this.line(format(row));
  }

  error({ message, why, next, exitCode, status, code }: Problem) {
    const { stderr } = this.#io;
    if (this.json) {
      const error = { message, why, next, status, code, exitCode };
      stderr.write(`${JSON.stringify({ error }, null, 2)}\n`);
      return;
    }
    stderr.write(`${this.#paint(stderr, 'red', 'Error:')} ${clean(message)}\n`);
    if (why) stderr.write(`  ${clean(why)}\n`);
    if (next) stderr.write(`  ${clean(next)}\n`);
  }

  /** A line that updates in place on a terminal, and prints once elsewhere. */
  progress(text: string): { update(text: string): void; stop(): void } {
    const { stderr } = this.#io;
    if (!stderr.isTTY || this.json) {
      this.note(text);
      return { update() {}, stop() {} };
    }
    const show = (value: string) =>
      stderr.write(`\r\u001B[2K${this.#paint(stderr, 'dim', value)}`);
    show(text);
    return { update: show, stop: () => void stderr.write('\r\u001B[2K') };
  }

  style(style: Style, text: string): string {
    return this.#paint(this.#io.stdout, style, text);
  }

  #paint(stream: Stream, style: Style, text: string): string {
    const { NO_COLOR, TERM } = this.#io.env;
    if (!stream.isTTY || NO_COLOR || TERM === 'dumb') return text;
    return `\u001B[${CODES[style]}m${text}\u001B[0m`;
  }
}

/**
 * Makes an API value safe to print. Names come from other people, so control
 * characters are dropped: they could rewrite what the terminal shows.
 */
export function clean(value: unknown): string {
  if (value === undefined || value === null || value === '') return '-';
  return String(value).replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]+/g, ' ');
}
