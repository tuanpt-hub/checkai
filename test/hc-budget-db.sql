-- Disposable database only; hypothetical $1 holds, not real model prices.
begin;
set local role service_role;
do $$
declare h uuid:=gen_random_uuid(); l uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); n integer;
begin
 insert into public.health_checks(id,brand,website,domain,email,status,engines,calls_limit,session_expires_at,budget_limit_microusd)
 values(h,'Budget fixture','https://fixture.invalid','budget.invalid','fixture@example.invalid','running',array['openai'],3,now()+interval '1 hour',5000000);
 insert into public.hc_background_jobs(hc_id,status,lease_id,lock_until) values(h,'running',l,now()+interval '3 minutes');
 if public.hc_take_call(h) is not null or public.hc_take_probe_call(h) is not null then raise exception 'legacy bypass';end if;
 if public.hc_reserve_budget_call(h,gen_random_uuid(),a,'probe','openai','fixture/model',1000000,'fixture')<>'lease_lost' then raise exception 'stale lease accepted';end if;
 if public.hc_reserve_budget_call(h,l,a,'probe','openai','fixture/model',1000000,'fixture')<>'ok' then raise exception 'reservation failed';end if;
 if public.hc_reserve_budget_call(h,l,a,'probe','openai','fixture/model',1000000,'fixture')<>'budget_duplicate' then raise exception 'duplicate accepted';end if;
 if public.hc_reserve_budget_call(h,l,gen_random_uuid(),'probe','openai','fixture/model',4000001,'fixture')<>'budget_exhausted' then raise exception 'overspend admitted';end if;
 if public.hc_reserve_budget_call(h,l,gen_random_uuid(),'probe','openai','fixture/model',1000000,'fixture')<>'ok' then raise exception 'second probe failed';end if;
 if public.hc_reserve_budget_call(h,l,gen_random_uuid(),'probe','openai','fixture/model',1000000,'fixture')<>'hc_limit' then raise exception 'judge reserve exceeded';end if;
 if public.hc_reserve_budget_call(h,l,gen_random_uuid(),'judge','openai','fixture/model',3000000,'fixture')<>'ok' then raise exception 'judge failed';end if;
 if not exists(select 1 from public.health_checks where id=h and calls_used=3 and budget_reserved_microusd=5000000) then raise exception 'counter mismatch';end if;
 select count(*) into n from public.hc_budget_reservations where hc_id=h;
 if n<>3 then raise exception 'ledger mismatch';end if;
 begin
  update public.health_checks set budget_limit_microusd=null where id=h;
  raise exception 'budget removal with existing reservations accepted';
 exception when check_violation then null; end;
 if has_table_privilege('service_role','public.hc_budget_reservations','UPDATE') or has_table_privilege('service_role','public.hc_budget_reservations','DELETE') then raise exception 'ledger mutation permitted';end if;
end $$;
reset role;
do $$
begin
 if has_table_privilege('anon','public.hc_budget_reservations','SELECT') or has_table_privilege('authenticated','public.hc_budget_reservations','INSERT')
 or has_function_privilege('anon','public.hc_reserve_budget_call(uuid,uuid,uuid,text,text,text,bigint,text)','EXECUTE')
 or has_function_privilege('authenticated','public.hc_reserve_budget_call(uuid,uuid,uuid,text,text,text,bigint,text)','EXECUTE')
 then raise exception 'budget controls exposed';end if;
end $$;
rollback;
