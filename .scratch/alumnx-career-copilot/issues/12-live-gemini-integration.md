# 12: Live Gemini integration

**What to build:** Exercise the existing metered gateway with authorized Gemini access for grounded answers, ambiguous routing, résumé extraction and sentiment.

**Blocked by:** 04, 06, 11

**Status:** ready-for-agent

- [x] Use server-only credentials. Confirm provider, model, rate version, usage fields, applicable quotas and spend limits. Disable test doubles in public deployments.
- [x] Run one cited answer, one ambiguous follow-up, one fictional file and one unvoted response. Compare parsed fields, source support, latency and token totals to actual provider receipts.
- [x] Test malformed output, quota exhaustion and transient errors with doubles. Defer sentiment first, preserve verified local actions and never fabricate a response.
- [x] If access is missing, record the blocker and continue independent tickets. Simulated results do not close live acceptance.

## Comments

30 Dec 2026 · The direct adapter is available with explicit configuration. Offline HTTP fixtures exercised all four stages and receipt handling. The organizer key, model, rates and quota confirmation are outstanding. No live Gemini calls. See docs/gemini.md.

30 Dec 2026 · Subsequent live access verified. Gemini 3.5 Flash-Lite returned all four usage receipts through the running app. See docs/gemini.md. The final local live regression scored 24/24 with six abstentions. Rates match the published standard tier. The app has a $2 process-local cap. Configured project quotas are not independently confirmed against the account.

30 Dec 2026 · AI Studio Tier 1 project and masked key suffix matched. Gemini 3.5 Flash Lite text limits were 4,000 RPM, 4,000,000 TPM and 150,000 RPD. All matched local settings. See docs/gemini.md.
