# base-cli

`dream` is a command-line tool for [Dreambase](https://dreambase.com), built on
an OpenAPI 3.1 spec and a typed TypeScript client for its REST API.

> **Unofficial.** This is an independent project. It is not affiliated with,
> endorsed by, or supported by Dreambase. It was written from their public docs
> and has not been tested against the real API.

![A terminal running three commands. dream login opens a browser and saves the login. dream health status prints a score of 87 out of 100, a score for each category, and three findings. The same command with a token that lacks access prints what went wrong and what to check.](docs/demo.svg)

These are real commands, recorded against the mock server in this repo.

## Quick start

Everything here runs against a local mock server, so you don't need a Dreambase
account. You need Node 22.18 or later with Corepack, which provides pnpm.

```sh
corepack enable
pnpm install
pnpm mock
```

In a second terminal, in the same folder:

```sh
export DREAM_API_URL=http://127.0.0.1:4010/v1

npx dream login
npx dream workspaces list
npx dream health status --workspace ws_demo --connection conn_demo
npx dream health status      # remembers your last choice
```

The mock approves the login by itself. To see how an error looks, use its status
as the token:

```sh
DREAM_TOKEN=mock_403 npx dream health status
```

Without `DREAM_API_URL`, `dream` talks to the real Dreambase API. That is
untested.

## Commands

| Command | What it does |
| --- | --- |
| `dream login`, `logout`, `whoami` | Manage your login |
| `dream workspaces list` | List your workspaces |
| `dream connections list` | List connected sources |
| `dream dashboards list` | List dashboards |
| `dream datasets list`, `get`, `refresh` | See datasets, or run one again |
| `dream health status` | Latest score, categories and open findings |
| `dream health run`, `list`, `get` | Legacy health reports |

Every command has examples in `--help` and prints JSON with `--json`.

`dream health status` reads the latest stored check and doesn't start a new one.
Dreambase's changelog says Health Reports have been replaced, so the legacy
commands may stop working.

### In scripts

Set `DREAM_TOKEN` instead of logging in. `DREAM_WORKSPACE` and
`DREAM_CONNECTION` replace the flags. `dream --help` lists every variable.

Results go to stdout; notes and errors go to stderr. Color and progress lines
appear only on a terminal, and `NO_COLOR` turns color off.

| Exit code | Meaning |
| --- | --- |
| 0 | Success |
| 1 | The command or your setup needs fixing, for example a wrong flag or no login |
| 2 | The request failed: an API error, a network problem or a timeout |

## GitHub Action

The [action](action) checks a project's health in a workflow, writes a summary,
and fails the build if the score is too low or has dropped:

```yaml
- uses: bramnationweb/base-cli/action@main
  with:
    token: ${{ secrets.DREAMBASE_TOKEN }}
    workspace-id: ${{ vars.DREAMBASE_WORKSPACE_ID }}
    connection-id: ${{ vars.DREAMBASE_CONNECTION_ID }}
    fail-on: 80, regression
```

[Its README](action/README.md) has a full workflow, every input, and two limits
to know about before relying on it.

## Using the client

The packages aren't published to npm, so this works inside the repo:

```ts
import { collect, createDreamClient } from '@bramnation/dream-client';

const dream = createDreamClient({
  token: 'mock_token',
  baseUrl: 'http://127.0.0.1:4010/v1',
});

const datasets = await collect(dream.datasets.list('ws_demo'));
const health = await dream.monitoring.get('ws_demo', 'conn_demo');
```

Lists fetch further pages as you read them. Failures are typed: `DreamApiError`
carries the status, code and required scopes, and `DreamNetworkError` says
whether a write may have gone through.

## How far to trust the spec

The endpoints, scopes, pagination and error format come from Dreambase's docs.
Most response property names do not, because the docs don't show response bodies.

Each part of the spec links to its source with `x-source`, or is marked
`x-inferred: true` when it is an assumption. The linter enforces this.

## What's here

| Path | Contents |
| --- | --- |
| [`spec/openapi.yaml`](spec/openapi.yaml) | The API description |
| [`spec/mock/`](spec/mock) | The mock server: Prism plus a small stateful proxy |
| [`client/`](client) | The typed client, generated from the spec |
| [`cli/`](cli) | The `dream` command |
| [`action/`](action) | The GitHub Action |
| [`supabase/`](supabase) | A demo database with deliberate problems, and their fixes |
| [`docs/dx-teardown.md`](docs/dx-teardown.md) | A review of building on the API, with suggestions |
| [`docs/open-questions.md`](docs/open-questions.md) | What the public docs leave unclear |
| [`docs/design-decisions.md`](docs/design-decisions.md) | Why things are built this way |
| [`docs/background.md`](docs/background.md) | What Dreambase offers developers today |

## Development

```sh
pnpm check      # lint, typecheck and test
pnpm build      # rebuild the CLI and the action after changing them
pnpm generate   # update the client after changing the spec
pnpm demo       # record docs/demo.svg again after changing the CLI's output
```

## License

[MIT](LICENSE)
