# Background

What Dreambase offers developers today, according to its public pages. Checked
on 29 December 2026.

| Area | What exists |
| --- | --- |
| REST API | v1, labelled "live alpha". The [API reference](https://dreambase.com/docs/api-reference) lists nine endpoints. |
| More REST endpoints | Other docs pages describe REST access to [metrics](https://dreambase.com/docs/metrics), [data domains](https://dreambase.com/docs/domains), [triggers](https://dreambase.com/docs/triggers) and observability ([organizations](https://dreambase.com/docs/observability-organizations), [projects](https://dreambase.com/docs/observability-projects), [monitoring](https://dreambase.com/docs/observability-monitoring)). |
| Webhooks | Signed webhooks for alerts, using Standard Webhooks headers ([llms.txt](https://dreambase.com/llms.txt)). |
| Changelog | Dated release notes at [dreambase.com/changelog](https://dreambase.com/changelog). |
| Agents | A [remote MCP server](https://dreambase.com/docs/dreambase-mcp), plugin and open-source skills. |
| GitHub | [DreambaseAI](https://github.com/DreambaseAI) is the active org. [aliasesapp](https://github.com/aliasesapp) holds older templates and an API directory. |
| OpenAPI spec, SDK, CLI | None found in the public docs. |

The API reference says anything it doesn't list "should be treated as
unavailable", while the other pages document more REST endpoints. This project
covers the nine listed endpoints plus `GET …/monitoring`, whose full path is
documented with a `curl` example.

An npm package named [`dreambase`](https://www.npmjs.com/package/dreambase)
exists at version 0.0.2 and includes a `dreambase` command, but the docs don't
mention it. It is unrelated to this project.
