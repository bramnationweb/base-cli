# Building on the Dreambase API: a developer's review

This is what I ran into while writing an OpenAPI spec, a client, a CLI and a
GitHub Action for the Dreambase REST API, and what I would change.

It is based only on public pages, read on 30 December 2026. I had no account and
never called the API, so some gaps may be in the docs and not in the product.

## In short

The API's foundations are good. What is missing is mostly for software that runs
without a person, such as CI jobs. I would fix these three things first:

1. **Finish documenting `run_supabase_check`.** Without it, a build can't grade
   the change it is testing.
2. **Offer a CI token that can start a check and do nothing else.** Today that
   needs a scope that can also dismiss findings.
3. **Publish an OpenAPI spec and generate the API reference from it.** That
   would fix most of the other gaps here, and stop them coming back.

## What already works well

- **It says when to use REST and when to use MCP.** The
  [API reference](https://dreambase.com/docs/api-reference) gives concrete cases
  for each.
- **It is honest about side effects.** It warns that refreshing a dataset can
  cost money, and not to retry blindly. That shaped this client, which never
  retries a write.
- **Every endpoint lists its scope,** so a tool can tell you which one you lack.
- **Login follows current standards.** The
  [OAuth metadata](https://app.dreambase.com/.well-known/oauth-authorization-server)
  covers PKCE, client registration and revocation. A CLI can log in without
  anyone creating an app by hand.
- **Pagination is explained properly,** including why a short page isn't always
  the last one.

## What I would fix

### 1. A build can't grade its own change

A natural use of a health score is to fail a pull request whose migration makes
it worse. `GET …/monitoring` can't do that. It returns the last stored check,
and security and indexing are only
[checked daily](https://dreambase.com/docs/observability-projects).

`run_supabase_check` looks like the answer: it is "REST only" and runs a full
check immediately. But its path, method and response aren't documented.

**Suggestion:** document it, and have it return a check id that can be polled:

```http
POST /v1/workspaces/{workspace_id}/connections/supabase/{connection_id}/checks

202 Accepted
{ "id": "chk_123", "status": "running" }
```

This is a proposal, not the real endpoint. The id matters most: without it, a
job can't tell its own check from a scheduled one that finished at the same
time.

### 2. CI has no suitable token

The reference describes only the authorization code flow, which needs a person
and a browser. The OAuth metadata also lists `client_credentials`, and the
changelog mentions [approved agents](https://dreambase.com/changelog/10-15-2026)
with tokens [pinned to one workspace](https://dreambase.com/changelog/10-19-2026).
I found nothing on how to get one.

The scopes are also too broad for CI. `health-reports:write` is needed to start
a check, but it also allows
[dismissing findings](https://dreambase.com/docs/observability-projects) and
[deleting triggers](https://dreambase.com/docs/triggers). As documented, a build
that can start a check can also hide the problems it is meant to catch.

**Suggestion:** document how to create a workspace-pinned machine client. Add a
narrower scope, such as `checks:run`, that starts a check and nothing else.

### 3. The API reference disagrees with the rest of the docs

The reference lists nine endpoints and says anything else "should be treated as
unavailable". Other pages document many more:

| Page | Endpoints with a full path | REST tools with no path |
| --- | --- | --- |
| [Metrics](https://dreambase.com/docs/metrics) | 7 | 0 |
| [Triggers](https://dreambase.com/docs/triggers) | 6 | 0 |
| [Domains](https://dreambase.com/docs/domains) | 5 | 0 |
| [Organizations](https://dreambase.com/docs/observability-organizations) | 2 | 2 |
| [Projects](https://dreambase.com/docs/observability-projects) | 1 | 7 |
| [Monitoring](https://dreambase.com/docs/observability-monitoring) | 1 | 4 |
| **Total** | **22** | **13** |

The [19 October changelog](https://dreambase.com/changelog/10-19-2026) says the
new metrics tools and scopes are listed in the reference. They aren't.

A careful developer who trusts the reference would never find most of the API.

**Suggestion:** generate the reference from an OpenAPI spec, so an endpoint can't
be released without appearing there. Until then, remove the "unavailable"
sentence and link to the other pages.

### 4. No response is shown

The docs give request examples but no response bodies. I couldn't tell whether a
list arrives in `data` or `items`, or what `/monitoring` calls its score. In
[this project's spec](../spec/openapi.yaml), most response properties are marked
as assumptions for that reason.

It matters most when something wasn't measured. For health reports,
[a grade of 0](https://dreambase.com/docs/dreambase-mcp) means that nothing was. The docs don't say what `/monitoring` does, and a tool
that guesses wrong either raises a false alarm or hides a real one.

**Suggestion:** show one full response per endpoint, including an unmeasured
category. Use `null` for "not measured", never 0.

### 5. A replaced feature still looks current

The [28 October changelog](https://dreambase.com/changelog/10-28-2026) says
"Health Reports are replaced". The API reference still presents their three
endpoints as live, with a tutorial. I nearly built the CLI's main command on
them.

**Suggestion:** mark them as deprecated in the reference, name the replacement
and give an end date. The API can say so too, with the standard `Deprecation`
and `Sunset` headers. A short policy would help as well: what "live alpha"
allows to change, and how much notice you give.

### 6. The first request takes detective work

The reference says to use the OAuth flow but gives no URLs, registration steps
or token lifetimes. I found the endpoints by trying the standard discovery
address on `app.dreambase.com`. Whether those tokens work on
`api.dreambase.com` isn't stated.

**Suggestion:** add a "Your first request" page that goes from no account to a
`GET /workspaces` response. An official CLI could make that two commands.

### 7. Smaller gaps

- **Limits:** say whether requests are rate limited. If so, return 429 with
  `Retry-After`. Give the default and maximum page size.
- **403 errors:** name the missing scope or role in `details`. "Needs
  `datasets:write`" and "needs an admin" have different fixes.
- **Identity:** MCP has `whoami`, which returns the user and granted scopes.
  REST needs one too, so tools can check a token.
- **Parameter values:** list what the connection `type` filter accepts and the
  format of `asOf`.

## What I couldn't judge

Speed, reliability, real error messages, the login screens, and whether the API
already does some of what I suggest. Real access would settle most of the
[open questions](open-questions.md).
