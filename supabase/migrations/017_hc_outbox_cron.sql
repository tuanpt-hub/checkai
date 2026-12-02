-- Apply only in the reviewed environment after 016; this retains the existing scheduler endpoint.
-- Requires migration 013 and existing pg_cron, pg_net and Vault jobs_secret.
select cron.unschedule('hc-background-tick') where exists(select 1 from cron.job where jobname='hc-background-tick');
select cron.schedule('hc-background-tick','* * * * *',$cron$
 select net.http_post(url:='https://brand.ai.vn/api/hc?op=tick',
 headers:=jsonb_build_object('content-type','application/json','x-jobs-secret',(select decrypted_secret from vault.decrypted_secrets where name='jobs_secret' limit 1)),
 body:='{}'::jsonb,timeout_milliseconds:=5000)
 where (exists(select 1 from public.hc_background_jobs where status in ('queued','running') and next_run<=now() and (lock_until is null or lock_until<now()))
 or exists(select 1 from public.hc_mail_outbox where status in ('queued','running') and next_run<=now() and (lock_until is null or lock_until<now())))
 and exists(select 1 from vault.decrypted_secrets where name='jobs_secret');
$cron$);
