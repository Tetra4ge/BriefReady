# @briefready/llm

LLM gateway and model providers (Phase 12). Core receives a provider through its options and never imports this package.

- **May import:** `contracts`, `config`, `observability`
- **Entry points:** `.`

## Features

- **Workload routing:** Maps all 9 workloads (`extract`, `reconcile_classify`, `plan_questions`, `live_extract`, `coach_phrase`, `asked_detect`, `wrap_up`, `scope_classify`, `proposal`) to model tiers and timeouts (`src/routing.ts`).
- **Providers:** Groq (`openai/gpt-oss-120b` primary, `openai/gpt-oss-20b` fallback via `createFallbackGroqProvider`), plus `createScriptedProvider` and `createRecordedProvider` for deterministic tests.
- **Circuit breaker:** Per `(provider, model)` breaker (`src/breaker.ts`) opens after 5 failures within 60 s and probes half-open after 30 s.
- **PII redaction:** `createRedactionSession` (`src/redaction.ts`) replaces emails, phone numbers, and client display names with placeholders before sending, and restores them in returned summaries and quotes before G1 runs.
- **Accounting:** Records tokens, duration, outcome, and USD cost estimates (`PRICES_CHECKED_AT = 2026-12-12`).
