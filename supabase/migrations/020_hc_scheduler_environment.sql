-- Requires 016 and pg_cron/pg_net/Vault. Configure the environment's
-- reviewed HTTPS tick URL in Vault as hc_tick_url before enabling background admission.
-- No fallback to production; missing/duplicate/invalid configuration means no dispatch.
begin;
select cron.unschedule('hc-background-tick') where exists(select 1 from cron.job where jobname='hc-background-tick');
select cron.schedule('hc-background-tick','* * * * *',$cron$
 with endpoint as (
  select min(decrypted_secret) as url from vault.decrypted_secrets where name='hc_tick_url'
  having count(*)=1
 )
 select net.http_post(url:=endpoint.url,
 headers:=jsonb_build_object('content-type','application/json','x-jobs-secret',(select decrypted_secret from vault.decrypted_secrets where name='jobs_secret' limit 1)),
 body:='{}'::jsonb,timeout_milliseconds:=5000)
 from endpoint
 where endpoint.url ~ '^https://[a-zA-Z0-9][a-zA-Z0-9.-]*[a-zA-Z0-9]/api/hc[?]op=tick$'
 and (exists(select 1 from public.hc_background_jobs where status in ('queued','running') and next_run<=now() and (lock_until is null or lock_until<now()))
 or exists(select 1 from public.hc_mail_outbox where status in ('queued','running') and next_run<=now() and (lock_until is null or lock_until<now())))
 and exists(select 1 from vault.decrypted_secrets where name='jobs_secret');
$cron$);
commit;
