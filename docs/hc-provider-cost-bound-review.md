# O06-B2: provider cost-bound review — 2026-12-05

Decision: **NO-GO for the requested hard USD 5 cap.** All five default model IDs exist in the current public Gateway catalog. The accompanying snapshot records endpoint pricing, context/output ceilings, tiers and regional prices. It is not a verified upper-bound profile and must not be loaded into verifiedUpperBound().

| Route in current code | Existing controls | Missing proof |
| --- | --- | --- |
| Claude Haiku 5.5, Gateway Messages | max_tokens, max_uses, at most 3 pause_turn iterations, transport retries=0 | Billed tokens across continuation, pinned endpoint and billing treatment of routed attempts |
| GPT-6 Luna, SDK gateway | maxOutputTokens, stepCountIs(3), maxRetries=0 for background | Enforced native web-search call cap, billed input/search content, endpoint selection |
| Gemini 3.1 Flash Lite, SDK gateway | maxOutputTokens, stepCountIs(3), maxRetries=0 | Individual Google query count is provider-controlled; no verified per-request limit |
| Grok 4.20 non-reasoning, SDK gateway | maxOutputTokens, optional stepCountIs(2), maxRetries=0 | Server tool invocations are autonomous; no verified request-level cap in adapter; endpoint-specific rates |
| DeepSeek V4.1 Flash, Gateway search tool | maxOutputTokens, stepCountIs(3), count limits returned results | Number of billable tool invocations per step, provider retries and billable token ceiling not established |

Sources checked:
- https://vercel.com/docs/ai-gateway/observability-and-spend/budgets
- https://vercel.com/docs/ai-gateway/models-and-providers/provider-options
- https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool
- https://platform.openai.com/pricing/
- https://ai.google.dev/gemini-api/docs/pricing/
- https://docs.x.ai/developers/pricing
- https://vercel.com/ai-gateway/models/deepseek/search

Do not assume maxOutputTokens limits total input, stopWhen limits native searches, context length is a contractual upper bound on all billed input, count limits tool invocations, or a soft budget stops in-flight work. A lower soft cap is defense in depth only. The active API-key path is not covered by project OIDC budgets. Do not change team-wide budgets, credentials, routing or the five-model/30-probe methodology without appropriate approval.

Possible next path: obtain provider-backed fixed maximum charges for the exact routes, or build an isolated alternative with application-owned bounded search, no autonomous server tools, pinned model/endpoint and audited token and retry limits. Such an alternative measures a different search methodology and requires validation/approval before replacing the current benchmark. Even prepaid credits are not proof of a hard ceiling unless overshoot, auto-top-up and BYOK behavior are contractually verified.

O06-B3: capture SDK gateway.generationId for each step plus final metadata, deduplicated, only on successful returned responses; missing/failed generations remain unreconciled. Native Messages response IDs are not assumed to be Gateway IDs. No automatic refund or charge reconciliation. Use generation references to retrieve authoritative amounts in Gateway logs or documented generation endpoint in a separately approved workflow. Custom Reporting can itself incur charges; do not enable it automatically.
