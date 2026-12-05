-- REVIEW CANDIDATE; CI only. Enable HC_GATEWAY_TRACE_ENABLED only after approved migration.
begin;
alter table public.hc_usage_events add column gateway_generation_ids jsonb not null default '[]'::jsonb;
alter table public.hc_usage_events add constraint hc_gateway_generation_ids_shape check (
 case when jsonb_typeof(gateway_generation_ids)='array' then
  jsonb_array_length(gateway_generation_ids)<=64
  and not jsonb_path_exists(gateway_generation_ids, 'strict $[*] ? (@.type() != "string")')
  and not jsonb_path_exists(gateway_generation_ids, 'strict $[*] ? (!(@ like_regex "^[A-Za-z0-9_-]{1,200}$"))')
 else false end
);
commit;
