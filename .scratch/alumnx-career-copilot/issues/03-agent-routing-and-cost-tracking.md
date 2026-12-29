# 03: Agent routing and cost tracking

**What to build:** Let candidates see how a turn was handled and what it cost. Route explicit actions directly and use a metered Gemini-compatible boundary for ambiguous requests.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] Test program questions, searches, explanations, refinements and unclear references with typed tool doubles. Ask a focused question when needed. Validate structured decisions and deny unapproved tools.
- [x] Show model, stage, attempt, input/output tokens and estimated costs per query and conversation. Track price version and currency. Separate simulated usage from measured usage.
- [x] Reconcile the fictional 1,400 input and 210 output example to $0.00224. Count billed retries once. Unknown usage makes totals partial.
- [x] Cap foreground attempts at three including one safe retry. Enforce shared budgets and deadlines. Never retry an ambiguous paid dispatch or hold a SQL connection during inference.
