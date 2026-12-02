begin;
-- Keep the legacy RPC unchanged. Background admission and enqueue share a transaction.
create or replace function public.hc_admit_background(p_id uuid,p_verify_hash text,p_session_hash text,p_day date,p_cap integer,p_days integer,p_engines text[],p_calls integer)
returns jsonb language plpgsql security definer set search_path=public as $$
declare h public.health_checks%rowtype;
begin
 -- Global admission lock prevents cross-domain daily quota races.
 perform pg_advisory_xact_lock(hashtextextended('hc-admission',0));
 select * into h from public.health_checks where id=p_id and verify_hash=p_verify_hash for update;
 if not found or h.status<>'pending' or h.verify_expires_at<=now() then return jsonb_build_object('code','conflict'); end if;
 if (select count(*) from public.health_checks where verified_day=p_day)>=p_cap then return jsonb_build_object('code','daily_cap'); end if;
 if exists(select 1 from public.health_checks x where x.id<>h.id and x.domain=h.domain and ((x.status='done' and x.created_at>=now()-make_interval(days=>p_days)) or (x.status='running' and x.verify_expires_at>now()))) then return jsonb_build_object('code','recent_check'); end if;
 update public.health_checks set status='running',verified_at=now(),verified_day=p_day,engines=p_engines,calls_limit=p_calls,session_hash=p_session_hash,session_expires_at=now()+interval '2 hours' where id=h.id;
 insert into public.hc_background_jobs(hc_id) values(h.id) on conflict(hc_id) do nothing;
 return jsonb_build_object('code','ok');
end $$;
revoke all on function public.hc_admit_background(uuid,text,text,date,integer,integer,text[],integer) from public,anon,authenticated;
grant execute on function public.hc_admit_background(uuid,text,text,date,integer,integer,text[],integer) to service_role;
commit;
