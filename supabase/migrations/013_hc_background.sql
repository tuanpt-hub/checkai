begin;
create table if not exists public.hc_background_jobs (
 hc_id uuid primary key references public.health_checks(id) on delete cascade,
 status text not null default 'queued' check(status in ('queued','running','done','failed')),
 lease_id uuid, lock_until timestamptz, next_run timestamptz not null default now(),
 failures integer not null default 0, error_code text,
 created_at timestamptz not null default now()
);
alter table public.hc_background_jobs enable row level security;
revoke all on public.hc_background_jobs from anon,authenticated;
grant select,insert,update,delete on public.hc_background_jobs to service_role;
create index if not exists hc_background_ready on public.hc_background_jobs(next_run,lock_until) where status in ('queued','running');
create or replace function public.hc_background_claim(p_lease uuid)
returns setof public.hc_background_jobs language sql security invoker set search_path=public as $$
 update public.hc_background_jobs j set status='running',lease_id=p_lease,lock_until=now()+interval '180 seconds'
 where j.hc_id=(select q.hc_id from public.hc_background_jobs q where q.status in ('queued','running') and q.next_run<=now() and (q.lock_until is null or q.lock_until<now()) order by q.next_run,q.created_at limit 1 for update skip locked)
 returning j.*;
$$;
revoke all on function public.hc_background_claim(uuid) from public,anon,authenticated;
grant execute on function public.hc_background_claim(uuid) to service_role;
commit;
