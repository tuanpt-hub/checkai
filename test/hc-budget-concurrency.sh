#!/usr/bin/env bash
set -euo pipefail
[[ "${GITHUB_ACTIONS:-}" == "true" && "${PGHOST:-}" == "127.0.0.1" && "${PGDATABASE:-}" == "hc_test" ]] || { echo 'Disposable CI database required'; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
sql(){ psql -X -qAt -v ON_ERROR_STOP=1 -c "$1"; }
id=$(sql "insert into public.health_checks(brand,website,domain,email,status,engines,calls_limit,session_expires_at,budget_limit_microusd) values('Budget race','https://fixture.invalid','budget-race.invalid','fixture@example.invalid','running',array['openai'],45,now()+interval '1 hour',5000000) returning id")
lease=$(sql "insert into public.hc_background_jobs(hc_id,status,lease_id,lock_until) values('$id','running',gen_random_uuid(),now()+interval '3 minutes') returning lease_id")
pids=()
for i in $(seq 1 24); do
 sql "set role service_role; select public.hc_reserve_budget_call('$id','$lease',gen_random_uuid(),'probe','openai','fixture/model',1000000,'synthetic-only')" > "$tmp/result-$i" &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
[[ $(awk '$0=="ok"{n++} END{print n+0}' "$tmp"/result-*) == 5 ]]
[[ $(awk '$0=="budget_exhausted"{n++} END{print n+0}' "$tmp"/result-*) == 19 ]]
[[ $(sql "select calls_used||':'||budget_reserved_microusd from public.health_checks where id='$id'") == '5:5000000' ]]
[[ $(sql "select count(*)||':'||sum(upper_microusd) from public.hc_budget_reservations where hc_id='$id'") == '5:5000000' ]]
sql "delete from public.health_checks where id='$id'"
echo 'HC_BUDGET_RACE_PASS: 24 parallel attempts, exactly 5 reservations, 19 refusals; synthetic $5 ceiling'
