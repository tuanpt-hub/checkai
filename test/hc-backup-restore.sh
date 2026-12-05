#!/usr/bin/env bash
# CI-only logical restore rehearsal. Never target a real database.
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == "true" && "${PGHOST:-}" == "127.0.0.1" && "${PGDATABASE:-}" == "hc_test" && "${PGUSER:-}" == "postgres" ]] || { echo 'Disposable CI database required'; exit 1; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
psql -X -v ON_ERROR_STOP=1 <<'SQL'
insert into public.health_checks(id,brand,website,domain,email,status,engines,calls_limit,calls_used,report,report_token)
values('00000000-0000-4000-8000-000000000123','Restore fixture','https://fixture.invalid','restore.invalid','fixture@example.invalid','done',array['openai'],9,7,'{"summary":"restore fixture"}','restore-fixture-token');
insert into public.hc_background_jobs(hc_id,status) values('00000000-0000-4000-8000-000000000123','done');
insert into public.hc_mail_outbox(hc_id,status,attempts) values('00000000-0000-4000-8000-000000000123','sent',1);
SQL
# Use tools from the same PostgreSQL image as the server, not runner defaults.
: "${HC_CI_POSTGRES_CONTAINER:?CI service container required}"
docker exec "$HC_CI_POSTGRES_CONTAINER" pg_dump -U postgres --format=custom hc_test > "$tmp/fixture.dump"
docker exec "$HC_CI_POSTGRES_CONTAINER" createdb -U postgres hc_restore_test
docker exec -i "$HC_CI_POSTGRES_CONTAINER" pg_restore -U postgres --exit-on-error --dbname=hc_restore_test < "$tmp/fixture.dump"
PGDATABASE=hc_restore_test psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$
begin
 if not exists(select 1 from public.health_checks where id='00000000-0000-4000-8000-000000000123' and calls_used=7 and report->>'summary'='restore fixture') then raise exception 'report restore mismatch'; end if;
 if not exists(select 1 from public.hc_background_jobs where hc_id='00000000-0000-4000-8000-000000000123' and status='done') then raise exception 'queue restore mismatch'; end if;
 if not exists(select 1 from public.hc_mail_outbox where hc_id='00000000-0000-4000-8000-000000000123' and status='sent' and attempts=1) then raise exception 'outbox restore mismatch'; end if;
 if not (select relrowsecurity from pg_class where oid='public.health_checks'::regclass) then raise exception 'RLS restore mismatch'; end if;
 if has_function_privilege('anon','public.hc_claim_mail(uuid)','EXECUTE') then raise exception 'RPC grants restore mismatch'; end if;
 if not exists(select 1 from cron.job where jobname='hc-background-tick') then raise exception 'scheduler restore mismatch'; end if;
end $$;
SQL
PGDATABASE=hc_restore_test psql -X -v ON_ERROR_STOP=1 -f test/hc-db-acceptance.sql
PGDATABASE=hc_restore_test psql -X -v ON_ERROR_STOP=1 -f test/hc-generation-trace-db.sql
PGDATABASE=hc_restore_test psql -X -v ON_ERROR_STOP=1 -f test/hc-budget-db.sql
echo 'BACKUP_RESTORE_PASS: synthetic report, queue, mail, RLS, RPC, scheduler, trace and budget constraints'
