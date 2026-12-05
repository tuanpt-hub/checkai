# O10-D / O11-D — schema preparation and global monitoring (2026-12-05)

PR100 merged fdc226c86130f9c1ef5f960bd598e8e70bfb4ecb; all five PR CI suites passed; Production alias READY at exact commit and admission paused. No active jobs, pending mail or new usage after merge. Trace column and budget ledger absent in Production.

## Generation Trace and Budget Ledger
Review candidates remain in docs/sql, never automatically applied to Production. Trace JSON must be an array of up to 64 strings in the accepted ID format; invalid nested values, nulls, nonstrings and malformed IDs rejected by new isolated DB tests. Budget reservation insert handles a competing duplicate attempt ID with ON CONFLICT DO NOTHING and returns budget_duplicate before incrementing quota or reserved cost. Existing lease, budget and logical quota gates unchanged. CI also tests candidate constraints after restoring a synthetic database. No upper-bound adapter for real providers has been verified; guard stays fail-closed. No historical generation IDs are invented.

## Global operator snapshot
Run docs/sql/hc-operations-global-readonly.sql with a trusted operator connection. It returns aggregate counts only and does not write, enqueue, call AI or send email. Unlike the latest-100 admin dashboard this covers all terminal checks; review query runtime/index use before scheduling. Separate background jobs from records without a background row so legacy sessions do not masquerade as new telemetry failures. Observed at 12:54 UTC: 0 active/overdue jobs, 0 expired leases, 0 pending/failed mail, 0 quota violations; 2 background terminal checks with 70/70 usage rows; 9 older terminal checks (Nov 23–Dec 2) without background rows, 316 calls and 0 usage rows. Cannot reconstruct historical spend. This is a snapshot and a CI query, not independent scheduled alerting. Configure a least-privilege monitoring service and delivery channel separately; no credentials, alerts or schedules created.

## Migration release checklist
1. Verify exact current schema and reviewed candidate CI; get separate approval for production migration and rollback plan. Supabase CLI and psql unavailable in current execution host; generate numbered migration using actual CLI before applying, not an invented filename.
2. Verify real backup availability and rehearse restore to an authorized isolated target (not a staging app or production overwrite). CI restore is synthetic only.
3. Confirm explicit admission pause and empty queues; maintain existing canary lock. Apply reviewed additive trace migration first; check RLS/grants and default, then test old code with tracing off. Enable tracing only in a separately approved runtime deployment. Existing rows have empty IDs, not reconstructed IDs.
4. Apply reviewed budget candidate separately after permission, check old quota RPC compatibility and service-only grants. No production job budget may be activated without verified provider upper bounds.
5. On rollback disable tracing before deploying older code; preserve ledger evidence and avoid destructive column/table drops. Recheck paused config and queue state. A code rollback does not undo DB schema.
6. Billing export, CAPTCHA/inbox/browser/PDF, live quality validation and independent monitoring remain release blockers. No Go-live approval.
