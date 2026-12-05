# Controlled Search adapter contract and release decision — 2026-12-05

PR93 merged 9f096389, five CI suites passed. Regression run 47514336261: six searches, 30 model attempts, five peak concurrency, 29 valid fixture answers (one intentionally bad citation), one empty evidence question, $3.06 hypothetical reservation, no actual billed amount.

## Search candidate
Brave Search plan advertises USD 5 per 1000 requests. Six web requests at that published rate are USD 0.03, excluding taxes/account terms. The reference price is not an account-specific authorization or verified hard cap. Search results use a single GET to /res/v1/web/search, count 4, Vietnamese language, no pagination, no automatic retries, redirect error, response body contract 256 KiB. The test transport receives this descriptor; a future network transport must enforce abort and streamed decoded-body limits (the fixture checks completed response size). The API requires a key and account activation; no account or key was created. Confirm terms for AI reuse and appropriate language/location settings before enabling. Brave has a separate LLM Context endpoint; not used in this candidate.

Official sources:
- https://api-dashboard.search.brave.com/app/plans?tab=normal
- https://api-dashboard.search.brave.com/api-reference/web/search/get
- https://api-dashboard.search.brave.com/documentation/quickstart
- https://api-dashboard.search.brave.com/documentation/guides/rate-limiting

## Inference contract
Use five exact model IDs pinned to one provider each (Anthropic, OpenAI, Google, xAI, DeepSeek), using the documented gateway.only allowlist. No native tools, no explicit model fallbacks, no SDK retries, request 1000 output tokens. Prompt and system UTF-8 byte limits are application resource bounds, not contractual provider billed-token limits. A one-provider allowlist does not establish the number of internal attempts or credential fallback. The contract fixture validates serialization shape and response; actual SDK/provider acceptance remains untested.
- https://vercel.com/docs/ai-gateway/models-and-providers/provider-options
- https://vercel.com/docs/ai-gateway/observability-and-spend/budgets

## Release decision
Do not expose a live route. The livePreflight gate deliberately returns ready:false. Current provider price catalog and public documentation do not establish a verified maximum billed amount for all inference attempts. Account-specific hard-cap terms, approved method, approved production schema, and reservation for each search and model operation are required. If the original NetCMS Native Search must be run, Controlled Search is not a substitute. A soft-budget run cannot be authorized from the existing strict $5 instruction. Two practical paths: obtain a contractual hard cap for a dedicated isolated credential/route; or obtain explicit revised permission for a soft target with documented residual overrun risk and stop rules. Do not create keys, buy credits, change budgets or run a paid job without the respective authorization. No live dispatch in this PR.
