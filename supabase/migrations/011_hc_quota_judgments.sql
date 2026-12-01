begin;
create table if not exists public.health_check_judgments (
 hc_id uuid not null references public.health_checks(id) on delete cascade,
 engine text not null,
 input_hash text not null,
 result jsonb not null,
 created_at timestamptz not null default now(),
 primary key(hc_id,engine,input_hash)
);
alter table public.health_check_judgments enable row level security;
-- Keep the original total cap. Reserve one paid judging attempt per engine.
create or replace function public.hc_take_probe_call(p_id uuid)
returns integer language sql security definer set search_path=public as $$
 update public.health_checks set calls_used=calls_used+1
 where id=p_id and status='running' and session_expires_at>now()
 and calls_used < calls_limit-cardinality(engines)
 returning calls_used;
$$;
revoke all on function public.hc_take_probe_call(uuid) from public,anon,authenticated;
grant execute on function public.hc_take_probe_call(uuid) to service_role;
commit;
