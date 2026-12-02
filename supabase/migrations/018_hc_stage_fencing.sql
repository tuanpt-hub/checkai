begin;
create or replace function public.hc_save_scan(p_id uuid,p_lease uuid,p_scan jsonb)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
 perform 1 from public.hc_background_jobs where hc_id=p_id and lease_id=p_lease and status='running' and lock_until>clock_timestamp() for update;
 if not found then return false; end if;
 update public.health_checks set scan=p_scan where id=p_id and status='running';
 return found;
end $$;
create or replace function public.hc_save_judgment(p_id uuid,p_lease uuid,p_engine text,p_hash text,p_result jsonb)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
 perform 1 from public.hc_background_jobs where hc_id=p_id and lease_id=p_lease and status='running' and lock_until>clock_timestamp() for update;
 if not found then return false; end if;
 insert into public.health_check_judgments(hc_id,engine,input_hash,result) values(p_id,p_engine,p_hash,p_result) on conflict(hc_id,engine,input_hash) do nothing;
 return true;
end $$;
create or replace function public.hc_complete_report(p_id uuid,p_lease uuid,p_report jsonb,p_token text,p_expires timestamptz)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
 perform 1 from public.hc_background_jobs where hc_id=p_id and lease_id=p_lease and status='running' and lock_until>clock_timestamp() for update;
 if not found then return false; end if;
 update public.health_checks set status='done',report=p_report,report_token=p_token,finished_at=now(),report_expires_at=p_expires,session_hash=null where id=p_id and status='running';
 return found;
end $$;
revoke all on function public.hc_save_scan(uuid,uuid,jsonb),public.hc_save_judgment(uuid,uuid,text,text,jsonb),public.hc_complete_report(uuid,uuid,jsonb,text,timestamptz) from public,anon,authenticated;
grant execute on function public.hc_save_scan(uuid,uuid,jsonb),public.hc_save_judgment(uuid,uuid,text,text,jsonb),public.hc_complete_report(uuid,uuid,jsonb,text,timestamptz) to service_role;
commit;
