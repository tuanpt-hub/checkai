# Release readiness R01–R08

Status: preparation only. No production changes authorized by this document.

## R01 — staging
Use separate Vercel preview and Supabase project, synthetic data and isolated notification destinations. Verify preview URL, auth, registration, email verification, scan, report, PDF, admin permissions and operations dashboard. Verify background worker and outbox end to end, including timeout and recovery. Do not route staging jobs to production: migrations 014 and 017 contain a hard-coded production endpoint; review environment-specific scheduler configuration before applying either.

## R02 — migration and configuration
Inventory applied migration versions and existing schema before executing anything. Review 002–018 in numeric order, including prior manual migrations and dependencies. Validate 013/015/016/018 on staging and test 014/017 scheduling with actual extensions and a staging endpoint. Keep background admission disabled until worker and scheduler acceptance. Do not blindly replay migrations on existing data.

## R03 — security
Verify RLS and service-only RPC permissions; anonymous and ordinary authenticated callers must not see leads, reports, outbox or usage data except intended token-scoped public reports. Verify admin API denies non-admin. Review environment variable names against .env.example, without printing their values. Confirm callback URLs, cookie flags, rate limits and separation of staging/production credentials. Verify scheduler authorization without logging credentials.

## R04 — release gate
All five CI suites green at candidate SHA. Record Lighthouse mobile scores and review any score below 90; field p75 LCP/CLS/INP remain unverified. Confirm real background worker and email recovery, report coverage, provider cost and throughput using explicitly approved budget. Record staging QA signoff and release owner approval. No automatic deployment or migration by this runbook.

## R05 — backup and rollback
Record previous Vercel deployment ID, schema version and tested restore point. Verify backup availability and restore to isolated database. Prefer forward fixes for additive schema; do not drop tables or discard queues to roll back. If a release is unsafe, stop new background admissions, preserve running jobs and existing reports, and coordinate drain/recovery before disabling scheduler. Revert app deployment only after checking compatibility with database and outstanding jobs. Restore data only after impact review and explicit approval.

## R06 — production deployment (approval required)
Record reviewed SHA, migration plan and rollback owner. Apply only approved missing migrations, confirm schema/permission checks, deploy approved app version, validate smoke checks. Keep background activation separate.

## R07 — controlled activation (approval required)
Start with limited daily admissions and approved provider budget. Verify queue progress, lease recovery, quota, outbox and report completion. Increase admission only after stable observation. Pause new admissions if failures or cost exceed approved threshold; do not abandon admitted sessions.

## R08 — monitoring
Track queue age/backlog, failures, lease expiry, outbox retry/sent counts, report completion, calls used/limit and measured provider usage versus invoices. Proposed alert thresholds for review: any quota violation, oldest ready job >10 min, >5% failures over at least 20 completed jobs, any exhausted email retry. Track actual provider invoices separately from estimated usage. Assign owner and response procedure.

## Evidence
PR #77 full-flow local fake acceptance: 161/161 sessions, P95 99/507/1482/3439 ms at 1/10/50/100 concurrency. Database queue benchmark from #76: 100 unique claims, zero backlog, 51.68 jobs/s; not real AI throughput. Lighthouse #76: 89 landing, 88 check (target 90). These are synthetic results, not production guarantees.

Release remains blocked until the staging, live worker, scheduler, budget, backup and signoff gates are satisfied.
