-- READ ONLY. Run with a trusted database operator, not a public client.
-- Aggregate counts only. No customer IDs, report tokens, prompts, keys or billing assumptions.
with terminal as (
 select h.id,h.calls_used,(j.hc_id is not null) as background
 from public.health_checks h left join public.hc_background_jobs j on j.hc_id=h.id
 where h.status in ('done','failed')
), usage_counts as (
 select hc_id,count(*) as n from public.hc_usage_events group by hc_id
), gaps as (
 select t.*,coalesce(u.n,0) as observed from terminal t left join usage_counts u on u.hc_id=t.id
)
select now() as observed_at,
 (select count(*) from public.hc_background_jobs where status in ('queued','running')) as active_jobs,
 (select count(*) from public.hc_background_jobs where status in ('queued','running') and next_run<now()-interval '10 minutes' and (lock_until is null or lock_until<=now())) as overdue_jobs,
 (select count(*) from public.hc_background_jobs where status='running' and lock_until<=now()) as expired_leases,
 (select count(*) from public.hc_mail_outbox where status not in ('sent','failed')) as pending_mail,
 (select count(*) from public.hc_mail_outbox where status='failed') as failed_mail,
 (select count(*) from public.health_checks where calls_used>calls_limit) as quota_violations,
 (select count(*) from gaps where background) as background_terminal_checks,
 (select coalesce(sum(greatest(calls_used-observed,0)),0) from gaps where background) as background_missing_usage_rows,
 (select coalesce(sum(greatest(observed-calls_used,0)),0) from gaps where background) as background_extra_usage_rows,
 (select count(*) from gaps where not background) as no_background_terminal_checks,
 (select coalesce(sum(greatest(calls_used-observed,0)),0) from gaps where not background) as no_background_missing_usage_rows,
 (select coalesce(sum(greatest(observed-calls_used,0)),0) from gaps where not background) as no_background_extra_usage_rows;
