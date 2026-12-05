# O06-B2 alternative — Controlled Search experiment

This is a separate offline research harness, not a new production Health Check route. No external search or model adapter is implemented. It cannot enqueue jobs, send mail, or call the paid provider dispatcher. PR92 is merged, but production still lacks the budget ledger migration. NetCMS remains blocked under the approved strict USD 5 limit.

## Method
Keep the six original questions B1–B6 and all five engine labels. For each question, retrieve one shared ranked evidence pack (four results maximum; 600 UTF-8 bytes per snippet, 160 per title, 500 per URL). Six search attempts total rather than autonomous model searches. No URL fetching. Only HTTPS citation references; deduplicate canonical URLs, reject invalid citation IDs. Identical evidence across engines; no native web tools; no retries; 30 model attempts and up to five concurrent fixture calls. Output cap requested 1000 tokens and validated at 4000 UTF-8 bytes; input payload cap 7000 bytes plus fixed system instructions. Byte limits are not verified provider token ceilings. A failed search is explicitly represented as empty evidence; a failed model attempt is not retried or refunded.

The harness calculates a complete hypothetical reservation plan before any fixture calls. For the CI example, $0.01 per search and $0.10 per model call yield $3.06 reserved of $5. These are injected test values, not a price estimate or verified maximum. The production verifiedUpperBound() remains deny-by-default. No billable adapters or credentials.

## Evaluation
- Controlled mode measures interpretation/grounding given the same retrieved evidence, not spontaneous brand recognition, native search coverage, share of voice or native citations.
- Measure valid answer coverage, known citation ID coverage, human-verified entailment, factual correctness, refusal on missing evidence, latency and actual billable cost after approval. Citation ID validity alone is not entailment.
- Freeze search snapshot and hashes, benchmark on identical brand/questions and comparable model IDs. Keep native results separate. Never merge controlled scores into existing customer reports.
- No judge model calls in this offline harness; future paired quality evaluation needs independent human labels or separately budgeted judge attempts. Do not count 30 fixture responses as AI quality proof.
- Before live mode: verify search vendor fixed per-request charge and cap, pin exact inference route/model, prove total billed input/output and all internal attempts bounded, verify all pricing tiers, independently verify no BYOK/auto-top-up bypass, run production migration/backup acceptance, apply budget reservation for every search and inference operation, and obtain approval for method change. Otherwise no real call.
