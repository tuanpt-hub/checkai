# O09-B / O10-B / O11-B: offline reconciliation and locked admission — 2026-12-05

PR99 merged 2a1b8fe81191c265cb5bb4ce9484ee0f79ef483f; five PR CI suites passed. Vercel production alias verified at exact commit READY and config HTTP 200/open=false/admission=paused. Supabase read-only: 0 active jobs, 0 pending outbox, 0 active checks, 0 unexpired pending checks; gateway_generation_ids column absent. Project aggregate Gateway usage for 2026-12-04 06:20 to 2026-12-05 12:10 UTC again empty. No new paid request, schema or environment change.

## O09-B: sensitivity, not a search cap
Using PR99 NetCMS observed component estimate (catalog dated 2026-11-22), search $0.5855 and tokens $0.49710665. With a $0.50 total target and no allowance for missing Gemini search cost, the required reductions in known search cost are approximately:
- no token savings: 99.51%;
- 25% token savings: 78.29%;
- 50% token savings: 57.06%;
- 75% token savings: 35.82%.

Any allowance for unknown costs increases the required reduction. The pure helper computes this explicitly and refuses impossible scenarios. This is arithmetic, not measured savings, and does not assume reduced search counts preserve results. Do not change the five engines, six unseeded questions or native tools. Controlled Search remains an offline comparison method, not a replacement for Native Search. Paired quality and billing evidence still required before enabling DeepSeek result count 4 or reducing Grok steps further.

## O10-B: normalized export contract
Use `node scripts/hc-reconcile-export.mjs /path/to/private-normalized.json` on a local, private file. No network or database access. Input object:
- expectedCalls: nonnegative integer from the terminal job's calls_used
- events: [{id, gateway_generation_ids:[...]}], one row per logical usage event
- charges: [{generation_id,cost_microusd}], exactly one normalized nonnegative integer USD micro-unit total per generation, USD only
- exportComplete: true only after an operator verifies the export is complete for this job, contains all billable components and includes failed attempts where charged

This is an internal normalized contract, not a claim that a vendor exports these exact columns. An operator must validate provider, currency, timestamps and job ownership before normalization; do not guess IDs from time/model or merge duplicate export records without verifying their semantics. Keep raw exports outside the public repo. Cross-event ID collisions, duplicate charge rows, invalid amounts, missing refs and extra rows cannot yield a full matched total. A matched export is not an independently verified invoice or hard cap. Missing IDs in historic jobs cannot be reconstructed from existing usage. The current Production trace schema is absent; migration and runtime flag remain separate approval steps. No paid Custom Reporting enabled.

## O11-B: non-billable locked-journey acceptance
Extend actual local HTTP fixture to verify pause blocks registration before creating rows/email, blocks a pending verification before any queue or usage, and preserves access to an existing completed report without additional job/call/usage. These tests use local fakes; not actual production CAPTCHA, inbox or PDF acceptance. Production remains paused. No operator bypass endpoint or real fixture registration added.

## O12
No staging, no public reopening, no change to existing canary lock. Require exact candidate CI, production recheck after authorized merge, attributable billing, public browser/PDF/inbox acceptance, isolated restore and independent alerting before controlled launch. Do not treat a successful fake journey as permission to reopen intake.
