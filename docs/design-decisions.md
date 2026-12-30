# Design decisions

Short notes on choices that aren't obvious from the code. This grows with each
milestone.

## Spec

### Every assumption is visible

The public docs describe endpoints well, but show no response bodies. A spec
that filled the gaps silently would look authoritative and be partly wrong.

So every operation, parameter, response and property must carry `x-source` (the
page that documents it), `x-inferred: true` (an assumption), or both when the
concept is documented but its exact name isn't. A
[custom lint rule](../spec/lint/provenance.js) fails the build otherwise. When
real responses are available, `x-inferred` is the list of things to check.

### Few required properties, open value lists

An inferred property is almost never `required`, and values such as `code` and
`status` are strings with known values listed, not closed enums. Clients
generated from the spec then have to handle missing or new values, which is the
right default for an alpha API.

### `/monitoring` first, health reports as legacy

The changelog says Health Reports have been replaced, though the API reference
still lists them. New work uses `/monitoring`. The older operations are marked
`deprecated`, and their descriptions say that this is our reading, not
Dreambase's label.

The two aren't equivalent: a health report starts a new audit, while
`/monitoring` reads the latest stored check. See
[open question 2](open-questions.md#2-what-is-the-path-for-run_supabase_check).

### Not measured is not zero

A missing score means nobody measured it. Treating it as zero would raise false
alarms, and treating it as fine would hide problems, so the spec keeps it as a
separate state.

## Mock server

### Prism with a small stateful proxy

[Prism](https://github.com/stoplightio/prism) serves the examples in the spec
and validates requests, so the mock can't drift from the spec. But it keeps no
state: a report would never finish generating, and page two would equal page one.
A small proxy picks which example Prism returns, and adds an OAuth server so the
login flow can be tested without an account.

The API's responses still come only from the spec.

### Errors on demand

Sending `mock_403` as the token returns a 403, and so on for other statuses.
Anyone trying the tools can see each error without extra setup.

## Client

### Generated types, small hand-written wrapper

`openapi-typescript` generates the types and `openapi-fetch`, the only runtime
dependency, uses them to check every path and parameter. The wrapper adds what a
spec can't express: pagination, errors and retries. The generated files are
committed, and the build fails if they no longer match the spec.

### Reads retry once, writes never

A failed read is repeated once after a network error or a 5xx. Timeouts are not
repeated, since that would only double the wait.

Writes are never repeated. Dreambase's docs warn that refreshing a dataset can
cost money or affect other systems, and say not to retry blindly. Instead, the
network error has a `mayHaveSucceeded` flag, so a tool can tell the user to check
first.

### Errors carry what a helpful message needs

An API error includes the operation and the scopes it requires, taken from the
spec. A 403 can then name the scopes to check, even if the API doesn't.

### Unexpected responses fail clearly

Since most response shapes are assumed, a list without a `data` array is an
error, not an empty list. An empty result would look like "you have no
datasets".

### Tokens only travel over HTTPS

The client refuses a plain `http://` API URL unless it points to this machine,
so a mistyped URL can't leak a token.

## CLI

### Every error says what happened, why, and what to do

All errors go through [one file](../cli/src/errors.ts), so the wording stays
consistent. A 403 compares the scopes the operation needs with the ones you
granted. If one is missing, it names it. If none is, it points to your workspace
role, because Dreambase limits health data to owners and admins.

### Exit codes separate "fix your command" from "the request failed"

1 means nothing will work until you change something: a flag, a setting or your
login. 2 means the request itself failed, so a script might try again later.

### Remembered choices, without surprises

`dream` remembers the last workspace and connection given as flags, and only
after the request worked, so a typo doesn't stick. Values from environment
variables aren't remembered, since they usually belong to one shell or CI job.
Health output names the workspace and connection it used.

If there are several and none was chosen, `dream` lists them and stops. It
doesn't ask interactively, so it behaves the same in scripts.

### Logins go in the keychain, one per API address

The system keychain is used when there is one, and otherwise a file that only
its owner can read. Logins are stored by API address, so a mock token is never
sent to the real API.

### The login follows current OAuth advice

It uses PKCE, a callback on `127.0.0.1` with a random port, and checks the state
and issuer. Endpoints come from Dreambase's published OAuth metadata, not from
constants. A callback that doesn't match the current login is ignored.

### Names from the API are cleaned before printing

Dataset and workspace names are written by other people. Control characters are
removed from tables, since they could change what the terminal shows. `--json`
output is not altered.

### commander, bundled into one file

commander has no dependencies and handles help, suggestions and usage errors.
The CLI is bundled with esbuild, and the native keychain module loads only when
a login is needed, so `dream --version` takes about 30 ms on an M-series Mac.

### Legacy health reports are easy to remove

They live in [one file](../cli/src/commands/health-legacy.ts) with one call to
it. If Dreambase removes the endpoints, the rest of the CLI doesn't change.

## GitHub Action

### Monitoring by default, a legacy report on request

`/monitoring` is current but can't grade a change made in the same job, because
it returns the last stored check. A health report can, but Dreambase says the
feature is replaced. The action defaults to monitoring, and lets a workflow ask
for a report when it needs to judge its own change. If the
[on-demand check](open-questions.md#2-what-is-the-path-for-run_supabase_check)
becomes documented, it should replace both.

### Three results, not two

A check that couldn't be judged is `inconclusive`. Calling it a pass would hide
a gate that isn't working, and calling it a failure would block builds over
missing data. It warns by default, and `on-inconclusive: fail` makes it strict.

### Scores are compared only when that is fair

If a category was measured in one check but not the other, the overall scores
cover different things. The action then compares only the shared categories.

### A report that was already running doesn't count

It started before the job, so it may have missed the change being tested. The
action waits for it to finish, then starts its own.

### Text from the API can't control the runner

GitHub runs log lines that start with `::` as commands, and renders Markdown in
summaries. Finding titles can contain names from a user's database, so both are
escaped.

### No @actions/core

The action needs five small runner features. They fit in one short file,
which keeps an HTTP client and OIDC code out of the committed bundle.

## Tooling

### Node 24 only for the mock

Prism needs a recent Node 24. `spec/` pins it, and pnpm downloads it into the
project, so contributors don't have to change their own Node version.

Everything else runs on the Node you have, so the CLI is tested on the versions
it supports. The pin is not in the root `package.json` because npm would then
refuse to run `npx dream` on Node 22.

### The README recording is generated

`pnpm demo` runs the commands and draws their output as an SVG, and linting
fails if the CLI no longer prints what the recording shows. It plays once and
stays on the last frame, and shows that frame straight away to people who ask
for reduced motion.
