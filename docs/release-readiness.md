# Release readiness R01–R08

Status: preparation only. No production changes authorized by this document.

## R01 — staging
Use separate Vercel preview and Supabase project, synthetic data and isolated notification destinations. Verify preview URL, auth, registration, email verification, scan, report, PDF, admin permissions and operations dashboard. Verify background worker and outbox end to end, including timeout and recovery. Do not apply legacy scheduler migrations 014/017 to staging. Use 020 after its dependencies, configure hc_tick_url in Vault for the reviewed environment, and verify endpoint isolation before enabling admission. Missing or invalid endpoint disables dispatch.

## R02 — migration and configuration
Inventory applied migration versions and existing schema before executing anything. Review 002–020 in numeric order, including prior manual migrations and dependencies. Validate 013/015/016/018 on staging and test 019 retry cap and 020 scheduling with actual extensions and a staging endpoint. Keep background admission disabled until worker and scheduler acceptance. Do not blindly replay migrations on existing data.

## R03 — security
Verify RLS and service-only RPC permissions; anonymous and ordinary authenticated callers must not see leads, reports, outbox or usage data except intended token-scoped public reports. Verify admin API denies non-admin. Review environment variable names against .env.example, without printing their values. Confirm callback URLs, cookie flags, rate limits and separation of staging/production credentials. Verify scheduler authorization without logging credentials.

## R04 — release gate
All five CI suites green at candidate SHA. Record Lighthouse mobile scores and review any score below 90; field p75 LCP/CLS/INP remain unverified. Confirm real background worker and email recovery, report coverage, provider cost and throughput using explicitly approved budget. Record staging QA signoff and release owner approval. No automatic deployment or migration by this runbook.

## R05 — backup and rollback
Record previous Vercel deployment ID, schema version and tested restore point. Verify backup availability and restore to isolated database. Prefer forward fixes for additive schema; do not drop tables or discard queues to roll back. If a release is unsafe, stop new background admissions, preserve running jobs and existing reports, and coordinate drain/recovery before disabling scheduler. Revert app deployment only after checking compatibility with database and outstanding jobs. Restore data only after impact review and explicit approval.

## R06 — production deployment (approval required)
Record reviewed SHA, migration plan and rollback owner. Apply only approved missing migrations, confirm schema/permission checks, deploy approved app version, validate smoke checks. Keep background activation separate.

## R07 — controlled activation (approval required)
Start with limited daily admissions and approved provider budget. Verify queue progress, lease recovery, quota, outbox and report completion. Increase admission only after stable observation. Pause new admissions with HC_ADMISSION_PAUSED=1 while retaining HC_BACKGROUND_ENABLED=1 for drain/recovery; do not abandon admitted sessions. Apply configuration to every active instance. This application-level switch is not an atomic database-wide barrier during rolling deployment.

## R08 — monitoring
Track queue age/backlog, failures, lease expiry, outbox retry/sent counts, report completion, calls used/limit and measured provider usage versus invoices. Proposed alert thresholds for review: any quota violation, oldest ready job >10 min, >5% failures over at least 20 completed jobs, any exhausted email retry. Track actual provider invoices separately from estimated usage. Assign owner and response procedure.

## Evidence
PR #77 full-flow local fake acceptance: 161/161 sessions, P95 99/507/1482/3439 ms at 1/10/50/100 concurrency. Database queue benchmark from #76: 100 unique claims, zero backlog, 51.68 jobs/s; not real AI throughput. Lighthouse #76: 89 landing, 88 check (target 90). These are synthetic results, not production guarantees.

Release remains blocked until the staging, live worker, scheduler, budget, backup and signoff gates are satisfied.

## Preflight and acceptance evidence
Run `node --env-file=.env scripts/release-preflight.mjs --target=staging` or `--target=production` on the operator workstation with that environment's configuration. The script checks configuration only, never outputs values or makes network requests. Record the output, CI run IDs, actual scheduler destination (host only), and a backup/restore rehearsal before approval. Do not store credentials in the evidence. Set HC_BACKGROUND_ENABLED=0 for initial release; activate only with separate approval. The legacy migrations 014/017 are historical; do not run them against staging or re-run them after 020.

## Environment inventory (2026-12-02, read-only inspection)
The connected checkai database is PostgreSQL 17.11 with pg_cron, pg_net and Vault installed. Migration history ends at 012. Health Check background queue, usage events and mail outbox tables are absent. Existing Health Check and lead tables inspected have RLS enabled. The repository's 013–020 migrations have not been applied to this database. No separate checkai staging project was identified among the accessible Supabase projects. Confirm the production mapping in Vercel before any action. Do not apply legacy scheduler migrations 014/017 to staging; use the reviewed migration sequence with 020 and explicit environment-specific configuration. Do not enable background processing before migration, backup/restore and staging signoff.

The CI logical backup/restore rehearsal uses only a disposable PostgreSQL fixture and a second disposable database. It verifies report/queue/outbox persistence, RLS, RPC grants and scheduler metadata, and reruns database acceptance after restore. This is not a verified production backup or Supabase point-in-time restore. Record actual backup availability and restore test separately. Performance diagnostics now record weighted Lighthouse metrics and measured opportunities; targets remain report-only until met and calibrated.

## Follow-up to PR #80
PR #80 was merged with a failed database acceptance run (46900753872): the runner pg_dump/pg_restore generated a transaction_timeout setting unsupported by the PostgreSQL 16 service. Use the PostgreSQL 17 service (matching the inspected database major version) and its own dump/restore executables. Re-run all checks before release; synthetic restore does not establish a production restore point.
Lighthouse run 46900754272 measured landing 77 (CLS 0.225, render-blocking opportunity 1413 ms) and Health Check 95. Direct stylesheet loading and optional webfont rendering on landing are intended to reduce late shifts; slow connections may retain fallback typefaces for that navigation. Re-measure; no target achievement is claimed until CI completes.

## Follow-up to PR #81
Database CI run 47141731307 passed the synthetic logical restore rehearsal on PostgreSQL 17. Lighthouse run 47141731347 measured home 90 (CLS 0) and Health Check 88. Both pages now load shared CSS directly, and the report page was updated consistently. Optional fonts can retain a fallback on slow connections. The lab records three independent trials and median/minimum/maximum, still report-only. The local worker integration test exercises actual HTTP routes against fake providers/RPC contracts; real Supabase RPC acceptance is separate, and real staging provider calls remain unverified. No live credentials or infrastructure changes are required by these tests.

## Follow-up to PR #82 and final operations checks
All five PR #82 CI suites completed successfully. Regression run 47142643268 recorded HC_BACKGROUND_E2E_PASS (actual application worker using isolated local RPC/provider doubles). Lighthouse run 47142643375 measured home 89/89/89 and Health Check 88/88/88: stable, but below the target of 90. The remote font stylesheet is now non-render-blocking on these two pages, retaining optional font loading and a noscript fallback; slow connections can show the system fallback. Re-measure before signoff. The integration fixture now injects an expired job lease and a rejected email, advances only the fake retry schedule, and asserts successful recovery without a duplicate successful report email.

R08: the admin-only Operations API and dashboard show warning counts for quota violations, ready jobs older than ten minutes, expired leases, failure rate above 5% with at least 20 terminal jobs, and exhausted email attempts. These alerts cover only the latest 100 jobs and only when the dashboard is loaded; incomplete usage/mail datasets are flagged. They are not global metrics or push notifications. The release owner must provision independent monitoring and verify alerts on staging before activation.

Staging preflight now requires PRODUCTION_SUPABASE_URL as an independently verified HTTPS origin (hostname comparison only, not credentials), and rejects the same database hostname. Do not assume hostname comparison proves project isolation if custom aliases are used; verify project IDs directly.

### Outstanding infrastructure acceptance (not authorized by a code PR)
- Confirm the correct Vercel team/project, production mapping, deployment checks, and an isolated staging database and preview. Record project IDs/URLs, not credentials.
- Record actual Supabase backup availability and a tested restore to an isolated target. The CI restore does not validate the real backup service.
- Apply the reviewed missing migration sequence 013,015,016,018,019,020 to staging first, excluding historical production-fixed scheduler migrations 014/017; validate actual extensions, grants, and configuration. Record approved staging migration history and verify production separately.
- Verify real provider calls, quota and invoice reconciliation under an approved test budget; verify the real scheduler and mail delivery. Keep admissions paused while draining existing jobs where needed.
- Review exact candidate SHA and five CI results, three Lighthouse trials, staging QA, operational alert delivery, and rollback plan before authorizing production migrations, promotion, or background activation. No code PR itself grants that authorization.

## Follow-up to PR #83
Database acceptance, synthetic load, dependency audit and performance workflows completed successfully. Lighthouse run 47143814387 reported home 80/88/88 (median 88) and Health Check 88/88/88, below the 90 target. Text compression opportunities remained; the local static server now supports negotiated gzip for compressible assets. Regression tests verify byte integrity, explicit gzip refusal, HEAD, and no redundant compression of WebP. This improves lab parity, not a measured production performance gain.
New background admissions fail closed when any required queue/outbox/usage table is inaccessible or scheduler authorization is unconfigured. This only checks storage reachability; it does not prove scheduler, RPC, or provider health. The existing-session drain path is preserved. Tests simulate missing tables before registration and verification.
Read-only environment inventory on 2026-12-03: Supabase checkai migration history still ends at 012; no accessible isolated checkai staging project. The connected Vercel team exposes only video-bds-ai; checkai's deployment mapping and real backup/restore remain unverified. Do not create or activate infrastructure from this PR. Confirm exact project and staging approvals before the remaining release steps.

## Follow-up to PR #84
Performance lab run 47144955458 passed the target in every trial: home 92/93/93 (median 93), Health Check 90/92/94 (median 92). These are compressed local lab results, not field measurements. Regression run 47144955451 failed at hc-background.mjs:25 because the missing-table test injection was mistakenly inside the intake handler; moved it into the HC table handler and added direct fixture-contract checks before exercising the application. Re-run full CI. Database, load and security workflows for PR84 passed. Do not merge follow-up until checks complete. Infrastructure gates remain separate.


## Production canary and O01 optimization candidate (2026-12-04)
Owner chose no staging. Production migration 013,015,016,018,019,020 completed, counts unchanged; physical backup shown in dashboard but actual restore not rehearsed. Production worker enabled and admissions paused. Internal NetFoto canary finished in 604 seconds, 30/30 answers and judgments, 35/45 calls, 35 usage events, 92 recorded search queries, zero worker errors; outbox sent on first attempt. Public report page returned HTTP 200. No CAPTCHA, registration email, public verification, inbox delivery or PDF export acceptance from this internal canary. Gateway project usage query returned no rows for the session; catalog estimate $0.9856929 is not an invoice. Gemini had 2/6 answers with sources and zero recorded query counts; do not infer no search from that metric.

O01: opt-in HC_WORKER_DRAIN=1 drains up to four stages per invocation, with 95s worker window, 55s minimum remaining before another stage, provider deadline bounded by 5s persistence reserve; expensive report finalization only on fresh invocation; cron remains durable recovery. HC_WORKER_BATCH_SIZE accepts integers 4–8, default 4. Start with 6 only after CI and separately approved live canary. No production setting changes in this PR. Worker-level SDK/HTTP retries disabled for background probes; job retries remain quota-accounted, though native provider tool/continuation requests may still incur multiple charges per logical call. Gateway normalization now reads final-result grounding as well as steps and uses null instead of false zero for unknown web search counts and missing tokens. Unique observed queries are not billed searches; partial pricing is not a full estimate. Do not reduce search depth or change models before paired quality/cost tests.

O02 follow-up gates: compare 2–3 minute target with actual canary duration (not promised); review Grok cost and search caps via paired evaluation; obtain invoice or attributable gateway spend; inspect Gemini grounding; verify public CAPTCHA/email registration and PDF export, admin monitoring and budget before reopening. Keep admission paused until authorized.


## O02/O03: cost & evidence quality candidate (2026-12-04)
NetFoto manual spot-check of B1/B6 across all five engines: none of the ten excerpts correctly identified the Vietnam event-photo/selfie product. Four engines returned foreign namesakes; Gemini stated insufficient information. Official scan title/description matched the product. This supports the recorded zero recognition for the inspected subset, not an independent manual score of all 30 answers. Keep the unseeded recognition prompts unchanged. Citation v2 distinguishes official-domain links marked cited by the existing normalizer from retrieved/unknown links, without fetching or independently verifying sources; v1 reports retain their legacy values and receive a methodology notice. Gemini grounding absence remains unknown; no retroactive update to existing reports.
Cost baseline $0.9856929 (catalog estimate, not invoice): Grok $0.5300525, remaining $0.4556404. Halving Grok alone would yield ~$0.7207, not $0.50. Opt-in HC_GROK_SEARCH_STEPS=2 (default 3) bounds SDK generation steps in background Grok probes; not a bound on native provider search calls, and may reduce quality. No change to prompts, engine list, default model, or global tools. Compare a paired canary against current baseline, record answer/judgment coverage, source evidence, latency, tokens, searches/unknown counters, attributed billed spend. Never treat null as zero. Require approval before extra paid test; no change to production flags or quotas in this PR. No project or team budget found; request approved project-specific spend ceiling and check whether actual calls can be attributed to project. Report UI continues to use browser print for PDF; public CAPTCHA/verification and authenticated admin acceptance remain outstanding.
