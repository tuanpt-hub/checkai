begin;
create index if not exists leads_cursor_idx on public.leads(created_at desc,id desc);
create or replace function public.lead_counts() returns jsonb
language sql stable security definer set search_path=public as $$
 select jsonb_build_object(
 'total',(select count(*) from public.leads),
 'unassigned',(select count(*) from public.leads where assigned_to is null or assigned_to=''),
 'byStatus',coalesce((select jsonb_object_agg(status,n) from (select status,count(*) n from public.leads group by status) s),'{}'::jsonb),
 'byOwner',coalesce((select jsonb_object_agg(assigned_to,n) from (select assigned_to,count(*) n from public.leads where assigned_to is not null and assigned_to<>'' group by assigned_to) o),'{}'::jsonb)
 );
$$;
revoke all on function public.lead_counts() from public,anon,authenticated;
grant execute on function public.lead_counts() to service_role;
commit;
