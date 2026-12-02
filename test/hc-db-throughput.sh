#!/usr/bin/env bash
# Disposable CI only. Measures database claim/complete throughput, not AI worker throughput.
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
sql(){ psql -X -qAt -v ON_ERROR_STOP=1 -c "$1"; }
sql "insert into public.health_checks(brand,website,domain,email,status,engines,calls_limit) select 'Throughput fixture','https://fixture.invalid','throughput-'||i||'.invalid','throughput-'||i||'@example.invalid','running',array['openai'],9 from generate_series(1,100) i"
sql "insert into public.hc_background_jobs(hc_id) select id from public.health_checks where brand='Throughput fixture'"
start=$(date +%s%3N)
pids=()
for worker in $(seq 1 10); do
 (
  while true; do
   id=$(sql "set role service_role; select hc_id from public.hc_background_claim(gen_random_uuid())")
   [[ -n "$id" ]] || break
   printf '%s\n' "$id" >> "$tmp/worker-$worker"
   sql "update public.hc_background_jobs set status='done',lease_id=null,lock_until=null where hc_id='$id'"
  done
 ) &
 pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
elapsed=$(( $(date +%s%3N) - start ))
[[ $(cat "$tmp"/worker-* | wc -l) -eq 100 ]]
[[ $(cat "$tmp"/worker-* | sort -u | wc -l) -eq 100 ]]
remaining=$(sql "select count(*) from public.hc_background_jobs j join public.health_checks h on h.id=j.hc_id where h.brand='Throughput fixture' and j.status<>'done'")
[[ "$remaining" == 0 ]]
awk -v elapsed="$elapsed" 'BEGIN{printf "DB_QUEUE_THROUGHPUT jobs=100 workers=10 backlog=0 elapsed_ms=%d jobs_per_second=%.2f\n",elapsed,100000/(elapsed>0?elapsed:1)}'
sql "delete from public.health_checks where brand='Throughput fixture'"
