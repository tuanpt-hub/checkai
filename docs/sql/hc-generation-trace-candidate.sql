-- REVIEW CANDIDATE; CI only. Enable HC_GATEWAY_TRACE_ENABLED only after approved migration.
begin;
alter table public.hc_usage_events add column gateway_generation_ids jsonb not null default '[]'::jsonb;
alter table public.hc_usage_events add constraint hc_gateway_generation_ids_shape check (
 jsonb_typeof(gateway_generation_ids)='array' and jsonb_array_length(gateway_generation_ids)<=64
);
commit;
