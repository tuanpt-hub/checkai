-- REVIEW CANDIDATE ONLY. Run in disposable CI; not a production migration.
-- Budget is in integer micro-USD. Ledger measures reserved worst-case cost, NOT invoiced spend.
begin;
alter table public.health_checks
 add column budget_limit_microusd bigint,
 add column budget_reserved_microusd bigint not null default 0,
 add constraint hc_budget_nonnegative check (
   budget_reserved_microusd>=0 and
   ((budget_limit_microusd is null and budget_reserved_microusd=0) or
    (budget_limit_microusd is not null and budget_limit_microusd between 1 and 9007199254740991 and budget_reserved_microusd<=budget_limit_microusd))
 );
create table public.hc_budget_reservations(
 attempt_id uuid primary key,
 hc_id uuid not null references public.health_checks(id) on delete cascade,
 lease_id uuid not null,
 stage text not null check(stage in ('probe','judge')),
 engine text not null,
 model text not null,
 profile text not null,
 upper_microusd bigint not null check(upper_microusd>0),
 created_at timestamptz not null default now()
);
create index hc_budget_reservations_hc on public.hc_budget_reservations(hc_id);
alter table public.hc_budget_reservations enable row level security;
revoke all on public.hc_budget_reservations from public,anon,authenticated,service_role;
grant select,insert on public.hc_budget_reservations to service_role;

-- Legacy deployments must not charge a budgeted job through the old RPCs.
-- Preserve existing function signatures and grants.
create or replace function public.hc_take_call(p_id uuid)
returns integer language sql security definer set search_path=public as $$
 update public.health_checks set calls_used=calls_used+1
 where id=p_id and status='running' and calls_used<calls_limit
 and session_expires_at>now() and budget_limit_microusd is null
 returning calls_used;
$$;
create or replace function public.hc_take_probe_call(p_id uuid)
returns integer language sql security definer set search_path=public as $$
 update public.health_checks set calls_used=calls_used+1
 where id=p_id and status='running' and session_expires_at>now()
 and calls_used<calls_limit-cardinality(engines) and budget_limit_microusd is null
 returning calls_used;
$$;
revoke all on function public.hc_take_call(uuid),public.hc_take_probe_call(uuid) from public,anon,authenticated;
grant execute on function public.hc_take_call(uuid),public.hc_take_probe_call(uuid) to service_role;

-- One transaction: live lease, fresh attempt, logical quota, dollar reservation, audit entry.
-- No refund function. A duplicate request must never return permission to dispatch again.
create or replace function public.hc_reserve_budget_call(
 p_id uuid,p_lease uuid,p_attempt uuid,p_stage text,p_engine text,p_model text,p_upper bigint,p_profile text
) returns text language plpgsql security invoker set search_path=public as $$
declare h public.health_checks%rowtype;
begin
 if p_id is null or p_lease is null or p_attempt is null or p_stage is null or p_stage not in ('probe','judge')
    or p_upper is null or p_upper<=0 or p_upper>9007199254740991
    or p_engine is null or length(p_engine) not between 1 and 30
    or p_model is null or length(p_model) not between 1 and 200
    or p_profile is null or length(trim(p_profile)) not between 1 and 200 then return 'budget_invalid'; end if;
 perform 1 from public.hc_background_jobs where hc_id=p_id and lease_id=p_lease
  and status='running' and lock_until>clock_timestamp() for update;
 if not found then return 'lease_lost'; end if;
 select * into h from public.health_checks where id=p_id for update;
 if not found or h.status<>'running' or h.session_expires_at is null or h.session_expires_at<=clock_timestamp()
    then return 'hc_limit'; end if;
 if h.budget_limit_microusd is null then return 'budget_not_configured'; end if;
 if exists(select 1 from public.hc_budget_reservations where attempt_id=p_attempt) then return 'budget_duplicate'; end if;
 if h.calls_used>=h.calls_limit-(case when p_stage='probe' then cardinality(h.engines) else 0 end)
    then return 'hc_limit'; end if;
 if p_upper>h.budget_limit_microusd-h.budget_reserved_microusd then return 'budget_exhausted'; end if;
 insert into public.hc_budget_reservations(attempt_id,hc_id,lease_id,stage,engine,model,profile,upper_microusd)
 values(p_attempt,p_id,p_lease,p_stage,p_engine,p_model,p_profile,p_upper)
 on conflict(attempt_id) do nothing;
 if not found then return 'budget_duplicate'; end if;
 update public.health_checks set calls_used=calls_used+1,budget_reserved_microusd=budget_reserved_microusd+p_upper where id=p_id;
 return 'ok';
end $$;
revoke all on function public.hc_reserve_budget_call(uuid,uuid,uuid,text,text,text,bigint,text) from public,anon,authenticated;
grant execute on function public.hc_reserve_budget_call(uuid,uuid,uuid,text,text,text,bigint,text) to service_role;
commit;
