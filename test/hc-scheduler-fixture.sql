-- Disposable database only: no extension installation or outbound network.
create schema cron;
create schema net;
create schema vault;
create table cron.job(jobname text primary key, schedule text, command text);
create table vault.decrypted_secrets(name text, decrypted_secret text);
create table net.requests(id bigint generated always as identity, url text);
create function cron.unschedule(p_name text) returns boolean language plpgsql as $$
begin delete from cron.job where jobname=p_name; return found; end $$;
create function cron.schedule(p_name text,p_schedule text,p_command text) returns bigint language plpgsql as $$
begin insert into cron.job values(p_name,p_schedule,p_command); return 1; end $$;
create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds integer) returns bigint language plpgsql as $$
declare n bigint;
begin insert into net.requests(url) values(url) returning id into n; return n; end $$;
insert into cron.job values('hc-background-tick','* * * * *','select 1');
