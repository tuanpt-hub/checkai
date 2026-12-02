begin;
-- Metadata-only usage records; no prompt or customer contact data.
create table if not exists public.hc_usage_events (
 id uuid primary key, hc_id uuid not null references public.health_checks(id) on delete cascade,
 stage text not null check(stage in ('probe','judge')), engine text not null, model text,
 input_tokens bigint, output_tokens bigint, searches integer, created_at timestamptz not null default now(),
 check(input_tokens>=0),check(output_tokens>=0),check(searches>=0)
);
alter table public.hc_usage_events enable row level security;
revoke all on public.hc_usage_events from public,anon,authenticated;
grant select,insert on public.hc_usage_events to service_role;
create index if not exists hc_usage_events_hc_idx on public.hc_usage_events(hc_id);
-- Durable notification intent is created transactionally with report completion.
create table if not exists public.hc_mail_outbox (
 hc_id uuid primary key references public.health_checks(id) on delete cascade,
 status text not null default 'queued' check(status in ('queued','running','sent','failed')),
 attempts integer not null default 0, next_run timestamptz not null default now(),
 lease_id uuid, lock_until timestamptz, sent_at timestamptz
);
alter table public.hc_mail_outbox enable row level security;
revoke all on public.hc_mail_outbox from public,anon,authenticated;
grant select,insert,update on public.hc_mail_outbox to service_role;
create index if not exists hc_mail_outbox_ready on public.hc_mail_outbox(next_run) where status in ('queued','running');
create or replace function public.hc_enqueue_report_mail()
returns trigger language plpgsql security invoker set search_path=public as $$
begin
 if new.status='done' and old.status='running' and exists(select 1 from public.hc_background_jobs where hc_id=new.id) then
   insert into public.hc_mail_outbox(hc_id) values(new.id) on conflict(hc_id) do nothing;
 end if;
 return new;
end $$;
drop trigger if exists hc_enqueue_report_mail on public.health_checks;
create trigger hc_enqueue_report_mail after update of status on public.health_checks for each row execute function public.hc_enqueue_report_mail();
create or replace function public.hc_claim_mail(p_lease uuid)
returns setof public.hc_mail_outbox language sql security invoker set search_path=public as $$
 update public.hc_mail_outbox j set status='running',lease_id=p_lease,lock_until=now()+interval '180 seconds',attempts=j.attempts+1
 where j.hc_id=(select q.hc_id from public.hc_mail_outbox q where q.status in ('queued','running') and q.next_run<=now() and (q.lock_until is null or q.lock_until<now()) order by q.next_run limit 1 for update skip locked)
 returning j.*;
$$;
revoke all on function public.hc_claim_mail(uuid) from public,anon,authenticated;
grant execute on function public.hc_claim_mail(uuid) to service_role;
-- Fence background probe writes against a concurrent lease takeover.
create or replace function public.hc_save_probe(p_id uuid,p_lease uuid,p_engine text,p_qid text,p_result jsonb)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
 perform 1 from public.hc_background_jobs where hc_id=p_id and lease_id=p_lease and status='running' and lock_until>now() for update;
 if not found then return false; end if;
 insert into public.health_check_answers(hc_id,engine,qid,text,sources,model,error)
 values(p_id,p_engine,p_qid,p_result->>'text',coalesce(p_result->'sources','[]'::jsonb),p_result->>'model',p_result->>'error')
 on conflict(hc_id,qid,engine) do update set text=excluded.text,sources=excluded.sources,model=excluded.model,error=excluded.error
 where health_check_answers.error is not null;
 return true;
end $$;
revoke all on function public.hc_save_probe(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.hc_save_probe(uuid,uuid,text,text,jsonb) to service_role;
commit;
