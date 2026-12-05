-- Read-only production schema preflight. No customer data or secret values.
select
 to_regclass('public.hc_usage_events') is not null as usage_table_present,
 (select relrowsecurity from pg_class where oid=to_regclass('public.hc_usage_events')) as usage_rls_enabled,
 has_table_privilege('anon','public.hc_usage_events','SELECT') as anon_usage_select,
 has_table_privilege('authenticated','public.hc_usage_events','SELECT') as authenticated_usage_select,
 has_table_privilege('service_role','public.hc_usage_events','INSERT') as service_usage_insert,
 exists(select 1 from information_schema.columns where table_schema='public' and table_name='hc_usage_events' and column_name='gateway_generation_ids') as trace_column_present,
 exists(select 1 from information_schema.columns where table_schema='public' and table_name='health_checks' and column_name='budget_limit_microusd') as budget_limit_present,
 exists(select 1 from information_schema.columns where table_schema='public' and table_name='health_checks' and column_name='budget_reserved_microusd') as budget_reserved_present,
 to_regclass('public.hc_budget_reservations') is not null as budget_ledger_present,
 to_regprocedure('public.hc_reserve_budget_call(uuid,uuid,uuid,text,text,text,bigint,text)') is not null as reservation_rpc_present,
 (select count(*) from public.hc_background_jobs where status not in ('done','failed')) as active_jobs,
 (select count(*) from public.health_checks where status='running') as active_checks,
 (select count(*) from public.health_checks where status='pending' and verify_expires_at>now()) as unexpired_pending,
 (select count(*) from public.hc_mail_outbox where status not in ('sent','failed')) as pending_mail;
