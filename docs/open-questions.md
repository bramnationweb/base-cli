# Open questions

What the public docs leave unclear, and what this project does in the meantime.
Last checked against the docs on 29 December 2026. Nothing here has been tested
against the real API.

## Blocking or high impact

### 1. Are the health-report endpoints still live?

The [API reference](https://dreambase.com/docs/api-reference) lists three
`health-reports` endpoints as live alpha. The
[28 October 2026 changelog](https://dreambase.com/changelog/10-28-2026) says
"Health Reports are replaced" and that check reports now live in Observability.

**For now:** `GET …/monitoring` is the primary source of health data. The
health-report operations are in the spec, marked `deprecated` by this project,
and `dream health run`, `list` and `get` are isolated legacy commands.

### 2. What is the path for `run_supabase_check`?

The [Projects page](https://dreambase.com/docs/observability-projects)
describes it as "REST only", with the `health-reports:write` scope, and says it
runs a project's full check immediately. It says REST paths sit under
`/workspaces/{workspace_id}/connections/supabase/{connection_id}/`, but never
gives this one's final segment or method. Also unknown:

- What it returns, and whether it is synchronous.
- How to tell that the check it started has finished. Is watching for a newer
  check in `/monitoring` the intended way?
- Whether it is rate limited or conflicts with a scheduled check.

**For now:** it is left out of the spec. Guessing a path would be inventing an
endpoint.

**Why it matters:** `/monitoring` returns the latest *stored* check. Health and
performance update hourly; security, indexing, errors and capacity update daily.
A CI job that applies a migration and then reads `/monitoring` would grade the
old state. A build gate needs this endpoint, or the legacy health reports, to
grade the change it is testing.

### 3. Who can use `client_credentials`?

The [OAuth metadata](https://app.dreambase.com/.well-known/oauth-authorization-server)
advertises the `client_credentials` grant with `client_secret_basic`,
`client_secret_post` and `private_key_jwt`. The API reference only mentions the
authorization code flow. The changelog mentions "approved agents" with
[scoped tokens](https://dreambase.com/changelog/10-15-2026) and agent tokens
[pinned to one workspace](https://dreambase.com/changelog/10-19-2026). Unknown:

- Can any workspace owner create such a client, or does Dreambase approve each?
- Is it created in the app, or through dynamic client registration?
- Does its token work on the REST API, including the owner/admin-only
  observability endpoints?
- Can it start a check without also being able to dismiss findings? Both need
  `health-reports:write`.

**For now:** the CLI takes a token through `DREAM_TOKEN`. A user's
access token is a poor fit for CI, because it presumably expires and carries
that person's access.

### 4. Do tokens from `app.dreambase.com` work on `api.dreambase.com`?

The published metadata describes the app and its MCP server. The only protected
resource listed is `https://app.dreambase.com/mcp`. The API reference says to
"use the Dreambase OAuth authorization-code flow" without giving URLs. Unknown:

- Whether the REST API needs its own `resource` or audience value.
- Whether dynamically registered clients can request REST scopes.
- Whether loopback redirect URIs may use any port, as RFC 8252 recommends.
- Access and refresh token lifetimes.

**For now:** the spec uses the published OAuth URLs and says this is assumed.
`dream login` registers a new client each time, because its local callback port
changes.

## Response shapes

### 5. What do successful responses look like?

The docs show no response bodies. Confirmed names are `nextCursor`, `error`,
`code`, `details`, `queryable`, the finding `key`, and the report statuses
`generating` and `completed`. Everything else is `x-inferred`, including:

- The name of the array in list responses (assumed `data`).
- Whether single resources come back bare or wrapped.
- camelCase naming, assumed from `nextCursor`.
- Every property of the `/monitoring` response. The docs only say it holds the
  grade, category scores, open findings and recent checks.

### 6. How is "not measured" represented?

For health reports, a grade of 0 means nothing was measured, and a missing score
was not measured. The docs don't say what `/monitoring` does.

**For now:** null or missing means unmeasured. Tools must report that as "no
data", never as a score of zero or a regression.

### 7. Can a health report fail?

Only `generating` and `completed` are documented. **For now:** any other status
is treated as final and not successful.

### 8. What does refreshing a dataset return?

Neither the status, the body, nor whether it is synchronous is documented.
**For now:** assumed to be `200` with the updated dataset.

## Behaviour

### 9. Do `/workspaces` and `/connections` accept `limit` and `cursor`?

The reference says "list endpoints are keyset-paginated", but names the
parameters only for dashboards, datasets and health reports. **For now:** both
are marked inferred, so a long list is not silently cut short.

### 10. What are the page size default and maximum?

Not documented. Responses are also capped at 32 KiB, so a short page doesn't
mean the last page.

### 11. Is there rate limiting?

No 429 status, `Retry-After` header or limit is documented. **For now:** 429 is
marked inferred.

### 12. Does a 403 say which scope or role is missing?

Not documented. **For now:** clients work it out from the scopes in the spec.

### 13. Which values does the connections `type` filter accept?

The docs name the kinds "Supabase, API, and MCP", not the literal values.

### 14. What format does `asOf` take?

Assumed to be RFC 3339.

### 15. Is there a REST equivalent of the MCP tool `whoami`?

It returns the user id, client and granted scopes, but only MCP documents it.
**For now:** `dream whoami` shows what the login recorded and the workspaces it
can reach. It can't show a user, or the scopes of a `DREAM_TOKEN`.

### 16. How does v1 change over time?

The API is "live alpha", and observability tools "can change without notice".
There is no documented versioning or deprecation policy.
