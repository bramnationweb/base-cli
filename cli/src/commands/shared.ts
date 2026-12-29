import { Command, InvalidArgumentError, Option } from 'commander';
import { App, type GlobalOptions, type ScopeOptions } from '../app.ts';
import type { Io } from '../io.ts';

/** Runs a command's action with an App built from the parsed options. */
export function action<Options extends object>(
  io: Io,
  run: (app: App, options: Options, args: string[]) => Promise<void>,
) {
  return async function (this: Command) {
    const options = this.optsWithGlobals<Options & GlobalOptions>();
    await run(new App(io, options), options, this.args);
  };
}

export function examples(command: Command, lines: [string, string][]) {
  const width = Math.max(...lines.map(([example]) => example.length));
  const text = lines
    .map(([example, note]) => `  $ ${example.padEnd(width)}   ${note}`)
    .join('\n');
  return command.addHelpText('after', `\nExamples:\n${text}`);
}

export const workspaceOption = () =>
  new Option(
    '-w, --workspace <id>',
    'workspace to use (or DREAM_WORKSPACE; defaults to the last one used)',
  );

export const connectionOption = () =>
  new Option(
    '-c, --connection <id>',
    'Supabase connection to use (or DREAM_CONNECTION; defaults to the last one used)',
  );

export const limitOption = () =>
  new Option('-n, --limit <count>', 'show at most this many').argParser(
    (value) => {
      const count = Number(value);
      if (!Number.isInteger(count) || count < 1) {
        throw new InvalidArgumentError('Use a whole number above 0.');
      }
      return count;
    },
  );

export function seconds(value: string): number {
  const parsed = Number(value);
  if (!value.trim() || !Number.isFinite(parsed) || parsed <= 0) {
    throw new InvalidArgumentError('Use a number of seconds above 0.');
  }
  return parsed;
}

export interface ListFlags extends ScopeOptions {
  limit?: number;
}
