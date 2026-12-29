# dream-cli

An OpenAPI 3.1 spec and mock server for the [Dreambase](https://dreambase.com)
REST API. A typed client and a command-line tool, `dream`, are next.

> **Unofficial.** This is an independent project. It is not affiliated with,
> endorsed by, or supported by Dreambase. It was written from their public docs
> and has not been tested against the real API.

## Quick start

You need Node 22.12 or later with Corepack, which provides pnpm.

```sh
corepack enable
pnpm install
pnpm mock
```

In another terminal:

```sh
curl http://127.0.0.1:4010/v1/workspaces/ws_demo/connections/supabase/conn_demo/monitoring \
  -H "Authorization: Bearer mock_token"
```

That returns a sample project's health score, category scores and findings.
Everything runs locally, and no Dreambase account is needed.

To see an error response, use its status as the token, for example `mock_403`.

## What's here

| Path | Contents |
| --- | --- |
| [`spec/openapi.yaml`](spec/openapi.yaml) | The API description |
| [`spec/mock/`](spec/mock) | The mock server: Prism plus a small stateful proxy |
| [`docs/open-questions.md`](docs/open-questions.md) | What the public docs leave unclear |
| [`docs/design-decisions.md`](docs/design-decisions.md) | Why things are built this way |
| [`docs/background.md`](docs/background.md) | What Dreambase offers developers today |

## How far to trust the spec

The endpoints, scopes, pagination and error format come from Dreambase's docs.
Most response property names do not, because the docs don't show response bodies.

Each part of the spec links to its source with `x-source`, or is marked
`x-inferred: true` when it is an assumption. The linter enforces this.

## Development

```sh
pnpm check      # lint, typecheck and test
```

## License

[MIT](LICENSE)
