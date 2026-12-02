-- Local CI fixture only: reproduce the relevant Supabase role and default grant model.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
grant usage on schema public to service_role,anon,authenticated;
alter default privileges in schema public grant select,insert,update,delete on tables to service_role;
