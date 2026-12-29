import { collect } from '@bramnation/dream-client';
import type { Command } from 'commander';
import type { Io } from '../io.ts';
import { login, revoke } from '../oauth.ts';
import { clean } from '../output.ts';
import { action, examples, seconds } from './shared.ts';

export function addAuthCommands(program: Command, io: Io) {
  examples(
    program
      .command('login')
      .description('Log in through your browser')
      .option('--no-browser', 'print the login address without opening it')
      .option('--timeout <seconds>', 'how long to wait for you', seconds, 300)
      .action(
        action<{ browser: boolean; timeout: number }>(
          io,
          async (app, { browser, timeout }) => {
            const { out } = app;
            const credential = await login({
              issuer: app.issuer,
              timeoutMs: timeout * 1000,
              visit(url) {
                out.note(
                  `${browser ? 'Opening your browser. If nothing happens, visit' : 'To log in, visit'}:\n${url}`,
                );
                if (browser) io.openBrowser(url);
              },
            });
            const place = await app.credentials.save(credential);

            out.result(
              { loggedIn: true, apiUrl: app.apiUrl, scopes: credential.scopes },
              () => {
                out.line(out.style('green', 'Logged in.'));
                out.line(`Your login is saved in ${place}.`);
              },
            );
            if (app.environmentToken) {
              out.note('DREAM_TOKEN is set, and is used instead of this login.');
            }
          },
        ),
      ),
    [
      ['dream login', 'Open the browser and log in'],
      ['dream login --no-browser', 'Print the address, to open it yourself'],
    ],
  );

  examples(
    program
      .command('logout')
      .description('Log out and delete the saved login')
      .action(
        action(io, async (app) => {
          const { out } = app;
          const credential = await app.credentials.load();
          const revoked = credential ? await revoke(credential) : false;
          await app.credentials.delete();

          out.result({ loggedOut: credential !== undefined, revoked }, () =>
            out.line(credential ? 'Logged out.' : 'You were not logged in.'),
          );
          if (credential && !revoked) {
            out.note(
              'The saved login is deleted, but Dreambase could not be told to cancel it.',
            );
          }
          if (app.environmentToken) {
            out.note('DREAM_TOKEN is still set, so commands will keep using it.');
          }
        }),
      ),
    [['dream logout', 'Cancel the login and delete it from this machine']],
  );

  examples(
    program
      .command('whoami')
      .description('Show how you are logged in and which workspaces you can use')
      .action(
        action(io, async (app) => {
          const { out } = app;
          const workspaces = await collect(app.client.workspaces.list());
          const { source, scopes } = await app.authState();
          const expiresAt =
            source === 'login'
              ? (await app.credentials.load())?.expiresAt
              : undefined;

          out.result(
            {
              apiUrl: app.apiUrl,
              source,
              scopes: scopes ?? null,
              expiresAt: expiresAt ?? null,
              workspaces,
            },
            () => {
              const using =
                source === 'environment' ? 'DREAM_TOKEN' : 'dream login';
              out.line(`API         ${app.apiUrl}`);
              out.line(`Token from  ${using}`);
              out.line(`Scopes      ${scopes?.join(', ') ?? 'unknown'}`);
              out.line(`Expires     ${clean(expiresAt ?? 'unknown')}`);
              out.line();
              out.table(
                workspaces,
                [
                  { header: 'WORKSPACE', value: (row) => row.id },
                  { header: 'NAME', value: (row) => row.name },
                ],
                'You are not in any workspace.',
              );
            },
          );
        }),
      ),
    [
      ['dream whoami', 'Check that your login works'],
      ['dream whoami --json', 'The same, for scripts'],
    ],
  );
}
