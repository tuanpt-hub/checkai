# NetCMS native Health Check: cost-cap decision record

Owner approved one actual native-search NetCMS (netcms.vn) Health Check, AI spend <= USD 5, report to the existing approved recipient, public admission remains paused. This is NOT authorization for a soft cap, a different retrieval methodology, account-level changes, or another paid run.

PR94 passed all five CI suites; protocol test 47514775959 reports six searches, 30 model fixtures, five routes, 30 valid answers and synthetic USD 3.03 reservation. PR96 candidate exercises real loopback HTTP, including streamed decoded-size limit, compressed oversized responses, body timeout, invalid UTF-8, 429 and redirect denial. There is no external transport or API key. Passing this test cannot prove actual vendor billing.

## Send to Vercel support (draft only, not sent)

Subject: AI Gateway — strict per-workload maximum charge, prepaid credit behavior and billable attempts

We need one isolated five-model AI Health Check with a non-negotiable total AI spend ceiling of USD 5. Our existing key uses AI Gateway, including native web search. Public docs describe key budgets as soft caps; we cannot accept an overshoot.

1. Is there any enforceable prepaid-only or per-workload hard dollar ceiling that rejects a request before it can cause the total to exceed the balance, including in-flight concurrent requests? Can it become negative?
2. Can a dedicated isolated balance be used without access to another project's or team's credits, without auto-top-up and without BYOK or external provider billing? What fees, taxes or other charges lie outside that balance?
3. For provider allowlist of one, maxRetries=0, no model fallbacks, what is the maximum number of billed attempts per SDK generation or Gateway Messages call? Are aborted, failed, and partial attempts billed?
4. How can we enforce a request-level maximum for all billed input (including search/context/cache), reasoning and output tokens, and native server-side search calls across steps and pause-turn continuations? Please identify the applicable provider-specific settings and billing limits.
5. Is per-generation reconciliation available without paid Custom Reporting, including failed attempts and Claude Messages? Which ID and endpoint should be used?

Please confirm the applicable contractual/account-specific limitations; a catalog rate or soft alert is not sufficient.

Official references: https://vercel.com/docs/ai-gateway/observability-and-spend/budgets ; https://vercel.com/academy/ai-gateway/set-a-budget ; https://vercel.com/docs/ai-gateway/models-and-providers/provider-options .

## Decision

Until evidence resolves the above, native NetCMS is NO-GO. Controlled Search is separate research; no further synthetic tests can resolve a vendor billing contract. Do not keep opening speculative implementation PRs to imply progress on the hard cap. Next meaningful gate is provider confirmation or an explicit revised instruction from the owner to accept soft-cap risk. If hard cap is confirmed, review the exact mechanism, approve and apply necessary production migration/isolated credential/config, verify admission pause and queue eligibility, then run exactly one authorized session with full cost reconciliation. No production change or paid action in this PR.
