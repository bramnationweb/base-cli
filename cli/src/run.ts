import { Command, CommanderError } from 'commander';
import manifest from '../package.json' with { type: 'json' };
import { App } from './app.ts';
import { addAuthCommands } from './commands/auth.ts';
import { addHealthCommands } from './commands/health.ts';
import { addResourceCommands } from './commands/resources.ts';
import { examples } from './commands/shared.ts';
import { type AuthState, describe, EXIT } from './errors.ts';
import type { Io } from './io.ts';
import { Output } from './output.ts';

export function buildProgram(io: Io): Command {
  const program = new Command('dream')
    .description(
      'Work with Dreambase from your terminal.\n' +
        'Unofficial: not affiliated with or endorsed by Dreambase.',
    )
    .version(manifest.version)
    .option('--json', 'print JSON instead of tables')
    // These three are inherited, so they come before any command is added.
    .configureHelp({ showGlobalOptions: true })
    .configureOutput({
      writeOut: (text) => void io.stdout.write(text),
      writeErr: (text) => void io.stderr.write(text),
      getOutHasColors: () => false,
      getErrHasColors: () => false,
    })
    .exitOverride();

  examples(program, [
    ['dream login', 'Log in through your browser'],
    ['dream workspaces list', 'Find your workspace id'],
    ['dream health status', "Check your Supabase project's health"],
  ]).addHelpText(
    'after',
    `
Environment:
  DREAM_TOKEN             use this token instead of dream login, for example in CI
  DREAM_WORKSPACE         workspace id, unless --workspace is given
  DREAM_CONNECTION        connection id, unless --connection is given
  DREAM_API_URL           send requests here, for example to a mock server
  DREAM_CONFIG_DIR        where settings are kept (default: ~/.config/dream)
  DREAM_CREDENTIAL_STORE  set to "file" to not use the system keychain
  NO_COLOR                turn off color

Exit codes:
  0  success
  1  the command or your setup needs fixing, for example a wrong flag or no login
  2  the request failed: an API error, a network problem or a timeout`,
  );

  addAuthCommands(program, io);
  addHealthCommands(program, io);
  addResourceCommands(program, io);
  return program;
}

/** Runs one command and returns the exit code. */
export async function run(argv: string[], io: Io): Promise<number> {
  const program = buildProgram(io);
  try {
    await program.parseAsync(argv, { from: 'user' });
    return EXIT.ok;
  } catch (error) {
    // Commander has already printed its message.
    if (error instanceof CommanderError) {
      return error.exitCode === 0 ? EXIT.ok : EXIT.usage;
    }
    const json = program.opts<{ json?: boolean }>().json ?? false;
    const problem = describe(error, await authState(io));
    new Output(io, json).error(problem);
    return problem.exitCode;
  }
}

async function authState(io: Io): Promise<AuthState> {
  try {
    return await new App(io, {}).authState();
  } catch {
    return { source: 'none' };
  }
}
