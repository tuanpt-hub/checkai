#!/usr/bin/env bash
# Disposable CI database only; separate psql connections contend for synthetic rows.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
sql(){ psql -X -qAt -v ON_ERROR_STOP=1 -c "$1"; }
id=$(sql "insert into public.health_checks(brand,website,domain,email,status,engines,calls_limit,session_expires_at) values('Parallel fixture','https://parallel.invalid','parallel.invalid','parallel@example.invalid','running',array['openai'],10,now()+interval '1 hour') returning id")
sql "insert into public.hc_background_jobs(hc_id) values('$id')"
pids=()
for i in $(seq 1 12); do
  sql "set role service_role; select count(*) from public.hc_background_claim(gen_random_uuid())" > "$tmp/claim-$i" &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
[[ $(awk '{s+=$1} END{print s}' "$tmp"/claim-*) == 1 ]] || { echo 'More or less than one worker acquired job'; exit 1; }
pids=()
for i in $(seq 1 24); do
  sql "set role service_role; select coalesce(public.hc_take_probe_call('$id'),0)" > "$tmp/quota-$i" &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
[[ $(sql "select calls_used from public.health_checks where id='$id'") == 9 ]] || { echo 'Atomic probe quota incorrect'; exit 1; }
[[ $(awk '$1>0{n++} END{print n+0}' "$tmp"/quota-*) == 9 ]] || { echo 'Incorrect number of admitted probe calls'; exit 1; }
sql "delete from public.health_checks where id='$id'"
echo 'Concurrent claim and quota checks passed.'
