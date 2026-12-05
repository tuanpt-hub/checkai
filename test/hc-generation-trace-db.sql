-- Disposable CI only. Verify JSON shape and service-only access.
begin;
set local role service_role;
do $$
declare h uuid:=gen_random_uuid(); invalid jsonb;
begin
 insert into public.health_checks(id,brand,website,domain,email,status,engines,calls_limit)
 values(h,'Trace fixture','https://fixture.invalid','trace.invalid','fixture@example.invalid','done',array['openai'],9);
 insert into public.hc_usage_events(id,hc_id,stage,engine,model,gateway_generation_ids)
 values(gen_random_uuid(),h,'probe','openai','fixture/model','["gen_ok-1","gen_ok_2"]');
 insert into public.hc_usage_events(id,hc_id,stage,engine,model) values(gen_random_uuid(),h,'probe','openai','fixture/model');
 if not exists(select 1 from public.hc_usage_events where hc_id=h and gateway_generation_ids='[]'::jsonb) then raise exception 'trace default missing'; end if;
 for invalid in select v from (values ('{}'::jsonb),('null'::jsonb),('[""]'::jsonb),('[1]'::jsonb),('[null]'::jsonb),('[["gen_nested"]]'::jsonb),('["bad / id"]'::jsonb),(jsonb_build_array(repeat('a',201))),( (select jsonb_agg('gen'::text) from generate_series(1,65)))) as x(v) loop
  begin
   insert into public.hc_usage_events(id,hc_id,stage,engine,model,gateway_generation_ids) values(gen_random_uuid(),h,'probe','openai','fixture/model',invalid);
   raise exception 'invalid trace accepted';
  exception when check_violation then null;
  end;
 end loop;
end $$;
reset role;
do $$
begin
 if has_column_privilege('anon','public.hc_usage_events','gateway_generation_ids','SELECT')
 or has_column_privilege('authenticated','public.hc_usage_events','gateway_generation_ids','SELECT')
 then raise exception 'trace exposed to public roles'; end if;
 if not (select relrowsecurity from pg_class where oid='public.hc_usage_events'::regclass) then raise exception 'usage RLS disabled';end if;
end $$;
rollback;
