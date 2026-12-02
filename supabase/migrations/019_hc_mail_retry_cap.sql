-- Apply only after reviewing in staging. No data deletion.
begin;
create or replace function public.hc_claim_mail(p_lease uuid)
returns setof public.hc_mail_outbox language plpgsql security invoker set search_path=public as $$
begin
  -- Expired final attempts must not be claimed a sixth time.
  update public.hc_mail_outbox
  set status='failed',lease_id=null,lock_until=null
  where status in ('queued','running') and attempts>=5
    and (lock_until is null or lock_until<clock_timestamp());
  return query
    update public.hc_mail_outbox j
    set status='running',lease_id=p_lease,lock_until=clock_timestamp()+interval '180 seconds',attempts=j.attempts+1
    where j.hc_id=(select q.hc_id from public.hc_mail_outbox q
      where q.status in ('queued','running') and q.attempts<5 and q.next_run<=clock_timestamp()
        and (q.lock_until is null or q.lock_until<clock_timestamp())
      order by q.next_run,q.hc_id limit 1 for update skip locked)
    returning j.*;
end $$;
revoke all on function public.hc_claim_mail(uuid) from public,anon,authenticated;
grant execute on function public.hc_claim_mail(uuid) to service_role;
commit;
