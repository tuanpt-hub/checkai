begin;
create or replace function public.intake_submit_atomic(p_link uuid,p_data jsonb,p_limit integer)
returns integer language plpgsql security definer set search_path=public as $$
declare l public.intake_links%rowtype;
begin
 update public.intake_links set submissions=submissions+1,last_used_at=now()
 where id=p_link and not revoked and expires_at>now() and submissions<p_limit returning * into l;
 if not found then return null; end if;
 insert into public.intake_submissions(audit_id,link_id,data) values(l.audit_id,l.id,p_data);
 return l.submissions;
end $$;
revoke all on function public.intake_submit_atomic(uuid,jsonb,integer) from public,anon,authenticated;
grant execute on function public.intake_submit_atomic(uuid,jsonb,integer) to service_role;
commit;
