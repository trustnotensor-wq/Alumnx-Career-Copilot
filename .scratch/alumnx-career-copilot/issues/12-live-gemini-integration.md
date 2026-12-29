# 12: Live Gemini integration

**What to build:** Exercise the existing metered gateway with authorized Gemini access for grounded answers, ambiguous routing, résumé extraction and sentiment.

**Blocked by:** 04, 06, 11

**Status:** ready-for-agent

- [ ] Use server-only credentials. Confirm provider, model, rate version, usage fields, applicable quotas and spend limits. Disable test doubles in public deployments.
- [ ] Run one cited answer, one ambiguous follow-up, one fictional file and one unvoted response. Compare parsed fields, source support, latency and token totals to actual provider receipts.
- [ ] Test malformed output, quota exhaustion and transient errors with doubles. Defer sentiment first, preserve verified local actions and never fabricate a response.
- [ ] If access is missing, record the blocker and continue independent tickets. Simulated results do not close live acceptance.
