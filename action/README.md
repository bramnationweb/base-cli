# Dreambase health check for GitHub Actions

Checks a Supabase project's health score with Dreambase, writes a summary to the
workflow run, and fails the build if the score is too low or has dropped.

> **Unofficial.** Not affiliated with, endorsed by, or supported by Dreambase.
> Tested only against this repo's mock server, not the real API.

## Example

```yaml
name: Database health

on:
  schedule:
    - cron: '0 9 * * 1-5'
  workflow_dispatch:

permissions: {}

jobs:
  health:
    runs-on: ubuntu-latest
    steps:
      - uses: bramnationweb/base-cli/action@main # better: pin a commit SHA
        with:
          token: ${{ secrets.DREAMBASE_TOKEN }}
          workspace-id: ${{ vars.DREAMBASE_WORKSPACE_ID }}
          connection-id: ${{ vars.DREAMBASE_CONNECTION_ID }}
          fail-on: 80, regression
```

## Before you rely on it

**Tokens may expire.** Dreambase documents no API keys, and a normal login token
probably doesn't last long enough for a scheduled job. Its OAuth server also
offers `client_credentials`, which suits CI better, but the docs don't say who
can use it. See [open question 3](../docs/open-questions.md#3-who-can-use-client_credentials).

**The default can't grade a change made in the same job.** It reads Dreambase's
latest stored check. Those run hourly for health and performance, and daily for
the rest. That suits a scheduled job that watches for gradual decline.

To grade a migration you have just applied, for example to a staging project, use
`source: health-report`. It starts a new report and waits for it. Health reports
are a legacy feature that Dreambase says it has replaced, so this may stop
working.

## Inputs

| Input | Default | |
| --- | --- | --- |
| `token` | required | Access token, from a secret |
| `workspace-id` | required | From `dream workspaces list` |
| `connection-id` | required | From `dream connections list` |
| `fail-on` | `regression` | A minimum score such as `80`, `regression`, both, or `none` |
| `source` | `auto` | `auto`, `monitoring` or `health-report` |
| `baseline-hours` | `24` | How far back `regression` looks when using monitoring |
| `on-inconclusive` | `warn` | `warn` or `fail` when there isn't enough data |
| `timeout-seconds` | `300` | How long to wait for a health report |
| `api-url` | Dreambase | Change only to test against a mock server |

`auto` uses monitoring, and starts a health report only if monitoring has no
score. Reading needs the `health-reports:read` scope, and starting a report also
needs `health-reports:write`. Dreambase limits both to workspace owners and
admins.

## Outputs

| Output | |
| --- | --- |
| `result` | `passed`, `failed` or `inconclusive` |
| `score`, `previous-score` | Scores from 0 to 100, or empty if not measured |
| `source` | `monitoring` or `health-report` |
| `checked-at` | When the check or report ran |
| `report-id` | The health report's id, if one was used |

## How it decides

- **Minimum:** fails if the score is below it.
- **Regression with monitoring:** compares with the score `baseline-hours` ago.
- **Regression with a health report:** compares with the previous completed
  report.
- **Not measured is not zero.** A missing score is `inconclusive`, not a failure.
- **Different categories aren't compared as totals.** If a category was measured
  in only one of the two checks, only the shared categories are compared.
