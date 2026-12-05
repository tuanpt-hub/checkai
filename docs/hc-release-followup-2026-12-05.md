# O09–O12 — Release verification after PR98 (2026-12-05)

## Read-only observations
PR98 merged as 0a12a0a525b6ec4c15f5cbca9f94af2d67f122da; Vercel production Git integration automatically deployed this commit, READY, alias brand.ai.vn. Config HTTP 200, open=false, admission=paused, five engines and six questions per engine. Home and /kiem-tra HTTP 200; unauthenticated monitor HTTP 401. Health Check HTML includes Turnstile; this is not interactive CAPTCHA or public browser/PDF acceptance. Supabase read-only preflight: zero active background jobs, active checks and pending mail. Both existing canaries have 30 successful answers, five judgment rows, 35/45 logical calls, 35 usage rows, persisted non-revoked report and mail outbox sent on first attempt. Inbox delivery is not verified. No new job, model call, configuration update or migration was performed.

## O09 cost sensitivity (catalog date 2026-11-22)
NetCMS component estimate $1.08260665; observed search component $0.5855 and token component $0.49710665. Six Gemini search components missing: 99/105 components measured; the estimate is partial, not invoice. NetFoto observed search component $0.528; legacy zero Gemini search is not evidence of no search. Under the current catalog and measured counts, even hypothetical free tokens leave search alone above the $0.50 target for both canaries. A hypothetical 50% reduction in known token cost and 60% reduction in known search cost yields $0.482753325 for NetCMS, before unknown charges; this is not a measured saving and may not preserve recognition quality. DeepSeek input-only 50% saving does not approach target. Do not reduce prompts/models, activate HC_DEEPSEEK_SEARCH_COUNT or change Grok settings without separately authorized paired quality/cost testing. New pure scenario helper is offline only; it never dispatches provider calls or certifies a budget.

## O10 evidence completeness
Gateway project and team model-grouped usage for 12:00–12:05 UTC returned empty rows. Team daily billing returned HTTP 404 costs_not_found. These do not establish zero cost. Native provider routes and historic generation IDs remain unattributed. Budget ledger and generation-reference schema remain review candidates; no production migration. Monitor now separates missing and extra logical usage rows without netting, flags unknown call counts, shows measured per-engine component costs and does not count negative token values. This is sampled operational telemetry, not invoice reconciliation.

## O11/O12 remaining release gates
- [ ] Verify exact merged SHA's CI and production deployment/alias after each release; pause and empty queues before/after.
- [ ] Approved operator-only non-billable public registration/verification fixture, no live AI and no bypass of CAPTCHA. Remove fixture after evidence captured.
- [ ] Real recipient inbox, authorized report browser desktop/mobile and exported PDF with all excerpts.
- [ ] Independent monitoring/alert delivery and isolated backup restore; no staging per owner decision, use an approved isolated restore target, not production overwrite.
- [ ] Obtain attributable provider charges/generation export; review explicit hard-cap limits; approve any budget schema migration separately.
- [ ] Approve controlled launch quota, budget and rollback checklist. Leave current canary lock and admission pause in place pending acceptance.

No paid AI, new key, schema changes, explicit promotion or public intake reopening in this follow-up. Controlled Go-live: NO-GO. No additional canary authorized.
