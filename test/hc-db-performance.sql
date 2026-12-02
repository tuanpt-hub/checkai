-- Run only against the disposable PostgreSQL CI service.
begin;
insert into public.health_checks(brand,website,domain,email,status,engines,calls_limit)
select 'Performance fixture','https://fixture.invalid','fixture-'||i||'.invalid','fixture-'||i||'@example.invalid','running',array['openai'],9
from generate_series(1,10000) i;
insert into public.hc_background_jobs(hc_id,status,next_run)
select id,case when domain in (select 'fixture-'||i||'.invalid' from generate_series(1,100) i) then 'queued' else 'done' end,now()
from public.health_checks where brand='Performance fixture';
analyze public.health_checks;
analyze public.hc_background_jobs;
explain (analyze,buffers,format json)
select hc_id from public.hc_background_jobs
where status in ('queued','running') and next_run<=now() and (lock_until is null or lock_until<now())
order by next_run,created_at limit 1;
explain (analyze,buffers,format json)
select hc_id,status,created_at from public.hc_background_jobs order by created_at desc limit 100;
select schemaname,tablename,indexname,indexdef from pg_indexes
where schemaname='public' and tablename in ('health_checks','hc_background_jobs','hc_mail_outbox','hc_usage_events');
rollback;
