# Performance acceptance P01–P07

| Item | CI evidence | Target / gate |
|---|---|---|
| P01 | Lighthouse mobile JSON for landing and check | score >=90 target, report-only until calibrated |
| P02 | Chromium LCP, session-window CLS and sampled Event Timing | 2500ms, 0.1, 200ms targets; lab only, not field INP |
| P03 | gzip source budgets, unused image preload removed, shared CSS cache | asset budget assertions |
| P04 | local fake-service HTTP flows, 1/10/50/100 concurrent sessions | all successful, report and email present, p50/p95/p99 |
| P05 | PostgreSQL 16 query plans and index inventory at 10k rows | record actual plans, buffers, time; no production DDL |
| P06 | per-session call quota and existing atomic quota contention | never exceed limit |
| P07 | 100 queue rows, 10 parallel database claim loops | all unique, zero remaining backlog; jobs/sec reported |

All database and AI fixtures are isolated. Browser measurements may load public web fonts. Lighthouse and browser numbers are diagnostic, not hard score gates yet. The queue benchmark measures database claims and synthetic completion, not the actual AI worker or scheduler throughput. Full-flow load uses legacy synchronous API, not background processing. Production Web Vitals at p75 require field telemetry; production AI cost/throughput requires explicit approval and a staging test. Review artifacts before merge; no production changes.
