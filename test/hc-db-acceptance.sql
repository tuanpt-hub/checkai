-- Run only in the disposable CI database. All rows are synthetic.
begin;
set local role service_role;
do $$
declare
 h uuid := gen_random_uuid();
 l1 uuid := gen_random_uuid();
 l2 uuid := gen_random_uuid();
 m1 uuid := gen_random_uuid();
 m2 uuid := gen_random_uuid();
 n integer;
begin
 insert into public.health_checks(id,brand,website,domain,email,verify_hash,verify_expires_at)
 values(h,'Fixture','https://fixture.invalid','fixture.invalid','fixture@example.invalid','fixture-verify',now()+interval '1 hour');
 if public.hc_admit_background(h,'fixture-verify','fixture-session',current_date,100,7,array['openai'],3)->>'code' <> 'ok' then raise exception 'admission failed'; end if;
 if not exists(select 1 from public.hc_background_jobs where hc_id=h and status='queued') then raise exception 'enqueue missing'; end if;
 if public.hc_admit_background(h,'fixture-verify','fixture-session',current_date,100,7,array['openai'],3)->>'code' <> 'conflict' then raise exception 'duplicate admission accepted'; end if;
 select count(*) into n from public.hc_background_claim(l1);
 if n<>1 then raise exception 'first claim failed'; end if;
 select count(*) into n from public.hc_background_claim(l2);
 if n<>0 then raise exception 'active job reclaimed'; end if;
 if public.hc_take_probe_call(h) is distinct from 1 or public.hc_take_probe_call(h) is distinct from 2 then raise exception 'probe quota mismatch'; end if;
 if public.hc_take_probe_call(h) is not null then raise exception 'judge reserve exceeded'; end if;
 if public.hc_take_call(h) is distinct from 3 then raise exception 'judge reserve missing'; end if;
 if public.hc_take_call(h) is not null then raise exception 'total quota exceeded'; end if;
 if not public.hc_save_probe(h,l1,'openai','B1','{"text":"fixture"}') then raise exception 'probe save failed'; end if;
 update public.hc_background_jobs set lock_until=clock_timestamp()-interval '1 second' where hc_id=h;
 select count(*) into n from public.hc_background_claim(l2);
 if n<>1 then raise exception 'expired job not recovered'; end if;
 if public.hc_save_probe(h,l1,'openai','B2','{"text":"stale"}') then raise exception 'stale probe accepted'; end if;
 if public.hc_save_scan(h,l1,'{}') then raise exception 'stale scan accepted'; end if;
 if public.hc_save_judgment(h,l1,'openai','hash','{}') then raise exception 'stale judge accepted'; end if;
 if public.hc_complete_report(h,l1,'{}','stale',now()+interval '1 day') then raise exception 'stale report accepted'; end if;
 if not public.hc_save_scan(h,l2,'{"ok":true}') then raise exception 'scan save failed'; end if;
 if not public.hc_save_judgment(h,l2,'openai','hash','{}') then raise exception 'judge save failed'; end if;
 if not public.hc_complete_report(h,l2,'{"summary":"fixture"}','fixture-report',now()+interval '1 day') then raise exception 'report completion failed'; end if;
 if not exists(select 1 from public.hc_mail_outbox where hc_id=h and status='queued') then raise exception 'transactional outbox missing'; end if;
 select count(*) into n from public.hc_claim_mail(m1);
 if n<>1 then raise exception 'mail claim failed'; end if;
 select count(*) into n from public.hc_claim_mail(m2);
 if n<>0 then raise exception 'active mail reclaimed'; end if;
 update public.hc_mail_outbox set lock_until=clock_timestamp()-interval '1 second' where hc_id=h;
 select count(*) into n from public.hc_claim_mail(m2);
 if n<>1 then raise exception 'mail recovery failed'; end if;
 if not exists(select 1 from public.hc_mail_outbox where hc_id=h and attempts=2 and lease_id=m2) then raise exception 'mail retry state incorrect'; end if;
 update public.hc_mail_outbox set attempts=5,lock_until=clock_timestamp()+interval '1 minute' where hc_id=h;
 select count(*) into n from public.hc_claim_mail(m1);
 if n<>0 then raise exception 'active fifth attempt reclaimed'; end if;
 update public.hc_mail_outbox set lock_until=clock_timestamp()-interval '1 second' where hc_id=h;
 select count(*) into n from public.hc_claim_mail(m1);
 if n<>0 then raise exception 'sixth attempt claimed'; end if;
 if not exists(select 1 from public.hc_mail_outbox where hc_id=h and attempts=5 and status='failed' and lease_id is null) then raise exception 'exhausted mail not terminalized'; end if;
end $$;
reset role;
do $$
begin
 if has_table_privilege('anon','public.hc_mail_outbox','SELECT') or has_table_privilege('authenticated','public.hc_usage_events','SELECT') then raise exception 'private table exposed'; end if;
 if has_function_privilege('anon','public.hc_claim_mail(uuid)','EXECUTE') or has_function_privilege('authenticated','public.hc_complete_report(uuid,uuid,jsonb,text,timestamptz)','EXECUTE') then raise exception 'private RPC exposed'; end if;
end $$;
rollback;
